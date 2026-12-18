import "./env.js";
import http from "node:http";
import express from "express";
import cors from "cors";
import mongoose from "mongoose";
import { Server } from "socket.io";

import incidentsRouter from "./routes/incidents.js";
import chaosRouter from "./routes/chaos.js";
import alertsRouter from "./routes/alerts.js";
import { startWatcher } from "./k8s.js";

const PORT = Number(process.env.PORT || 4000);
const ORIGIN = process.env.DASHBOARD_ORIGIN || "http://localhost:5173";

const app = express();
app.use(cors({ origin: ORIGIN }));
app.use(express.json({ limit: "1mb" }));

const server = http.createServer(app);
export const io = new Server(server, { cors: { origin: ORIGIN } });

// Socket events: incident:new, incident:update, action:applied
io.on("connection", (socket) => {
  console.log("dashboard connected", socket.id);
  socket.on("incident:join", (id) => socket.join(`incident:${id}`));
});

app.get("/health", (_req, res) =>
  res.json({ ok: true, mongo: mongoose.connection.readyState === 1 })
);
app.use("/api/incidents", incidentsRouter);
app.use("/api/chaos", chaosRouter);
app.use("/api/alerts", alertsRouter); // Alertmanager webhook (Day 6)

async function main() {
  if (process.env.MONGO_URI) {
    try {
      await mongoose.connect(process.env.MONGO_URI);
      console.log("mongo connected");
    } catch (e) {
      console.warn("mongo connect failed:", e.message); // keep serving /health
    }
  } else {
    console.warn("MONGO_URI not set; incidents won't persist");
  }

  if (process.env.K8S_ENABLED !== "false") {
    startWatcher(io).catch((e) => console.error("watcher failed:", e.message));
  }

  server.listen(PORT, () => console.log(`collector on :${PORT}`));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
