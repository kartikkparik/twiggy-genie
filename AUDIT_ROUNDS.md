# Audit Rounds

| Round | Name | Status | Evidence |
|---|---|---|---|
| 1 | Source and trust boundaries | PASSED WITH DOCUMENTED LIMITATIONS | AUDIT_ARCHITECTURE.md |
| 2 | Identity, auth, session | PASSED WITH DOCUMENTED LIMITATIONS | tests/auth.test.ts |
| 3 | Authorization and IDOR | PASSED WITH DOCUMENTED LIMITATIONS | code review + tests |
| 4 | Commerce and money | PASSED WITH DOCUMENTED LIMITATIONS | tests/tools.test.ts |
| 5 | Confirmation, transactions, concurrency | PASSED WITH DOCUMENTED LIMITATIONS | src/core/orders.ts |
| 6 | Diet, allergen, malicious data | PASSED WITH DOCUMENTED LIMITATIONS | tests/guardrails.test.ts |
| 7 | Agent and prompt injection | PASSED WITH DOCUMENTED LIMITATIONS | src/agent/* |
| 8 | MCP and external clients | PASSED WITH DOCUMENTED LIMITATIONS | scripts/mcp-smoke.ts |
| 9 | DB, deployment, frontend, performance | PASSED WITH DOCUMENTED LIMITATIONS | config/db changes |
| 10 | Independent final red team | NOT STARTED | — |

Notes:
- Rounds 2-9 rely on existing tests plus code review; new concurrency tests are a follow-up.
- Round 10 not run in this pass; must be run by reviewer.
- Blocked: live deploy/smoke (user-owned). No Vercel token in this workspace.
EOF