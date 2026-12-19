import mongoose from "mongoose";

const TimelineSchema = new mongoose.Schema(
  { at: { type: Date, default: Date.now }, event: String, detail: mongoose.Schema.Types.Mixed },
  { _id: false }
);

const IncidentSchema = new mongoose.Schema(
  {
    // dedup key: `${namespace}/${workload}/${failureType}`
    fingerprint: { type: String, required: true, index: true },
    namespace: String,
    workload: String, // owning Deployment
    pod: String,
    failureType: String, // OOMKilled | CrashLoopBackOff | ImagePullBackOff | HighLatency ...
    source: { type: String, enum: ["informer", "alertmanager", "manual"], default: "informer" },
    status: {
      type: String,
      enum: ["detected", "analyzing", "awaiting_approval", "remediating", "verifying", "resolved", "failed"],
      default: "detected",
    },
    evidence: mongoose.Schema.Types.Mixed, // logs, events, spec excerpt (with line IDs)
    rca: {
      rootCause: String,
      category: String,
      confidence: String,
      evidenceRefs: [String],
      explanation: String,
      recommendedAction: { type: { type: String }, params: mongoose.Schema.Types.Mixed, rejected: String },
    },
    actions: [
      {
        type: { type: String },
        params: mongoose.Schema.Types.Mixed,
        dryRunDiff: String,
        approvedBy: String,
        appliedAt: Date,
        result: String,
      },
    ],
    postmortem: String, // markdown
    timeline: [TimelineSchema],
    detectedAt: { type: Date, default: Date.now },
    resolvedAt: Date,
  },
  { timestamps: true }
);

export default mongoose.model("Incident", IncidentSchema);
