// Day 6 (F17): Alertmanager webhook receiver (payload version "4").
import { Router } from "express";

const r = Router();

r.post("/", (req, res) => {
  const { status, alerts = [] } = req.body || {};
  for (const a of alerts) {
    console.log(`[alert] ${status} ${a.labels?.alertname} ns=${a.labels?.namespace} fp=${a.fingerprint}`);
    // TODO F17: map alert -> workload, upsert Incident with source="alertmanager"
  }
  res.json({ received: alerts.length });
});

export default r;
