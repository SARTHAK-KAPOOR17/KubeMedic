import { Router } from "express";
import mongoose from "mongoose";
import Incident from "../models/Incident.js";

const r = Router();
const dbReady = () => mongoose.connection.readyState === 1;

r.get("/", async (_req, res) => {
  if (!dbReady()) return res.json([]);
  res.json(await Incident.find().sort({ detectedAt: -1 }).limit(50));
});

r.get("/:id", async (req, res) => {
  const inc = dbReady() && (await Incident.findById(req.params.id));
  inc ? res.json(inc) : res.status(404).json({ error: "not found" });
});

// Day 4 (F12): approve the recommended action -> dry-run already shown -> apply for real
r.post("/:id/approve", async (_req, res) => res.status(501).json({ todo: "F12 approve + apply" }));
r.post("/:id/reject", async (_req, res) => res.status(501).json({ todo: "F12 reject" }));

// Day 5 (F15)
r.post("/:id/postmortem", async (_req, res) => res.status(501).json({ todo: "F15 postmortem" }));

export default r;
