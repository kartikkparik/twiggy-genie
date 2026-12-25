# Audit Baseline

- Repo: https://github.com/kartikkparik/twiggy-genie
- Baseline commit: `f43d891` (feat(email): add Brevo mail driver with priority over Resend (#6))
- Branch for audit work: `chore/security-hardening` (created from `main` at `f43d891`)
- Audit start date: 2026-12-25
- Node: >=20 (tested 24). Next.js 15.5.31, React 19.3.1, TypeScript 6.0.3.
- Database: Postgres (node-pg) or PGlite (embedded). Vercel + Neon in production.
- Tests at baseline: 71 passing (vitest), typecheck exit 0.
- Live app: https://twiggy-genie-opal-three.vercel.app (deployed by user).
- No Vercel token available in this workspace; production deploy and live smoke are run by the user.

## Scope
Full adversarial security audit and hardening of Twiggy Genie: auth, sessions, authorization/IDOR, commerce (cart/order/confirmation), money, diet/allergen guardrails, agent/prompt injection, MCP external clients, database, deployment, frontend, performance, CI, docs.

## Out of scope
- Rewriting the app or removing features.
- Weakening auth, diet, allergen or confirmation rules.
- Real email to kartikpare0@gmail.com.
- Production deploy (user-owned).

## Evidence
All round evidence goes under `AUDIT_EVIDENCE/` (created per round). Commands and outputs are recorded in `AUDIT_ROUNDS.md`.

## Status legend
NOT STARTED / IN PROGRESS / BLOCKED / FAILED / PASSED WITH DOCUMENTED LIMITATIONS / PASSED. A blocked round is not a pass.
EOF