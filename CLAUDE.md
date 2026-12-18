# CLAUDE.md — KubeMedic

Read `README.md` and `ROADMAP.md` at the start of every session. Work only on the current day's features; leave later `TODO F#` comments as they are.

## Project
AI SRE agent for Kubernetes: detect pod failures, find root cause with an LLM, propose a fix from a safe allowlist, apply only after human approval, verify, write a postmortem.
Monorepo: `apps/dashboard` (React/Vite), `services/collector` (Node/Express, ESM), `services/ai` (FastAPI), `demo-app` (Express, deployed as orders/payments/users), `k8s/`, `scripts/`.

## Commands
```bash
./scripts/dev-up.sh          # kind cluster + build/load images + apply manifests (Git Bash on Windows)
./scripts/chaos-test.sh      # chaos endpoint checks against payments
kubectl -n kubemedic port-forward svc/collector 4000:4000
```

## Project rules
- Config comes from env vars. `.env` is git-ignored; the Mongo URI lives only in `.env` and the K8s secret `kubemedic-secrets`. Never print or log it.
- Conventional Commits, one feature per commit, tick the feature in `ROADMAP.md` in the same commit and keep `README.md` status in step.
- Ship every feature or fix through GitHub (`gh` CLI): first `git fetch` and check open issues/PRs so work is not duplicated; open an issue; work on a branch; open a PR with `Closes #N`; merge it with squash and delete the branch; confirm the issue is closed. Never push directly to `main`.
- Before every push, check that no sensitive file is tracked or staged and no secret appears in the outgoing diff.
- Collector must keep starting without `MONGO_URI` (warn only).

## Behavioral guidelines (Karpathy)
**1. Think before coding.** State assumptions. If several interpretations exist, present them instead of picking silently. If something is unclear, stop and ask. Push back when a simpler approach exists.

**2. Simplicity first.** Minimum code that solves the problem. No unrequested features, single-use abstractions, speculative configurability, or error handling for impossible cases.

**3. Surgical changes.** Touch only what you must. Don't refactor or restyle adjacent code; match existing style. Mention unrelated dead code, don't delete it. Remove only the orphans your own change created. Every changed line should trace to the request.

**4. Goal-driven execution.** Turn tasks into verifiable goals (e.g. "fix bug" → reproduce, then make it pass). For multi-step work, state a short plan with a check per step, and loop until verified.
