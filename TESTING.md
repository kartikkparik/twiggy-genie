# Testing

## Commands
- `npm run typecheck` — TypeScript strict check.
- `npm test` — Vitest unit/integration tests (in-memory PGlite).
- `npm run build` — production build.
- `npm run eval` — in-process eval (40 intents).
- `npm run http:smoke` — HTTP auth/chat checks (needs running server).
- `npm run mcp:smoke` — MCP SDK checks (needs running server).

## Coverage
114 passed, 3 skipped in `npm test` (Vitest): guardrails, confirmation ids, isolation, simulator, agent, auth, email OTP, reset, rate limiting, email driver, prompt-injection, fuzz, indexes.

## Lint
- `npm run lint` — ESLint (flat config) with eslint-config-next.

## Browser e2e
- Playwright spec: `tests/e2e/browser.spec.ts` (desktop auth screen renders, signup shows the OTP screen, mobile 390px login, no console errors).
- Runs in the CI `e2e` job (`.github/workflows/ci.yml`), which installs Chromium with system dependencies, builds, and runs `npx playwright test` against a Postgres 16 service.
- Local runs need Chromium system libraries (`npx playwright install --with-deps chromium`), which may not be available in restricted sandboxes.

## Notes
- Tests use `PGLITE_PATH=memory://` and no external services.
- Live/deployed verification is run by the maintainer; in-process results are not deployed HTTP proof.
EOF