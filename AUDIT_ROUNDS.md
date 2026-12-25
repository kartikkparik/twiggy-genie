# Audit Rounds

| Round | Name | Status | What ran |
|---|---|---|---|
| 1 | Source and trust boundaries | PASSED | Code review of src/agent, src/lib/guardrails, src/core; prompt-injection tests |
| 2 | Identity, auth, session | PASSED WITH DOCUMENTED LIMITATIONS | tests/auth.test.ts (F-series); timing side channel documented |
| 3 | Authorization and IDOR | PASSED | tests/tools.test.ts isolation; mcp smoke per-user isolation |
| 4 | Commerce and money | PASSED | tests/tools.test.ts commerce; fuzz boundary tests |
| 5 | Confirmation, transactions, concurrency | PASSED WITH DOCUMENTED LIMITATIONS | tests/tools.test.ts; concurrency tests pass with DATABASE_URL |
| 6 | Diet, allergen, malicious data | PASSED | tests/guardrails.test.ts; prompt-injection tests |
| 7 | Agent and prompt injection | PASSED | tests/agent.test.ts; tests/prompt-injection.test.ts |
| 8 | MCP and external clients | PASSED | scripts/mcp-smoke.ts against live URL (ALL CHECKS PASSED) |
| 9 | DB, deployment, frontend, performance | PASSED WITH DOCUMENTED LIMITATIONS | tests/config.test.ts; no load test (documented) |
| 10 | Independent red team + F-series fixes | PASSED | F-01..F-11 fixed and deployed at 3d196a5 |
| 11 | Allergen enumeration closeout | PASSED | fix/enumeration-allergen-order merged; regression test added |

Commands: `npm run typecheck` (exit 0), `npm test` (114 passed, 3 skipped), `npm run lint` (exit 0), `npm run build` (exit 0), `npm audit --omit=dev` (3 vulnerabilities, report only), `npm run eval` (40/40), `npm run mcp:smoke` (live, passed), `npm run http:smoke` (local, passed). Evidence in `AUDIT_EVIDENCE/`.