import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPatch, ActionError } from "../src/actions.js";

const dep = {
  metadata: { uid: "dep-1", annotations: { "deployment.kubernetes.io/revision": "3" } },
  spec: {
    template: {
      spec: {
        containers: [{
          name: "app", image: "demo:bad",
          env: [{ name: "UPSTREAM_URL", value: "not-a-url" }, { name: "DB_PASS", valueFrom: { secretKeyRef: { name: "s", key: "k" } } }],
          resources: { limits: { memory: "128Mi" } },
        }],
      },
    },
  },
};
const rs = (rev, image, uid = "dep-1") => ({
  metadata: { annotations: { "deployment.kubernetes.io/revision": String(rev) }, ownerReferences: [{ uid }] },
  spec: { template: { metadata: { labels: { app: "payments", "pod-template-hash": "abc" } }, spec: { containers: [{ name: "app", image }] } } },
});
const act = (type, params = {}) => ({ type, params });
const rejects = (action, re, replicaSets) => assert.throws(() => buildPatch(action, dep, replicaSets), (e) => e instanceof ActionError && re.test(e.message));
const container = (p) => p.body.spec.template.spec.containers[0];

test("F11: increase_memory within the cap and above current", () => {
  assert.deepEqual(container(buildPatch(act("increase_memory", { memory_limit: "256Mi" }), dep)).resources, { limits: { memory: "256Mi" } });
  rejects(act("increase_memory", { memory_limit: "1Gi" }), /512Mi cap/);
  rejects(act("increase_memory", { memory_limit: "64Mi" }), /not higher/);
  rejects(act("increase_memory", { memory_limit: "lots" }), /look like/);
});

test("F11: set_env only changes an existing plain var", () => {
  const p = buildPatch(act("set_env", { env_name: "UPSTREAM_URL", env_value: "http://users.demo:3000" }), dep);
  assert.deepEqual(container(p).env, [{ name: "UPSTREAM_URL", value: "http://users.demo:3000" }]);
  rejects(act("set_env", { env_name: "NODE_OPTIONS", env_value: "--require /tmp/x.js" }), /existing plain env var/);
  rejects(act("set_env", { env_name: "DB_PASS", env_value: "x" }), /existing plain env var/);
  rejects(act("set_env", { env_name: "UPSTREAM_URL", env_value: "a\nb" }), /single-line/);
});

test("F11: scale 1-5 only", () => {
  assert.deepEqual(buildPatch(act("scale", { replicas: 3 }), dep).body, { spec: { replicas: 3 } });
  for (const n of [0, 6, 2.5, "3"]) rejects(act("scale", { replicas: n }), /1 to 5/);
});

test("F11: rollback picks the newest older revision owned by this Deployment", () => {
  const p = buildPatch(act("rollback"), dep, [rs(3, "demo:bad"), rs(1, "demo:v1"), rs(2, "demo:good"), rs(2, "other", "dep-2")]);
  assert.equal(p.strategy, "json");
  assert.equal(p.body[0].value.spec.containers[0].image, "demo:good");
  assert.equal(p.body[0].value.metadata.labels["pod-template-hash"], undefined);
  rejects(act("rollback"), /no previous revision|there is none/, [rs(3, "demo:bad")]);
});

test("F11: restart bumps restartedAt; anything else is rejected", () => {
  assert.ok(buildPatch(act("restart"), dep).body.spec.template.metadata.annotations["kubectl.kubernetes.io/restartedAt"]);
  rejects(act("delete_namespace"), /not on the allowlist/);
  rejects(act("none"), /not on the allowlist/);
});
