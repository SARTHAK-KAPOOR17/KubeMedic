// F9: client for the FastAPI AI service (/analyze).
const AI_URL = process.env.AI_SERVICE_URL || "http://localhost:8000";

/** Incident (with F8 line IDs) -> AI EvidenceBundle. Env var values are never sent, only names. */
export function toBundle(inc) {
  const ev = inc.evidence || {};
  return {
    incident_id: String(inc._id),
    namespace: inc.namespace,
    workload: inc.workload,
    pod: inc.pod,
    failure_type: inc.failureType,
    container_status: ev.containerStatuses?.[0] || {},
    spec_excerpt: {
      image: ev.spec?.image,
      resources: ev.spec?.resources,
      env_names: (ev.spec?.env || []).map((e) => e.name),
    },
    events: ev.events || [],
    logs_current: ev.logs || [],
    logs_previous: ev.previousLogs || [],
  };
}

/** AI RCAResult (snake_case) -> Incident.rca shape. */
export function fromRca(r) {
  const { type, ...rest } = r.recommended_action;
  const params = Object.fromEntries(Object.entries(rest).filter(([, v]) => v != null));
  return {
    rootCause: r.root_cause,
    category: r.category,
    confidence: r.confidence,
    evidenceRefs: r.evidence_refs,
    explanation: r.explanation,
    recommendedAction: { type, params },
  };
}

export async function analyze(incident) {
  const res = await fetch(`${AI_URL}/analyze`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(toBundle(incident)),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`AI service ${res.status}`);
  return fromRca(await res.json());
}
