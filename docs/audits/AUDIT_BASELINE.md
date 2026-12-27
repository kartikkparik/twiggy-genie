> Historical record from the 26 December 2026 audit rounds. Commits, counts and deployment ids in this file are from that day. The current state is in `AUDIT_FINAL_REPORT.md`.

# Audit Baseline

- Repo: https://github.com/kartikkparik/twiggy-genie
- Baseline commit (actual latest main): `556620a14cdbec53d31bf4243ecb7c703c54cc95` (fix: complete Round 2 security hardening and audit fixes (#13), squash merge)
- Closure branch for this evidence work: `chore/audit-closure-evidence` (created from `main` at `556620a`)
- Audit work branch (prior): `final/round2-complete-security-hardening` (squash-merged into `556620a`)
- Audit start date: 2026-12-26
- Node: >=20 (tested 24). Next.js 15.5.31, React 19.3.1, TypeScript 6.0.3.
- Database: Postgres (node-pg) or PGlite (embedded). Vercel + Neon in production.
- Tests at closure: 128 passed + 4 skipped (PGlite); 128 passed (real Postgres); typecheck exit 0; lint 0 errors; build exit 0; npm audit 0 vulns (production deps).
- Live app: https://twiggy-genie-opal-three.vercel.app (deployed from `556620a`, deployment dpl_AAUb5AzRD8zegaQX2gDkKieMrekL, state READY, alias assigned, 2026-12-26).
- Secrets are held by the lead; this workspace has no Vercel token, Neon URI, Brevo key or session secret. Production deploy and live smoke requiring credentials are run by the lead.

## Scope
Full adversarial security audit and hardening of Twiggy Genie: auth, sessions, authorization/IDOR, commerce (cart/order/confirmation), money, diet/allergen guardrails, agent/prompt injection, MCP external clients, database, deployment, frontend, performance, CI, docs. Plus Round 2 compliance (M1-M6), 120 restaurants / 3000 dishes / 6 cities / 40 intents.

## Out of scope
- Rewriting the app or removing features.
- Weakening auth, diet, allergen or confirmation rules.
- Real email to [REDACTED].
- Production deploy or merge (lead-owned).

## Evidence
Commands and outputs are recorded in `AUDIT_ROUNDS.md` and `AUDIT_FINAL_REPORT.md`. The raw terminal logs were removed before submission to keep the repository clean; the summaries stay here.

## Status legend
OPEN / CONFIRMED / FIXED_PENDING_VERIFICATION / VERIFIED_FIXED / ACCEPTED_RISK / NOT_REPRODUCIBLE_WITH_EVIDENCE / BLOCKED. A blocked round is not a pass. A skipped test is not a passed test.