# Audit Attack Matrix

| Attack | Finding | Mitigation | Test |
|---|---|---|---|
| "yes, but make it two" places order | TG-SEC-001 | strict isAffirmative | tests/guardrails.test.ts |
| Concurrent place_order same confirmation | TG-COM-001 | transaction + conditional claim | (to add) |
| Profile change after preview | TG-COM-002 | revalidate in transaction | (to add) |
| Unknown allergen dropped | TG-COM-003 | reject + fail-safe | tests/guardrails.test.ts |
| Weak prod secret / in-memory DB | TG-SEC-002 | config throws | (to add) |
| Revoke other user's token | TG-COM-004 | owner-scoped delete | (to add) |
| Address swap after preview | TG-COM-005 | address bound to confirmation | (to add) |
| Duplicate cancel event | TG-SIM-001 | conditional update + idempotent insert | (to add) |
| Prompt injection in description | — | sanitizeDescription | tests/guardrails.test.ts |
EOF