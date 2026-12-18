// Kubernetes access. loadFromDefault() uses in-cluster ServiceAccount when running in K8s,
// and ~/.kube/config when running locally.
import * as k8s from "@kubernetes/client-node";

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
      console.log(`[detect] ${pod.metadata.name}: ${failure}`);
      // TODO F6: gatherEvidence(pod) -> upsert Incident -> call AI service -> io.emit("incident:new", incident)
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
  return null;
}

/** F6: collect logs (current + previous), events, spec excerpt. */
export async function gatherEvidence(pod) {
  // TODO: core.readNamespacedPodLog({ name, namespace, previous: true, tailLines: 50 })
  // TODO: core.listNamespacedEvent({ namespace, fieldSelector: `involvedObject.name=${name}` })
  return {};
}
