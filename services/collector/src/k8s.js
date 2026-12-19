// Kubernetes access. loadFromDefault() uses in-cluster ServiceAccount when running in K8s,
// and ~/.kube/config when running locally.
import * as k8s from "@kubernetes/client-node";
import mongoose from "mongoose";
import Incident from "./models/Incident.js";
import { analyze } from "./ai.js";
import { planAction, ActionError } from "./actions.js";

export const kc = new k8s.KubeConfig();
kc.loadFromDefault();

export const core = kc.makeApiClient(k8s.CoreV1Api);
export const apps = kc.makeApiClient(k8s.AppsV1Api);

const NS = process.env.WATCH_NAMESPACE || "demo";

/**
 * Day 2 (F4–F6): watch pods, classify failures, gather evidence, upsert incident.
 * Skeleton only — fill in step by step.
 */
export async function startWatcher(io) {
  const informer = k8s.makeInformer(kc, `/api/v1/namespaces/${NS}/pods`, () =>
    core.listNamespacedPod({ namespace: NS })
  );

  // F4: log pod lifecycle (add/delete, and update only when phase/ready changes to avoid noise)
  const seen = new Map();
  const summary = (pod) => {
    const ready = (pod.status?.containerStatuses || []).every((c) => c.ready);
    return `${pod.status?.phase} ready=${ready}`;
  };
  informer.on("add", (pod) => {
    seen.set(pod.metadata.name, summary(pod));
    console.log(`[pod] added ${pod.metadata.name}: ${summary(pod)}`);
  });
  informer.on("delete", (pod) => {
    seen.delete(pod.metadata.name);
    console.log(`[pod] deleted ${pod.metadata.name}`);
  });

  informer.on("update", (pod) => {
    const now = summary(pod);
    if (seen.get(pod.metadata.name) !== now) {
      seen.set(pod.metadata.name, now);
      console.log(`[pod] ${pod.metadata.name}: ${now}`);
    }
    const failure = classify(pod);
    if (failure) {
      handleFailure(pod, failure, io).catch((e) => console.error("incident failed:", e.message));
    }
  });

  informer.on("error", (err) => {
    console.error("informer error, restarting in 5s:", err?.message);
    setTimeout(() => informer.start(), 5000);
  });

  await informer.start();
  console.log(`watching pods in namespace "${NS}"`);
}

/** F5: return failure type or null */
export function classify(pod) {
  for (const cs of pod.status?.containerStatuses || []) {
    const waiting = cs.state?.waiting?.reason;
    const lastTerm = cs.lastState?.terminated?.reason;
    if (lastTerm === "OOMKilled") return "OOMKilled";
    if (["CrashLoopBackOff", "ImagePullBackOff", "ErrImagePull", "CreateContainerConfigError"].includes(waiting))
      return waiting;
  }
  // Running but not Ready for >30s (probe failing). Fresh pods get a grace period.
  const ready = pod.status?.conditions?.find((c) => c.type === "Ready");
  if (pod.status?.phase === "Running" && ready?.status === "False" &&
      Date.now() - new Date(ready.lastTransitionTime).getTime() > 30_000) return "NotReady";
  return null;
}

/** F8: give each evidence line an ID the LLM must cite; prefixes keep IDs unique across the bundle. */
export const withIds = (prefix, lines) => lines.map((text, i) => ({ id: `${prefix}-${i + 1}`, text }));

/** F6: collect logs (current + previous), events, spec excerpt. */
export async function gatherEvidence(pod) {
  const name = pod.metadata.name;
  const namespace = pod.metadata.namespace;
  const logs = async (previous) => {
    try {
      const text = await core.readNamespacedPodLog({ name, namespace, previous, tailLines: 50 });
      return String(text).split("\n").filter(Boolean);
    } catch {
      return []; // e.g. no previous container yet
    }
  };
  const ev = await core
    .listNamespacedEvent({ namespace, fieldSelector: `involvedObject.name=${name}` })
    .catch(() => ({ items: [] }));
  const c = pod.spec.containers[0];
  return {
    logs: withIds("log", await logs(false)),
    previousLogs: withIds("prev", await logs(true)),
    events: withIds("evt", ev.items.slice(-20).map((e) => `${e.type} ${e.reason}: ${e.message}`)),
    spec: { image: c.image, env: c.env, resources: c.resources },
    containerStatuses: pod.status?.containerStatuses,
  };
}

// F6: dedup by fingerprint = ns/workload/failureType. The Map throttles evidence collection
// (pod updates are frequent); the upsert is the real dedup. shortcut: in-memory throttle resets on restart.
const lastSeen = new Map();
export async function handleFailure(pod, failureType, io) {
  const workload = pod.metadata.labels?.app || pod.metadata.name;
  const fingerprint = `${pod.metadata.namespace}/${workload}/${failureType}`;
  if (Date.now() - (lastSeen.get(fingerprint) || 0) < 60_000) return;
  lastSeen.set(fingerprint, Date.now());
  if (mongoose.connection.readyState !== 1) return console.warn("[detect] mongo down, skipping", fingerprint);

  const evidence = await gatherEvidence(pod);
  const res = await Incident.findOneAndUpdate(
    { fingerprint, status: { $nin: ["resolved", "failed"] } }, // a resolved incident may legitimately recur
    {
      $set: { pod: pod.metadata.name, evidence },
      $setOnInsert: {
        namespace: pod.metadata.namespace, workload, failureType, source: "informer",
        timeline: [{ event: "detected", detail: { pod: pod.metadata.name } }],
      },
    },
    { upsert: true, new: true, includeResultMetadata: true }
  );
  const incident = res.value;
  const isNew = !res.lastErrorObject.updatedExisting;
  console.log(`[incident] ${isNew ? "created" : "updated"} ${fingerprint}`);
  io.emit(isNew ? "incident:new" : "incident:update", incident);
  // F9: one LLM call per incident, not per pod update
  if (!incident.rca?.rootCause && incident.status !== "analyzing") await runAnalysis(incident, io);
}

async function runAnalysis(incident, io) {
  incident.status = "analyzing";
  await incident.save();
  io.emit("incident:update", incident);
  try {
    incident.rca = await analyze(incident);
    incident.timeline.push({ event: "analyzed", detail: { confidence: incident.rca.confidence } });
    // nothing to approve when the AI recommends no action; a human has to look
    incident.status = "detected";
    const action = incident.rca.recommendedAction;
    if (action.type !== "none") {
      try {
        await planAction(action, incident.namespace, incident.workload); // F11: allowlist + param limits
        incident.status = "awaiting_approval";
      } catch (e) {
        if (!(e instanceof ActionError)) throw e;
        action.rejected = e.message;
        incident.timeline.push({ event: "action_rejected", detail: { type: action.type, reason: e.message } });
      }
    }
  } catch (e) {
    console.error(`[ai] analysis failed for ${incident.fingerprint}:`, e.message);
    incident.status = "detected";
    incident.timeline.push({ event: "analysis_failed", detail: { error: e.message } });
  }
  await incident.save();
  io.emit("incident:update", incident);
}
