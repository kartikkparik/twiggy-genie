# Testing

## Commands

| Command | What it runs | Needs |
|---|---|---|
| `npm run typecheck` | `tsc --noEmit` over app, components, src, tests and scripts | nothing |
| `npm run lint` | ESLint flat config (`eslint .`) | nothing |
| `npm test` | Vitest suites on embedded PGlite (real PostgreSQL when `DATABASE_URL` is set) | nothing, or a Postgres URL |
| `npm run build` | Next.js production build | nothing |
| `npm run eval` | 40 scripted intents end to end in-process | nothing |
| `npm run http:smoke` | Auth, chat, cart, order and isolation checks over real HTTP | a running server (`BASE_URL`) |
| `npm run mcp:smoke` | MCP SDK client checks against `/mcp` | a running server (`BASE_URL`) |
| `npx playwright test` | 38 browser scenarios against a built server | Chromium plus system libraries |

## Latest local results (2026-12-27, `main`, Node 24)

| Check | Result |
|---|---|
| `npm run typecheck` | pass, 0 errors |
| `npm run lint` | pass, 0 errors, 57 warnings |
| `npm audit` / `npm audit --omit=dev` | 0 vulnerabilities / 0 vulnerabilities |
| `npm test` (PGlite) | 154 passed, 16 skipped (170 total); 13 files passed, 2 skipped (15 files) |
| `npm run build` | pass |
| `npm run eval` | 40/40 intents passed, 0 constraint violations, 3.05 avg tool calls, 52 ms avg, 0 tokens, $0 |
| `npm run http:smoke` | all checks passed |
| `npm run mcp:smoke` | 35 passed, 1 skipped (expired confirmation) |
| Playwright (38 scenarios) | 38 passed in the CI `e2e` job on `main` ([Actions](https://github.com/kartikkparik/twiggy-genie/actions/workflows/ci.yml?query=branch%3Amain)); not run on this machine (Chromium system libraries missing) |
| Vitest with real PostgreSQL | passed in the CI `verify` job on `main` ([Actions](https://github.com/kartikkparik/twiggy-genie/actions/workflows/ci.yml?query=branch%3Amain)); not run on this machine (no local Postgres) |

The 16 skipped PGlite tests are the suites that need real PostgreSQL: `tests/concurrency.test.ts` (6), `tests/rate-limit-abuse.test.ts` (9) and one auth concurrency case. They run in CI with a Postgres 16 service container, and locally with `DATABASE_URL=postgres://… npm test`.

The single MCP smoke skip is the expired-confirmation case: it needs a server started with a very short `CONFIRMATION_TTL_SECONDS`. Confirmation expiry is covered by unit tests, and it was verified once against production (see `docs/audits/AUDIT_FINAL_REPORT.md`).

## Lint warnings

`npm run lint` reports 0 errors and 57 warnings. Every warning is `@typescript-eslint/no-explicit-any` in test files, smoke scripts and the dynamic tool-result boundary (`src/agent/index.ts`, `src/core/tools.ts`), where a parsed JSON payload has no static type. No rule is disabled and no warning is hidden. Application code paths (`app/`, `components/`), the commerce core and the guardrails have no `any` left.

## Browser E2E

- Spec: `tests/e2e/browser.spec.ts`, 38 scenarios, real UI and real backend.
- Runs in the CI `e2e` job (`.github/workflows/ci.yml`): installs Chromium with system dependencies, builds the app, sets `E2E_TEST_MODE=true`, `ALLOW_CONSOLE_MAIL=true`, `RATE_LIMIT_ENABLED=false`, and runs against a Postgres 16 service. The Playwright report is uploaded as an artifact (14-day retention).
- Locally it needs the Chromium system libraries (`npx playwright install --with-deps chromium`). If those cannot be installed, set `PLAYWRIGHT_CHROMIUM_EXECUTABLE` to a system Chromium path.
- OTP codes are read through the test-only endpoints `/api/test/otp` and `/api/test/expire-otp`, which only answer when `E2E_TEST_MODE=true` and are hard-disabled in deployed environments.
- Only three scenarios use request interception (network failure, API error, chat error). All others hit the real backend.
- Each scenario creates its own user, so the suite is parallel-safe.

### Scenario list

1. Signup page renders.
2. Email verification: invalid OTP rejected.
3. Email verification: expired OTP rejected.
4. Successful verification logs in.
5. Login works.
6. Invalid credentials rejected.
7. Logout.
8. Session expiration shows the auth screen.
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
20. Confirmation acceptance and placement.
21. Order tracking.
22. Cancellation.
23. Cross-user access rejection.
24. Mobile viewport renders.
25. Network failure recovery (interception).
26. API error recovery (interception).
27. Invalid OTP then resend.
28. Expired session redirect.
29. Logout revokes the server-side session (copied cookie rejected).
30. Profile dialog moves focus in, closes on Escape and restores focus.
31. Generate token creates a token for the signed-in account.
32. City sheet is a dialog and closes on Escape.
33. Keyboard Enter sends a message and the order preview appears.
34. Mobile layout: no horizontal overflow, bottom tabs switch, page scrolls.
35. Auth page has no horizontal overflow at 360 / 390 / 768 / 1024 / 1440 px.
36. Order again re-adds the same dish and previews it.
37. After logout, reload shows the auth screen and protected APIs stay closed.
38. Chat error state is visible and the next message still works.

## Notes

- Vitest runs with `PGLITE_PATH=memory://` and no external services.
- In-process results are not proof about the deployed site. Production was probed read-only (HTTP status, security headers, `/api/test/otp` 404) and the MCP endpoint was smoke-tested with the official SDK client.
- Concurrency, idempotency and rate-limit abuse are tested only against real PostgreSQL (`tests/concurrency.test.ts`, `tests/rate-limit-abuse.test.ts`).
