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
| 10 | Independent red team | READY WITH DOCUMENTED LIMITATIONS (2026-12-25) | Independent review by red-team chat; no high or critical vulnerabilities; 28 browser E2E + concurrency green in CI |

The audit is blocking in CI at commit `0bb3c15` (`npm audit --omit=dev` no longer uses `|| true`).

Commands: `npm run typecheck` (exit 0), `npm test` (114 passed, 3 skipped locally; 118 passed with real Postgres), `npm run lint` (exit 0), `npm run build` (exit 0), `npm audit --omit=dev` (0 vulnerabilities), `npm run eval` (40/40), `npm run mcp:smoke` (live, passed), `npm run http:smoke` (local, passed). Browser E2E: 28/28 in CI run https://github.com/kartikkparik/twiggy-genie/actions/runs/51815838186. Evidence in `AUDIT_EVIDENCE/`.