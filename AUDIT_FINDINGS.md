# Audit Findings

| ID | Severity | Title | Status |
|---|---|---|---|
| TG-SEC-001 | High | Over-broad affirmative parser could authorize orders on "yes, but..." | Fixed |
| TG-COM-001 | Critical | Non-atomic order placement | Fixed |
| TG-COM-002 | High | Diet/allergen not revalidated at placement | Fixed |
| TG-COM-003 | High | Allergen metadata silently dropped | Fixed |
| TG-SEC-002 | High | Production config fail-open (secret, DB, mail, TLS) | Fixed |
| TG-COM-004 | Medium | API token lifecycle (no revoke/cap) | Fixed |
| TG-COM-005 | Medium | Delivery address not bound to confirmation | Fixed |
| TG-SIM-001 | Medium | Simulator/cancellation non-atomic, duplicate events | Fixed |
| TG-MCP-001 | Low | MCP CORS allows any origin (intentional for public MCP) | Accepted |
| TG-DB-001 | Low | Transitive postcss vuln in next (build-time) | Accepted risk |
| TG-RATE-001 | Low | In-memory rate limiter per instance | Documented limitation |

## Details

### TG-SEC-001
- File: src/agent/nlu.ts (isAffirmative), src/agent/index.ts
- Root cause: regex matched any message starting with yes/haan, including "yes, but make it two".
- Attack: user says "yes, but make it two" → order placed.
- Fix: standalone unambiguous yes only; ambiguous input does not place.
- Test: tests/guardrails.test.ts.

### TG-COM-001
- File: src/core/orders.ts, src/db/index.ts
- Root cause: claim then insert without transaction; rollback manual.
- Fix: Db.transaction abstraction (pg + pglite) wrapping validate+claim+insert+event+clear cart.
- Tests: concurrency to be added.

### TG-COM-002
- File: src/core/orders.ts, src/core/cart.ts
- Root cause: guardrails checked at add-to-cart and preview but not final placement.
- Fix: revalidate each cart dish against current profile inside transaction; profile change invalidates preview via cart hash? Address/total binding; profile guardrail recheck throws ALLERGEN/DIET blocked.

### TG-COM-003
- File: src/lib/guardrails.ts, src/core/users.ts
- Root cause: normalizeAllergens dropped unknown silently.
- Fix: reject unsupported allergen input; fail-safe on unknown dish allergen metadata.

### TG-SEC-002
- File: src/lib/config.ts, src/db/index.ts, src/lib/email.ts
- Root cause: dev defaults and in-memory fallback in production; TLS disabled.
- Fix: throw in production for weak/missing secret, missing DB, missing mail driver; rejectUnauthorized=true.

### TG-COM-004
- File: src/core/users.ts, app/api/auth/tokens/[id]/route.ts
- Root cause: no revoke/cap/list.
- Fix: revokeApiToken (owner-scoped), listApiTokens, cap 10 tokens per user, DELETE endpoint.

### TG-COM-005
- File: src/core/orders.ts, src/core/confirmations.ts, src/db/schema.ts
- Root cause: address taken from profile at placement, not preview.
- Fix: address stored in confirmation and used at placement.

### TG-SIM-001
- File: src/core/simulator.ts, src/core/orders.ts (cancelOrder)
- Root cause: unconditional updates, duplicate events possible.
- Fix: conditional updates, idempotent event inserts.

### TG-MCP-001
- File: app/mcp/route.ts
- Status: Accepted. CORS * is intended for public MCP endpoint. Auth is via bearer token.

### TG-DB-001
- Dependency: next → postcss (moderate/high). Fix requires major next upgrade; accepted risk (build-time, no attacker-controlled CSS input).

### TG-RATE-001
- File: src/lib/rate-limit.ts
- Status: Documented limitation. In-memory per instance; multi-instance not shared. Acceptable for current scale.
EOF