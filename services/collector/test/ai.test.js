import { test } from "node:test";
import assert from "node:assert/strict";
import { toBundle, fromRca } from "../src/ai.js";

const incident = {
  _id: "abc", namespace: "demo", workload: "payments", pod: "payments-1", failureType: "OOMKilled",
  evidence: {
    events: [{ id: "evt-1", text: "Warning OOMKilling" }],
    logs: [{ id: "log-1", text: "heap 240Mi" }],
    previousLogs: [],
    spec: { image: "payments:1", resources: { limits: { memory: "128Mi" } }, env: [{ name: "DB_PASS", value: "s3cret" }] },
    containerStatuses: [{ name: "app", restartCount: 3 }],
  },
};

test("F9: toBundle maps evidence and never sends env values", () => {
  const b = toBundle(incident);
  assert.equal(b.failure_type, "OOMKilled");
  assert.deepEqual(b.logs_current, [{ id: "log-1", text: "heap 240Mi" }]);
  assert.deepEqual(b.spec_excerpt.env_names, ["DB_PASS"]);
  assert.ok(!JSON.stringify(b).includes("s3cret"));
});

test("F9: fromRca maps snake_case and drops empty params", () => {
  const rca = fromRca({
    root_cause: "leak", category: "resources", confidence: "high", evidence_refs: ["evt-1"], explanation: "x",
    recommended_action: { type: "increase_memory", memory_limit: "256Mi", env_name: null, replicas: null },
  });
  assert.deepEqual(rca.recommendedAction, { type: "increase_memory", params: { memory_limit: "256Mi" } });
  assert.equal(rca.rootCause, "leak");
});
