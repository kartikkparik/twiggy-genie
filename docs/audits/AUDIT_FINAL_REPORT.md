# Release audit record — Twiggy Genie

> Point-in-time record of the 27 December 2026 release audit pass. Commits, counts and deployment ids below are from that pass and are kept as history. For the current state see `README.md`, `docs/ROUND2_COMPLIANCE_CHECK.md` and the latest CI run on `main`. Later changes: PR #24 and #26 (plain replies when a dish or restaurant is not on the menu), PR #25 and #27 (docs cleanup, compliance check, archive logs removed), PR #28 (preview card keeps its delivery address), PR #29 (city change clears a cart from another city), PR #30 (mobile city sheet opens above the bottom tabs and scrolls).

Last updated 27 December 2026, from `main` at `8617f54a26f0aa8bd7ce964b3f1d664ff96908b7` (PR #21).

**Verdict: READY WITH DOCUMENTED LIMITATIONS.** No open Critical or High issue. Every remaining limitation is listed in section 6 and is covered by a test or a documented manual step.

## 1. Scope and starting point

Inspected the real code on current `main`: `src/` (agent, auth, core commerce, db, lib, mcp), `app/` routes, `components/`, `scripts/`, `tests/`, `data/`, CI workflow and the docs set. Earlier rounds are kept in `AUDIT_ROUNDS.md`, `AUDIT_FINDINGS.md` and the archive; this file records the final state only.

- Starting commit: `8617f54` (PR #21 squash).
- Production before this pass: state READY, git commit `8617f54`, alias `twiggy-genie-opal-three.vercel.app`.

## 2. What changed in this pass

- **Lint**: removed unused imports and variables (`app/api/auth/me/route.ts`, `app/mcp/route.ts`, `tests/email.test.ts`, `tests/logout-session.test.ts`, `tests/rate-limit-abuse.test.ts`, `scripts/mcp-smoke.ts`), used `const` where the variable is never reassigned (`scripts/eval.ts`, `scripts/http-smoke.ts`), and fixed the anonymous default export in `eslint.config.mjs`. 70 → 57 warnings, 0 errors.
- **Types**: `components/Dashboard.tsx` now types streamed chat events (`ChatEvent`) instead of `any`, and `src/core/orders.ts` casts the dish row to `GuardSubject` instead of `any`.
- **Docs**: README, `docs/SUBMISSION.md`, `docs/TESTING.md`, `docs/DEPLOYMENT.md`, `SECURITY.md` and this report were rewritten against measured results; stale counts, old branch names and old commit references were removed. The README contact name was corrected.

## 3. Test evidence (run on 2026-12-27)

| Check | Result |
|---|---|
| `npm run typecheck` | pass, 0 errors |
| `npm run lint` | 0 errors, 57 warnings |
| `npm audit` / `npm audit --omit=dev` | 0 vulnerabilities / 0 vulnerabilities |
| `npm test` (PGlite) | 146 passed, 16 skipped (162 total) |
| `npm run build` | pass |
| `npm run eval` | 40/40 intents, 0 constraint violations, 3.05 avg tool calls, ~54 ms avg |
| `npm run http:smoke` (local server) | all checks passed |
| `npm run mcp:smoke` (local server, official SDK) | 35 passed, 1 skipped |
| Vitest on real PostgreSQL 16 | passed in CI `verify` job (run 52046019261) |
| Playwright, 38 scenarios | passed in CI `e2e` job (run 52046019261) |

Skipped, with the reason:

- 16 PGlite tests need a real PostgreSQL server (concurrency, rate-limit abuse, one auth concurrency case). No Postgres binary on this machine; CI runs them against a Postgres 16 service.
- 1 MCP smoke case (expired confirmation) needs a server started with a short `CONFIRMATION_TTL_SECONDS`. Unit tests cover expiry, and it was verified once against production in an earlier round.
- Playwright cannot launch on this machine: Chromium is present but the container lacks the system libraries (`libnspr4` and others) and has no package manager access. CI installs them.

## 4. Security review

Re-checked against the code and tests, no new Critical or High issue:

| Area | State | Evidence |
|---|---|---|
| Passwords | scrypt with random salt | `tests/auth.test.ts` |
| Sessions | HS256 JWT in HttpOnly SameSite=Lax cookie, Secure in production, `session_version` bump on logout and reset | `tests/logout-session.test.ts`, E2E 29 and 37 |
| OTP | 6-digit, HMAC-hashed, 10-min TTL, 5 attempts, 3 sends per email per hour, advisory-lock serialised | `tests/email.test.ts`, `tests/auth.test.ts` |
| MCP tokens | random `tgp_…`, stored as SHA-256, user-bound, revocable | `tests/tools.test.ts`, MCP smoke |
| Authz / IDOR | every cart, order, confirmation and token query filters by `user_id`; cross-user reads return not-found | `tests/tools.test.ts`, HTTP smoke isolation checks, E2E 23 |
| Input / injection | Zod on every route and tool, SQL only through parameterised queries, restaurant text sanitised before prompt use | `tests/prompt-injection.test.ts`, `tests/fuzz.test.ts` |
| CSRF / XSS | session cookie SameSite=Lax, JSON-only APIs, React escaping, no `dangerouslySetInnerHTML` in app code | code review |
| Body limits | 1 MB cap on JSON and on `/mcp`, enforced while streaming | `tests/body-limit.test.ts` |
| Rate limiting | shared Postgres limiter; auth, eval, MCP, chat and place-order fail closed | `tests/rate-limit-abuse.test.ts`, `tests/rate-limit-failclosed.test.ts` |
| Orders | single-use confirmation id bound to user + cart hash + total, 10-min TTL, transactional placement, idempotency key, `confirm_over_limit` above ₹2,000 | `tests/concurrency.test.ts`, `tests/tools.test.ts`, HTTP smoke |
| Guardrails | diet, allergen (unknown allergen data treated as unsafe), closed restaurant, budget | `tests/guardrails.test.ts`, `tests/tools.test.ts` |
| Secrets | no secrets in tracked files or git history; test-only endpoints 404 in production | `git log` review, production probe |

Dependency audit is clean on both `npm audit` and `npm audit --omit=dev`.

## 5. Frontend review

The only frontend change is a type annotation in `components/Dashboard.tsx`; no visual or behavioural change. Navigation, dialog focus handling, Escape-to-close, keyboard send, responsive widths without horizontal overflow, and the loading/empty/error states are covered by the 38 Playwright scenarios listed in `docs/TESTING.md`. Those scenarios run in CI, not on this machine.

## 6. Remaining limitations

- Real-PostgreSQL suites and Playwright run in CI only for this pass.
- 57 lint warnings remain, all `no-explicit-any` at test and dynamic-JSON boundaries. No rule is disabled.
- The live app exposes no build SHA, so the deployed commit is confirmed through the Vercel API, not from an HTTP header.
- Timing side channels on signup, resend and password reset are narrowed but not removed; the email send path is not constant-time.
- Third-party MCP clients other than the official SDK client are configured but not individually tested.
- Allergen safety is dataset-based and not medical-grade.
- Carts hold one restaurant at a time; the order simulator runs in seconds for demo speed.
- The deployed agent is deterministic; no LLM key is set in production.

## 7. Deployment and branch state

- This pass was merged as `4db0fcf` and deployed: state READY, git commit `4db0fcf`, aliases `twiggy-genie-opal-three.vercel.app` and `twiggy-genie-kartikkparik.vercel.app`, verified through the Vercel API on 2026-12-27.
- `main` is protected: pull requests are required, the checks `verify` and `e2e` must pass, force pushes and branch deletion are blocked.
