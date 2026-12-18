import { test } from "node:test";
import assert from "node:assert/strict";
import express from "express";
import chaos, { chaosPlan, resetPatch } from "../src/routes/chaos.js";

const app0 = (p) => p.spec.template.spec.containers[0];

test("F10: chaos types map to an app call or a Deployment patch", () => {
  assert.deepEqual(chaosPlan("oom"), { http: "leak" });
  assert.equal(chaosPlan("latency").http, "latency");
  assert.deepEqual(app0(chaosPlan("bad-env").patch).env, [{ name: "UPSTREAM_URL", value: "not-a-url" }]);
  assert.match(app0(chaosPlan("bad-image").patch).image, /does-not-exist$/);
  assert.equal(chaosPlan("rm-rf"), null);
});

test("F10: reset restores the golden spec from k8s/10-demo-apps.yaml", () => {
  const p = resetPatch("payments");
  assert.equal(app0(p).name, "app");
  assert.equal(app0(p).image, "kubemedic/demo-app:dev");
  assert.deepEqual(app0(p).env, [{ name: "UPSTREAM_URL", value: "http://users.demo:3000" }]);
  assert.equal(app0(p).resources.limits.memory, "128Mi");
  assert.equal(p.spec.replicas, 1);
  assert.equal(p.metadata.annotations["kubernetes.io/change-cause"], "golden");
});

test("F10: unknown type or target is rejected before touching the cluster", async () => {
  const server = express().use("/api/chaos", chaos).listen(0);
  const url = `http://localhost:${server.address().port}/api/chaos`;
  try {
    assert.equal((await fetch(`${url}/rm-rf/payments`, { method: "POST" })).status, 400);
    assert.equal((await fetch(`${url}/oom/kube-system`, { method: "POST" })).status, 400);
  } finally {
    server.close();
  }
});
