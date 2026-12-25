# Audit Rounds

| Round | Name | Status | What ran |
|---|---|---|---|
| 1 | Source and trust boundaries | CODE REVIEW ONLY | Read src/agent, src/lib/guardrails, src/core; no dedicated test |
| 2 | Identity, auth, session | PASSED WITH DOCUMENTED LIMITATIONS | npm test (tests/auth.test.ts) 9 tests passing |
| 3 | Authorization and IDOR | PASSED WITH DOCUMENTED LIMITATIONS | tests/tools.test.ts "isolates carts and orders between users" |
| 4 | Commerce and money | PASSED WITH DOCUMENTED LIMITATIONS | tests/tools.test.ts commerce tests |
| 5 | Confirmation, transactions, concurrency | PASSED WITH DOCUMENTED LIMITATIONS | tests/tools.test.ts confirmation tests; concurrency tests skip without DATABASE_URL |
| 6 | Diet, allergen, malicious data | PASSED WITH DOCUMENTED LIMITATIONS | tests/guardrails.test.ts + tools allergen tests |
| 7 | Agent and prompt injection | PASSED WITH DOCUMENTED LIMITATIONS | tests/guardrails.test.ts injection + NLU tests |
| 8 | MCP and external clients | NOT RUN (BLOCKED) | scripts/mcp-smoke.ts not run (needs running server + token) |
| 9 | DB, deployment, frontend, performance | PASSED WITH DOCUMENTED LIMITATIONS | tests/config.test.ts; no live deploy |
| 10 | Independent final red team + F-series fixes | IN PROGRESS | F-01..F-11 addressed on fix/audit-round10; see AUDIT_FINDINGS.md |

Commands: `npm run typecheck` (exit 0), `npm test` (88 passed, 2 skipped), `npm run build` (exit 0).
EOF