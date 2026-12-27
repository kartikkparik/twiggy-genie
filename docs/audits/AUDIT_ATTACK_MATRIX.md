> Historical record from the 26 December 2026 audit rounds. Commits, counts and deployment ids in this file are from that day. The current state is in `AUDIT_FINAL_REPORT.md`.

# Audit Attack Matrix

| Attack | Finding | Mitigation | Test |
|---|---|---|---|
| "yes, but make it two" places order | TG-SEC-001 | strict isAffirmative | tests/guardrails.test.ts |
| Concurrent place_order same confirmation | TG-COM-001 | transaction + conditional claim | tests/concurrency.test.ts (skip without DB) |
| Profile change after preview | TG-COM-002 | revalidate in transaction | tests/tools.test.ts (place_order revalidation) |
| Unknown allergen dropped | TG-COM-003 | reject + fail-safe | tests/guardrails.test.ts + tools.test.ts |
| Weak prod secret / in-memory DB | TG-SEC-002 | config throws | tests/config.test.ts |
| Revoke other user's token | TG-COM-004 | owner-scoped delete | tests/tools.test.ts (profile and tokens) |
| Address swap after preview | TG-COM-005 | address bound to confirmation | tests/tools.test.ts |
| Duplicate cancel event | TG-SIM-001 | conditional update + idempotent insert | tests/tools.test.ts (cancellation) |
| Prompt injection in description | — | sanitizeDescription | tests/guardrails.test.ts |
