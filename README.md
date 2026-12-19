# KubeMedic 🩺

AI SRE agent for Kubernetes. It detects pod failures, finds the root cause with an LLM, proposes a fix from a safe allowlist, applies it only after human approval, verifies the fix, and writes a blameless postmortem.

> Inspired by k8sgpt and HolmesGPT. KubeMedic focuses on the **safe, verified, human-approved fix loop**.

## Architecture

```
 [React Dashboard] <--Socket.io--> [Node Collector] --HTTP--> [FastAPI AI Service] --> LLM (Groq/Gemini)
        |                               |    ^
   chaos buttons                  K8s API |  | Alertmanager webhook
        v                               v    |
 [demo ns: orders / payments / users]  <--patch/watch-->  [Prometheus + Grafana]
                                        |
                                   [MongoDB Atlas]
```

## Repo layout

| Path | What it is |
|---|---|
| `apps/dashboard` | React (Vite) dashboard + chaos panel |
| `services/collector` | Node/Express: watches K8s, stores incidents, runs actions, Socket.io |
| `services/ai` | FastAPI: root-cause analysis + postmortem with an LLM |
| `demo-app` | One small Express app deployed 3 times (orders, payments, users) with chaos endpoints |
| `k8s/` | Kubernetes manifests (namespaces, RBAC, demo apps, KubeMedic) |
| `scripts/` | Local dev helpers (kind cluster up/down) |
| `.github/workflows` | CI: build + push multi-arch images to GHCR |
| `ROADMAP.md` | Day-by-day feature plan |

## Quick start (local, kind)

Prereqs: Docker, kind, kubectl, Node 20+, Python 3.12+.

```bash
cp .env.example .env          # add MONGO_URI and LLM_API_KEY
./scripts/dev-up.sh           # creates kind cluster, builds + loads images, applies manifests
kubectl get pods -A
```

Without Kubernetes (just to work on the UI and APIs):

```bash
docker compose up --build
# dashboard: http://localhost:5173  collector: http://localhost:4000  ai: http://localhost:8000/docs
```

## Status

See `ROADMAP.md`. Tick features off as you ship them.

**Done so far:** Day 0 (structure), Day 1 (F1 demo apps on kind, F2 chaos endpoints + `scripts/chaos-test.sh`, F3 collector + MongoDB Atlas), Day 2 (F4 pod informer, F5 failure classifier incl. NotReady, F6 evidence + dedup: logs current/previous, events, spec; incidents upserted in Mongo by `ns/workload/failureType`).
Day 3: F7 real LLM in `services/ai/app/llm.py` (Groq or Gemini via `LLM_PROVIDER` + `LLM_API_KEY`; default `mock`; invalid LLM output is discarded; `cd services/ai && pytest` runs offline tests). F8 evidence IDs: the collector tags every log/event line (`evt-N`, `log-N`, `prev-N`); cited IDs that don't exist are dropped and confidence drops to `low` (`cd services/collector && npm test`). F9 live feed: each new incident is sent once to the AI service, its RCA saved, and `incident:new` / `incident:update` pushed over Socket.io; dashboard cards show root cause, suggested fix and the cited evidence lines. Day 4: F10 chaos panel (OOM leak, latency, errors via the app's `/chaos/*`; bad config and bad image by patching the Deployment; Reset patches all demo apps back to the golden spec). F11 action allowlist: the AI's fix is checked against the live Deployment before it can be approved (`rollback` to the previous revision, `restart`, `increase_memory` up to 512Mi, `set_env` on existing plain vars only, `scale` 1-5); a blocked fix shows its reason on the card.
**Next:** Day 4 - F12 dry-run diff + approve.

Re-run the chaos checks any time (needs the kind cluster up):

```bash
./scripts/chaos-test.sh
```
