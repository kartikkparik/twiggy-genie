# Testing

## Commands
- `npm run typecheck` — TypeScript strict check.
- `npm test` — Vitest unit/integration tests (in-memory PGlite).
- `npm run build` — production build.
- `npm run eval` — in-process eval (40 intents).
- `npm run http:smoke` — HTTP auth/chat checks (needs running server).
- `npm run mcp:smoke` — MCP SDK checks (needs running server).

## Coverage
71 unit/integration tests: guardrails, confirmation ids, isolation, simulator, agent, auth, email OTP, reset, rate limiting, email driver.

## Notes
- Tests use `PGLITE_PATH=memory://` and no external services.
- Live/deployed verification is run by the maintainer; in-process results are not deployed HTTP proof.
EOF