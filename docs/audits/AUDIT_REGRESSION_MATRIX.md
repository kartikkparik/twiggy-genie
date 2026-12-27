> Historical record from the 26 December 2026 audit rounds. Commits, counts and deployment ids in this file are from that day. The current state is in `AUDIT_FINAL_REPORT.md`.

# Audit Regression Matrix

| Finding | Regression test path | Status |
|---|---|---|
| TG-SEC-001 | tests/guardrails.test.ts (affirmative parser) | Passing |
| TG-COM-001 | tests/tools.test.ts + tests/concurrency.test.ts | Passing |
| TG-COM-002 | tests/tools.test.ts (place_order revalidation) | Passing |
| TG-COM-003 | tests/guardrails.test.ts + tests/tools.test.ts | Passing |
| TG-SEC-002 | tests/config.test.ts | Passing |
| TG-COM-004 | tests/tools.test.ts + tests/auth.test.ts | Passing |
| TG-COM-005 | tests/tools.test.ts | Passing |
| TG-SIM-001 | tests/tools.test.ts (cancellation) | Passing |
| F-01 | tests/auth.test.ts (existing account same shape) | Passing |
| F-02 | tests/auth.test.ts (dummy hash path) | Passing |
| F-03 | tests/auth.test.ts (concurrent wrong codes) | Passing |
| F-04 | tests/auth.test.ts (concurrent resend) | Passing |
| F-06/F-07 | tests/guardrails.test.ts + tests/auth.test.ts | Passing |
| F-08 | tests/auth.test.ts (token list isolation) | Passing |
| F-10 | tests/auth.test.ts (old cookie/token stop working) | Passing |
| F-11 | tests/tools.test.ts (idempotency) | Passing |
| Enumeration closeout | tests/auth.test.ts (existing email + bad allergen) | Passing |
| Prompt injection | tests/prompt-injection.test.ts | Passing |
| Schema fuzz | tests/fuzz.test.ts | Passing |
| Index coverage | tests/indexes.test.ts | Passing |
| Browser E2E (28 scenarios) | tests/e2e/browser.spec.ts | Passing (CI e2e job, run 51815838186) |
| Concurrency: duplicate placement rejection | tests/concurrency.test.ts | Passing (CI real Postgres) |
| Concurrency: failed placement leaves no partial order | tests/concurrency.test.ts | Passing (CI real Postgres) |