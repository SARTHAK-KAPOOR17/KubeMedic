import { useEffect, useState } from "react";
import { socket, getIncidents, injectChaos, resetChaos, approve } from "./api.js";

const TARGETS = ["orders", "payments", "users"];
const CHAOS = [
  { type: "oom", label: "💥 OOM leak" },
  { type: "bad-env", label: "⚙️ Bad config" },
  { type: "bad-image", label: "📦 Bad image" },
  { type: "latency", label: "🐢 Latency" },
];

// F9: show the evidence lines the AI cited (IDs from F8)
function Cited({ incident }) {
  const ev = incident.evidence || {};
  const byId = new Map([...(ev.events || []), ...(ev.logs || []), ...(ev.previousLogs || [])].map((l) => [l.id, l.text]));
  const refs = incident.rca?.evidenceRefs || [];
  if (!refs.length) return null;
  return <pre>{refs.map((id) => `${id}: ${byId.get(id) ?? "?"}`).join("\n")}</pre>;
}

export default function App() {
  const [connected, setConnected] = useState(socket.connected);
  const [incidents, setIncidents] = useState([]);
  const [target, setTarget] = useState("payments");
  const [log, setLog] = useState("");

  useEffect(() => {
    getIncidents().then(setIncidents).catch(() => {});
    const upsert = (inc) =>
      setIncidents((list) => [inc, ...list.filter((i) => i._id !== inc._id)]);

    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("incident:new", upsert);
    socket.on("incident:update", upsert);
    return () => socket.off();
  }, []);

  const fire = async (type) => setLog(JSON.stringify(await injectChaos(type, target)));

  return (
    <div className="wrap">
      <header>
        <h1>🩺 KubeMedic</h1>
        <span className={connected ? "dot ok" : "dot bad"}>{connected ? "live" : "offline"}</span>
      </header>

      <section className="card">
        <h2>Chaos panel</h2>
        <select value={target} onChange={(e) => setTarget(e.target.value)}>
          {TARGETS.map((t) => <option key={t}>{t}</option>)}
        </select>
        {CHAOS.map((c) => (
          <button key={c.type} onClick={() => fire(c.type)}>{c.label}</button>
        ))}
        <button onClick={async () => setLog(JSON.stringify(await resetChaos()))}>🔄 Reset demo</button>
        {log && <pre>{log}</pre>}
      </section>

      <section className="card">
        <h2>Incidents</h2>
        {incidents.length === 0 && <p className="muted">All healthy. Break something 👆</p>}
        {incidents.map((i) => (
          <div key={i._id} className="incident">
            <div>
              <b>{i.workload}</b> · {i.failureType} · <span className="status">{i.status}</span>
            </div>
            {i.status === "analyzing" && <p className="muted">Analyzing with AI…</p>}
            {i.rca?.rootCause && (
              <>
                <p>{i.rca.rootCause} <i>({i.rca.category}, {i.rca.confidence} confidence)</i></p>
                <p className="muted">{i.rca.explanation}</p>
                <p>
                  Suggested fix: <b>{i.rca.recommendedAction?.type}</b>{" "}
                  {Object.entries(i.rca.recommendedAction?.params || {}).map(([k, v]) => `${k}=${v}`).join(" ")}
                </p>
                {i.rca.recommendedAction?.rejected && (
                  <p className="muted">Blocked by allowlist: {i.rca.recommendedAction.rejected}</p>
                )}
                <Cited incident={i} />
              </>
            )}
            {i.status === "awaiting_approval" && (
              <button onClick={() => approve(i._id)}>✅ Approve fix: {i.rca?.recommendedAction?.type}</button>
            )}
          </div>
        ))}
      </section>
    </div>
  );
}
