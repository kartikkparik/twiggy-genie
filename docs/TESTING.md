# Testing

## Commands
- `npm run typecheck` — TypeScript strict check.
- `npm test` — Vitest unit/integration tests (in-memory PGlite).
- `npm run build` — production build.
- `npm run eval` — in-process eval (40 intents).
- `npm run http:smoke` — HTTP auth/chat checks (needs running server).
- `npm run mcp:smoke` — MCP SDK checks (needs running server).

## Coverage
- PGlite Vitest (no DATABASE_URL): 128 passed, 13 skipped (141 total) — guardrails, confirmation ids, isolation, simulator, agent, auth, email OTP, reset, rate limiting, email driver, prompt-injection, fuzz, indexes, config. The 13 skipped are the real-Postgres-only concurrency/idempotency tests.
- Real Postgres Vitest (CI `verify` job, "Tests (real Postgres, includes concurrency)"): 141 passed, 0 skipped — adds concurrency/idempotency, duplicate placement rejection, no partial order on failed placement, cross-user isolation, rate-limit abuse (9 cases).
- Browser E2E (CI `e2e` job): 28 passed (Playwright, Chromium, 1 worker) — see scenario list below.

## Lint
- `npm run lint` — ESLint (flat config) with eslint-config-next.

## Browser e2e
- Playwright spec: `tests/e2e/browser.spec.ts` (28 scenarios, real UI + real backend on Postgres 16).
- Runs in the CI `e2e` job (`.github/workflows/ci.yml`), which installs Chromium with system dependencies, builds, sets `E2E_TEST_MODE=true`, `ALLOW_CONSOLE_MAIL=true`, `RATE_LIMIT_ENABLED=false`, and runs `npx playwright test` against a Postgres 16 service. Playwright report is uploaded as an artifact (`playwright-report`, 14-day retention).
- Local runs need Chromium system libraries (`npx playwright install --with-deps chromium`), which may not be available in restricted sandboxes.
- OTP codes are read via the test-only endpoint `/api/test/otp` (and `/api/test/expire-otp` for the expired-OTP case), both gated to `E2E_TEST_MODE=true`; production auth is not weakened.
- Only the two failure-recovery scenarios (network failure, API error) use request interception; all other scenarios hit the real backend.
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

## Notes
- Tests use `PGLITE_PATH=memory://` and no external services for Vitest.
- Live/deployed verification is run by the maintainer; in-process results are not deployed HTTP proof.
- Concurrency tests live in `tests/concurrency.test.ts` and run in the real-Postgres CI job.
