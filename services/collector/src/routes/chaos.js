// F10: chaos panel backend. In-app faults go to the demo app's /chaos/* over its Service;
// config/image faults patch the Deployment (RBAC: patch deployments in "demo", no delete).
import { Router } from "express";
import * as k8s from "@kubernetes/client-node";
import { apps } from "../k8s.js";

const NS = process.env.WATCH_NAMESPACE || "demo";
const TARGETS = ["orders", "payments", "users"];
// Golden spec, kept in step with k8s/10-demo-apps.yaml
const GOLDEN_IMAGE = "kubemedic/demo-app:dev";
const GOLDEN_UPSTREAM = { orders: "http://payments.demo:3000", payments: "http://users.demo:3000", users: "http://orders.demo:3000" };

// Strategic merge patch on the "app" container; change-cause shows up in rollout history (F11 rollback)
const patchApp = (cause, fields, spec = {}) => ({
  metadata: { annotations: { "kubernetes.io/change-cause": cause } },
  spec: { ...spec, template: { spec: { containers: [{ name: "app", ...fields }] } } },
});

/** What a chaos type does to a target: an HTTP call into the app, or a Deployment patch. */
export function chaosPlan(type) {
  switch (type) {
    case "oom": return { http: "leak" };
    case "latency": return { http: "latency", body: { ms: 3000 } };
    case "errors": return { http: "errors", body: { rate: 0.5 } };
    case "bad-env": return { patch: patchApp("chaos: bad-env", { env: [{ name: "UPSTREAM_URL", value: "not-a-url" }] }) };
    case "bad-image": return { patch: patchApp("chaos: bad-image", { image: "kubemedic/demo-app:does-not-exist" }) };
    default: return null;
  }
}

export const resetPatch = (target) =>
  patchApp(
    "golden",
    {
      image: GOLDEN_IMAGE,
      env: [{ name: "UPSTREAM_URL", value: GOLDEN_UPSTREAM[target] }],
      resources: { requests: { memory: "64Mi", cpu: "50m" }, limits: { memory: "128Mi", cpu: "250m" } },
    },
    { replicas: 1 }
  );

const patch = (name, body) =>
  apps.patchNamespacedDeployment(
    { name, namespace: NS, body },
    k8s.setHeaderOptions("Content-Type", k8s.PatchStrategy.StrategicMergePatch)
  );

const callApp = async (target, path, body = {}) => {
  const res = await fetch(`http://${target}.${NS}:3000/chaos/${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(5000),
  });
  if (!res.ok) throw new Error(`${target} /chaos/${path} -> ${res.status}`);
  return res.json();
};

const r = Router();

r.post("/reset", async (_req, res) => {
  // allSettled: a crashlooping app must not block resetting the others
  const results = await Promise.allSettled(
    TARGETS.flatMap((t) => [patch(t, resetPatch(t)), callApp(t, "reset")])
  );
  const errors = results.filter((x) => x.status === "rejected").map((x) => x.reason.message);
  res.json({ chaos: "reset", targets: TARGETS, errors });
});

r.post("/:type/:target", async (req, res) => {
  const { type, target } = req.params;
  const plan = chaosPlan(type);
  if (!plan || !TARGETS.includes(target)) return res.status(400).json({ error: "unknown chaos type or target" });
  try {
    if (plan.http) return res.json(await callApp(target, plan.http, plan.body));
    await patch(target, plan.patch);
    res.json({ chaos: type, target, patched: true });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});

export default r;
