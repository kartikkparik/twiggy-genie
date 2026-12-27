> Historical record from the 26 December 2026 audit rounds. Commits, counts and deployment ids in this file are from that day. The current state is in `AUDIT_FINAL_REPORT.md`.

# Audit Rounds

| Round | Name | Status | What ran |
|---|---|---|---|
| 1 | Source and trust boundaries | PASSED | Code review of src/agent, src/lib/guardrails, src/core; prompt-injection tests |
| 2 | Identity, auth, session | PASSED WITH DOCUMENTED LIMITATIONS | tests/auth.test.ts; timing side channel mitigated, residual documented |
| 3 | Authorization and IDOR | PASSED | tests/tools.test.ts isolation; mcp smoke per-user isolation |
| 4 | Commerce and money | PASSED | tests/tools.test.ts commerce; fuzz boundary tests |
| 5 | Confirmation, transactions, concurrency | PASSED WITH DOCUMENTED LIMITATIONS | tests/tools.test.ts; concurrency tests pass with DATABASE_URL |
| 6 | Diet, allergen, malicious data | PASSED | tests/guardrails.test.ts; prompt-injection tests |
| 7 | Agent and prompt injection | PASSED | tests/agent.test.ts; tests/prompt-injection.test.ts |
| 8 | MCP and external clients | PASSED | scripts/mcp-smoke.ts against live URL (ALL CHECKS PASSED) |
| 9 | DB, deployment, frontend, availability | PASSED WITH DOCUMENTED LIMITATIONS | tests/config.test.ts; load test documented (not run) |
| 10 | Independent final red team | PASSED WITH DOCUMENTED LIMITATIONS | Independent review on head `e61421e` dated 2026-12-26: core flows, auth, isolation, order lifecycle, MCP tools and CI passed. Findings N1-N6 (see AUDIT_FINAL_REPORT.md Round 10 section). |

This round additionally:
- Test-only endpoints fail-closed on Vercel (`config.e2eTestMode`).
- Rate-limiter fail-closed option for sensitive endpoints; per-account login limit.
- Timing padding on auth early returns.
- Request body size limit; HSTS header.

Commands: `npm run typecheck` (exit 0), `npm test` (128 passed, 13 skipped locally without DATABASE_URL; 141 passed with real Postgres), `npm run lint` (exit 0), `npm run build` (exit 0), `npm audit --omit=dev` (0 vulnerabilities). Browser E2E: 28 scenarios in CI. Raw terminal logs were removed before submission; the summaries stay in this file and `AUDIT_FINAL_REPORT.md`.