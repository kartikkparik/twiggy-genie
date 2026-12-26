# AUDIT_FINAL_REPORT.md — Twiggy Genie final round-2 security hardening

> Historical audit evidence from the round-2 closure work. Current main is `872a917` (PR #14); production runs `556620a`. Numbers below reflect the CI run recorded for that round and have been refreshed to the current main's CI run `51883319207` where applicable.

## A. Executive Summary

**Inspected.** Closure work is on branch `chore/audit-closure-evidence` from actual latest main `556620a`. The earlier hardening round ran on `final/round2-complete-security-hardening` from `3dad700`. Source (auth, users, verifications, cart, orders, confirmations, search, simulator, agent, MCP server, tools), database schema/migrations, all API routes, config, email driver, guardrails, rate limiter, CI workflow, tests, docs. Live deployment probed over real HTTP (read-only).

**Changed this round.**
- Branch `final/round2-complete-security-hardening` created from `3dad700` (squash of prior PR #12).
- Test-only endpoints (`/api/test/otp`, `/api/test/expire-otp`) now fail-closed on Vercel via `config.e2eTestMode` (never active in production even if `E2E_TEST_MODE=true`).
- Rate limiter: added `failClosed` option; sensitive auth/eval endpoints now fail closed when shared storage is unavailable (prevents DB-pressure bypass). Per-account login limit added. Fallback path now logs.
- Timing side channels: padded early-return paths in signup/resend/password-reset to reduce registration-state leakage.
- Request body size limit (1 MB) in `readJson`.
- Security headers: added `Strict-Transport-Security`.
- Config: `e2eTestMode` getter.
- Docs and evidence files.

**Unresolved / blocked.**
- Concurrency tests run in CI against real Postgres only.
- Deployed-SHA comparison needs a Vercel token (lead-owned); the live app exposes no build SHA (see docs/archive/historical/audit-evidence-2026-12-26/deployment-sha-proof.md).
- Independent review pass 1 on head `e61421ebe71426b7d395cc60fac9eb4a5e68201a` (2026-12-26): verdict READY WITH DOCUMENTED LIMITATIONS. Core flows, auth, isolation, order lifecycle, MCP tools and CI passed. Findings N1-N6 recorded below.
- Independent review pass 2 on head `dd3b105` (2026-12-26): all findings verified/fixed (N1, N3, N4, N5 VERIFIED_FIXED; N2 accepted risk; N6 not applied with reason).
- Doc-only fix `81cb77cd91fb84b94c05f522e88c3d397ebcf08d` (CI-verified only, N7 wording).
- PR #13 squash-merged into main as `556620a14cdbec53d31bf4243ecb7c703c54cc95` (production deployed, deployment dpl_AAUb5AzRD8zegaQX2gDkKieMrekL, state READY).
- Verified chain (in order): pass 1 `e61421e` -> pass 2 `dd3b105` -> doc-only `81cb77c` -> squash `556620a`.
- Deployment SHA proof: live response exposes no git SHA (no NEXT_PUBLIC build sha / version route / header). Vercel API proof (lead-owned) confirms alias -> deployment with git commit `556620a`. Build id in HTML (`6hnvLSojAy_BiM2GiZGNs`) is deployment-specific but not a git SHA. Smallest safe addition proposed for later: expose `NEXT_PUBLIC_BUILD_SHA` from `VERCEL_GIT_COMMIT_SHA` at build time. Not added now.
- Live HTTP smoke against production passed (see docs/archive/historical/audit-evidence-2026-12-26/live-http-smoke.md and mcp-smoke-production.txt): security headers incl. HSTS present, /api/test/otp 404, fresh signup + demo login, cart/preview, place order above ₹2,000 with confirmation, track, cancel, per-user isolation. Two test users max.
- MCP smoke against production /mcp passed for all 9 tools (see docs/archive/historical/audit-evidence-2026-12-26/mcp-smoke-production.txt).
- Rate-limit abuse tests added (tests/rate-limit-abuse.test.ts); they run inside the existing real-Postgres CI step with RATE_LIMIT_ENABLED=true (no new CI job). Fail-closed covered by tests/rate-limit-failclosed.test.ts.
- Confirmation expiry (TTL 600s) live verify: COMPLETED. place_order rejected (CONFIRMATION_EXPIRED), no order created. Evidence: docs/archive/historical/audit-evidence-2026-12-26/expiry-wait-production.txt.

**Release recommendation.** READY WITH DOCUMENTED LIMITATIONS. No known Critical/High exploitable production dependency vulnerability (audit clean). Core auth, isolation, order lifecycle, confirmation replay and cancellation verified. Residual gaps documented in section E.

## B. Code Changes (this branch)

- `src/lib/config.ts` — `e2eTestMode` getter (Vercel fail-closed).
- `app/api/test/otp/route.ts`, `app/api/test/expire-otp/route.ts` — use `config.e2eTestMode`.
- `src/lib/rate-limit.ts` — `failClosed` option + logging.
- `app/api/auth/*` — failClosed on sensitive limits; per-account login limit.
- `src/core/verifications.ts` — timing padding on early returns.
- `src/lib/http.ts` — request body size limit.
- `next.config.mjs` — HSTS header.
- Docs and evidence files.

## C. Test Evidence

- Typecheck: `npm run typecheck` exit 0.
- Lint: `npm run lint` 0 errors (warnings pre-existing policy).
- Tests (CI verify job 51883319207, 2026-12-26, head 872a917): PGlite step — 128 passed, 13 skipped. Real Postgres step — 141 passed, 0 skipped. Run URL: https://github.com/kartikkparik/twiggy-genie/actions/runs/51883319207
- Build: `npm run build` exit 0.
- Audit: `npm audit` and `npm audit --omit=dev` — 0 vulnerabilities.
- Browser E2E: 28 scenarios in CI.
- Concurrency: passes in CI real Postgres.

## D. Ten-Round Results

See `AUDIT_ROUNDS.md`. Round 10 independent verification completed on `e61421e` (2026-12-26): PASSED WITH DOCUMENTED LIMITATIONS.

## Round 10 independent review (2026-12-26)

Independent red-team review of head `e61421ebe71426b7d395cc60fac9eb4a5e68201a`. Verdict: READY WITH DOCUMENTED LIMITATIONS. Core flows, auth, isolation, order lifecycle, MCP tools and CI all passed. Findings:

| ID | Severity | Title | Status |
|---|---|---|---|
| N1 | Medium | Request body limit bypassable (chunked / spoofed Content-Length; /mcp uncapped) | VERIFIED_FIXED (streaming cap in readJson + /mcp; 413) |
| N2 | Low-Medium | Timing side channel on signup/resend/password reset (email-send path not constant-time) | ACCEPTED_RISK (documented with measured numbers below) |
| N3 | Low-Medium | MCP, chat, place-order not fail-closed on limiter storage outage | VERIFIED_FIXED (failClosed on all three) |
| N4 | Low | Vercel detection brittle (VERCEL === '1') | VERIFIED_FIXED (deployed-env detection + local-only opt-in) |
| N5 | Low | Stale docs (rate-limit in-memory claim; timing dummy-hash claim) | VERIFIED_FIXED (SECURITY.md corrected) |
| N6 | Low | HSTS preload optional | NOT_APPLIED (reason: production domain not registered in the HSTS preload list; adding the directive alone would advertise an unregistered commitment) |
| N7 | Low | Stale in-memory rate-limit wording in docs | VERIFIED_FIXED (docs corrected; rate limits are shared Postgres, sensitive paths fail-closed on storage outage) |

Measured timing (local, 20 iterations each, PGlite dev mail driver, no network): signup existing-email path median 152 ms (150 ms setTimeout pad + DB lookup); signup new-email path median 44 ms (scrypt + verification insert + dev mail). Observed gap ~108 ms remains because the early-return path cannot safely replicate the email send or avoid the pad without leaking registration state the other way. Password reset shows a similar shape (existing account ~150 ms pad vs unknown account ~150 ms pad, plus send on the known path). This is accepted as a residual risk.

## E. Residual risks and documented limitations

- Timing side channels reduced but not eliminated (email-send path not constant-time).
- Rate-limit fallback is per-process when shared storage is unavailable; sensitive endpoints now fail closed.
- `sessionUserId` DB round trip per request; transient DB error can log a user out.
- Test-only endpoints ship in production build but are unreachable on Vercel (fail-closed guard).
- Concurrency tests run in CI against real Postgres only.
- Short-TTL confirmation expiry: VERIFIED on production. TTL 600s (expires_in_seconds 600, expires_at 2026-12-26T02:06:15.294Z). Confirmation id cf_[REDACTED]. Waited 610s; place_order returned CONFIRMATION_EXPIRED; orders list empty before and after. Evidence: docs/archive/historical/audit-evidence-2026-12-26/expiry-wait-production.txt.
- Deployed-SHA comparison: Vercel API proof lead-owned; live app exposes no build SHA (see docs/archive/historical/audit-evidence-2026-12-26/deployment-sha-proof.md).

## F. Release Decision

READY WITH DOCUMENTED LIMITATIONS. Independent Round 10 verification completed on `e61421e` (2026-12-26); see Round 10 section.

## G. Repository State

- Starting commit: `3dad7002affe8dc061944d8dbac837e6c81d2756`.
- Working branch: `final/round2-complete-security-hardening`.
- Final commit: see git log after push.
- Tests: typecheck 0, lint 0 errors, PGlite 128 passed/13 skipped, real Postgres 141 passed, build 0, audit 0 vulns, browser E2E 28.
- Deployment status: production is live at `twiggy-genie-opal-three.vercel.app`, deployed from commit 556620a (PR #13, deployment dpl_AAUb5AzRD8zegaQX2gDkKieMrekL, state READY). Latest main (872a917) is ahead of the deployed SHA by docs/tests only; the live app's build SHA is not exposed (see docs/archive/historical/audit-evidence-2026-12-26/deployment-sha-proof.md).