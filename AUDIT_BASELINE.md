# Audit Baseline

- Repo: https://github.com/kartikkparik/twiggy-genie
- Baseline commit (actual latest main): `3dad7002affe8dc061944d8dbac837e6c81d2756` (hardening: final production audit (#12))
- Branch for this audit work: `final/round2-complete-security-hardening` (created from `main` at `3dad700`)
- Audit start date: 2026-12-26
- Node: >=20 (tested 24). Next.js 15.5.31, React 19.3.1, TypeScript 6.0.3.
- Database: Postgres (node-pg) or PGlite (embedded). Vercel + Neon in production.
- Tests at baseline: 114 passed + 4 skipped (PGlite); 118 passed (real Postgres); typecheck exit 0; lint 0 errors; build exit 0; npm audit 0 vulns.
- Live app: https://twiggy-genie-opal-three.vercel.app (deployed from `3dad700`, deployment dpl_DoKtwUDTLYF7HCj7ig45emeCYH6q, 2026-12-25).
- Secrets are held by the lead; this workspace has no Vercel token, Neon URI, Brevo key or session secret. Production deploy and live smoke requiring credentials are run by the lead.

## Scope
Full adversarial security audit and hardening of Twiggy Genie: auth, sessions, authorization/IDOR, commerce (cart/order/confirmation), money, diet/allergen guardrails, agent/prompt injection, MCP external clients, database, deployment, frontend, performance, CI, docs. Plus Round 2 compliance (M1-M6), 120 restaurants / 3000 dishes / 6 cities / 40 intents.

## Out of scope
- Rewriting the app or removing features.
- Weakening auth, diet, allergen or confirmation rules.
- Real email to kartikpare0@gmail.com.
- Production deploy or merge (lead-owned).

## Evidence
All round evidence goes under `AUDIT_EVIDENCE/`. Commands and outputs are recorded in `AUDIT_ROUNDS.md` and `AUDIT_FINAL_REPORT.md`.

## Status legend
OPEN / CONFIRMED / FIXED_PENDING_VERIFICATION / VERIFIED_FIXED / ACCEPTED_RISK / NOT_REPRODUCIBLE_WITH_EVIDENCE / BLOCKED. A blocked round is not a pass. A skipped test is not a passed test.