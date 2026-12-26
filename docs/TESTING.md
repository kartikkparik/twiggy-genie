# Testing

## Commands
- `npm run typecheck` — TypeScript strict check.
- `npm test` — Vitest unit/integration tests (in-memory PGlite; real PostgreSQL when `DATABASE_URL` is set).
- `npm run build` — production build.
- `npm run eval` — in-process eval (40 intents).
- `npm run http:smoke` — HTTP auth/chat checks (needs running server).
- `npm run mcp:smoke` — MCP SDK checks (needs running server).
- `npm run test:campaign` — 163-scenario HTTP + MCP campaign (needs running server + dedicated database; see below).

## Coverage (verified 2026-12-26 on branch `audit/final-comprehensive-release`, Node 24, PostgreSQL 16)
- PGlite Vitest (no DATABASE_URL): 132 passed, 14 skipped (146 total) — guardrails, confirmation ids, isolation, simulator, agent, auth, email OTP, reset, rate limiting, email driver, prompt-injection, fuzz, indexes, config, body limits. The 14 skipped are the real-Postgres-only concurrency/idempotency (4), rate-limit abuse (9) and one auth concurrency case.
- Real Postgres Vitest (`DATABASE_URL=… npm test`; CI `verify` job): 146 passed, 0 skipped — adds concurrency/idempotency, duplicate placement rejection, no partial order on failed placement, cross-user isolation, logout session revocation, rate-limit abuse (9 cases).
- Browser E2E (CI `e2e` job): 38 passed (Playwright, Chromium, 1 worker) — see scenario list below.
- Campaign (`npm run test:campaign`): 163 passed, 0 failed, 0 skipped, 0 flaky (~19 s).

## Campaign (163 scenarios)

`scripts/e2e-campaign.ts` runs against a built server (`npx next start -p 3011`) backed by a dedicated PostgreSQL database, with `RATE_LIMIT_ENABLED=true`, `E2E_TEST_MODE=true`, `E2E_TEST_MODE_LOCAL_ONLY=true`. It creates unique users per scenario and cleans only `rate_limit_buckets` in that dedicated database at start. Categories: signup/login (14), logout/session (13), restaurant discovery (13), menu (10), cart (18), budget/dietary guardrails (17), preview/confirmation (13), order placement incl. same/different idempotency keys and concurrent duplicates (11), tracking/cancel (9), MCP over the official SDK client (11), security/adversarial (22), agent/chat (12). It covers all 9 MCP tools, invalid input/error codes, cross-user isolation, prompt-injection style messages, budget and allergen bypass attempts, confirmation reuse/expiry/cross-user, cart change after preview, and concurrent placement. Reports are written to `evals/results/campaign-*.json` (gitignored).

## Lint
- `npm run lint` — ESLint (flat config) with eslint-config-next. Latest: 0 errors, 68 warnings.

## Browser e2e
- Playwright spec: `tests/e2e/browser.spec.ts` (38 scenarios, real UI + real backend on Postgres 16).
- Runs in the CI `e2e` job (`.github/workflows/ci.yml`), which installs Chromium with system dependencies, builds, sets `E2E_TEST_MODE=true`, `ALLOW_CONSOLE_MAIL=true`, `RATE_LIMIT_ENABLED=false`, and runs `npx playwright test` against a Postgres 16 service. Playwright report is uploaded as an artifact (`playwright-report`, 14-day retention).
- Local runs need Chromium system libraries (`npx playwright install --with-deps chromium`), which may not be available in restricted sandboxes.
- OTP codes are read via the test-only endpoint `/api/test/otp` (and `/api/test/expire-otp` for the expired-OTP case), both gated to `E2E_TEST_MODE=true`; production auth is not weakened.
- Only the three failure-recovery scenarios (network failure, API error, chat error) use request interception; all other scenarios hit the real backend. The optional `PLAYWRIGHT_CHROMIUM_EXECUTABLE` env var lets the config use a system Chromium in restricted sandboxes; CI uses the bundled Chromium.
- Each scenario creates its own user; tests are independent and stable under parallel execution.

### Scenario list (all in `tests/e2e/browser.spec.ts`)
1. Signup page renders.
2. Email verification: invalid OTP rejected.
3. Email verification: expired OTP rejected.
4. Successful verification logs in.
5. Login works.
6. Invalid credentials rejected.
7. Logout.
8. Session expiration shows auth screen.
9. Profile configuration.
10. Dietary preference changes.
11. Allergen configuration.
12. Restaurant search.
13. Restaurant menu.
14. Dish selection / card renders.
15. Cart addition.
16. Quantity modification.
17. Cart removal.
18. Preview order.
19. Confirmation rejection (decline).
20. Confirmation acceptance + placement.
21. Order tracking.
22. Cancellation.
23. Cross-user access rejection.
24. Mobile viewport renders.
25. Network failure recovery (interception).
26. API error recovery (interception).
27. Invalid OTP then resend.
28. Expired session redirect.
29. Logout revokes the server-side session (copied cookie rejected).
30. Profile dialog focus trap, Escape close and focus restore.
31. Generate token creates a token for the signed-in account.
32. City sheet is a dialog and closes with Escape.
33. Keyboard Enter sends a message and the order preview appears.
34. Mobile layout: no horizontal overflow, bottom tabs switch, chat scrolls.
35. Auth page has no horizontal overflow at 360/390/768/1024/1440 px.
36. Order again re-adds the same dish and previews it.
37. After logout, reload shows the auth screen and protected APIs stay closed.
38. Chat error state is visible and the next message still works.

## Notes
- Tests use `PGLITE_PATH=memory://` and no external services for Vitest.
- Live/deployed verification is run by the maintainer; in-process results are not deployed HTTP proof.
- Concurrency tests live in `tests/concurrency.test.ts` and run in the real-Postgres CI job.
