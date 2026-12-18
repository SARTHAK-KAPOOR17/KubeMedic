import { test } from "node:test";
import assert from "node:assert/strict";
import { withIds } from "../src/k8s.js";

test("F8: evidence lines get IDs unique across the bundle", () => {
  const ids = [...withIds("log", ["a", "b"]), ...withIds("prev", ["c"]), ...withIds("evt", ["d"])].map((l) => l.id);
  assert.deepEqual(ids, ["log-1", "log-2", "prev-1", "evt-1"]);
  assert.deepEqual(withIds("evt", ["Warning BackOff: x"])[0], { id: "evt-1", text: "Warning BackOff: x" });
  assert.deepEqual(withIds("log", []), []);
});
