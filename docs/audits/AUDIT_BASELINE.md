# Audit Baseline

- Repo: https://github.com/kartikkparik/twiggy-genie
- Baseline commit (actual latest main): `556620a14cdbec53d31bf4243ecb7c703c54cc95` (fix: complete Round 2 security hardening and audit fixes (#13), squash merge)
- Closure branch for this evidence work: `chore/audit-closure-evidence` (created from `main` at `556620a`)
- Audit work branch (prior): `final/round2-complete-security-hardening` (squash-merged into `556620a`)

## Scope
- Source (auth, users, verifications, cart, orders, confirmations, search, simulator, agent, MCP server, tools), database schema/migrations, all API routes, config, email driver, guardrails, rate limiter, CI workflow, tests, docs. Live deployment probed over real HTTP (read-only).

## Out of scope
- Rewriting the app or removing features.
- Weakening auth, diet, allergen or confirmation rules.
- Real email to [REDACTED].
- Production deploy or merge (lead-owned).

## Evidence
All round evidence goes under `docs/archive/historical/audit-evidence-2026-12-26/`. Commands and outputs are recorded in `AUDIT_ROUNDS.md` and `AUDIT_FINAL_REPORT.md`.
