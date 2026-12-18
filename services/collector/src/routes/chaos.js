// Day 4 (F10): chaos panel backend.
// - oom:        POST http://<svc>.demo:3000/chaos/leak
// - bad-env:    patch Deployment env UPSTREAM_URL="not-a-url"  (strategic merge patch) -> CrashLoopBackOff
// - bad-image:  patch Deployment image tag to a non-existent one -> ImagePullBackOff
// - latency:    POST http://<svc>.demo:3000/chaos/latency {ms}
// - reset:      re-apply golden manifests / rollout undo
import { Router } from "express";

const r = Router();
const TARGETS = ["orders", "payments", "users"];
const TYPES = ["oom", "bad-env", "bad-image", "latency", "errors"];

r.post("/:type/:target", (req, res) => {
  const { type, target } = req.params;
  if (!TYPES.includes(type) || !TARGETS.includes(target))
    return res.status(400).json({ error: "unknown chaos type or target" });
  res.status(501).json({ todo: `F10 inject ${type} on ${target}` });
});

r.post("/reset", (_req, res) => res.status(501).json({ todo: "F10 reset demo" }));

export default r;
