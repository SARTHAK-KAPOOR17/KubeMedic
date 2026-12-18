// Demo microservice deployed 3x (orders, payments, users). KubeMedic breaks and heals these.
import express from "express";

const SERVICE = process.env.SERVICE_NAME || "demo";
const PORT = Number(process.env.PORT || 3000);

// Bad-config chaos: collector patches UPSTREAM_URL to an invalid value -> app exits -> CrashLoopBackOff
try {
  new URL(process.env.UPSTREAM_URL || "");
} catch {
  console.error(`[${SERVICE}] FATAL: invalid UPSTREAM_URL="${process.env.UPSTREAM_URL}". Exiting.`);
  process.exit(1);
}

const app = express();
const state = { latencyMs: 0, errorRate: 0, leak: [], leakTimer: null };

// Chaos middleware: latency + error injection
app.use(async (req, res, next) => {
  if (req.path.startsWith("/chaos") || req.path === "/health" || req.path === "/ready") return next();
  if (state.latencyMs) await new Promise((r) => setTimeout(r, state.latencyMs));
  if (Math.random() < state.errorRate) {
    console.error(`[${SERVICE}] 500 injected on ${req.path}`);
    return res.status(500).json({ error: "injected failure" });
  }
  next();
});

app.get("/", (_req, res) => res.json({ service: SERVICE, ok: true, time: new Date().toISOString() }));
app.get("/health", (_req, res) => res.send("ok"));
app.get("/ready", (_req, res) => res.send("ready"));

// Memory leak: Buffers live outside the V8 heap, so the container hits its cgroup limit -> OOMKilled (exit 137)
app.post("/chaos/leak", (_req, res) => {
  if (!state.leakTimer) {
    state.leakTimer = setInterval(() => {
      state.leak.push(Buffer.alloc(10 * 1024 * 1024, 1));
      console.log(`[${SERVICE}] leaked ${state.leak.length * 10}MB`);
    }, 200);
  }
  res.json({ chaos: "leak", started: true });
});

app.post("/chaos/latency", express.json(), (req, res) => {
  state.latencyMs = Number(req.body?.ms ?? 2000);
  res.json({ chaos: "latency", ms: state.latencyMs });
});

app.post("/chaos/errors", express.json(), (req, res) => {
  state.errorRate = Math.min(1, Number(req.body?.rate ?? 0.5));
  res.json({ chaos: "errors", rate: state.errorRate });
});

app.post("/chaos/reset", (_req, res) => {
  clearInterval(state.leakTimer);
  Object.assign(state, { latencyMs: 0, errorRate: 0, leak: [], leakTimer: null });
  res.json({ chaos: "reset" });
});

app.listen(PORT, () => console.log(`[${SERVICE}] listening on :${PORT}`));
