# Audit Final Report

## A. Executive summary
Twiggy Genie was hardened across auth, config, commerce transactions, allergen handling, confirmation parsing, address binding, simulator, API token lifecycle, and audit evidence. All in-process tests, typecheck, lint and build pass. Live MCP smoke passed; live HTTP smoke for OTP flow is blocked without a Vercel runtime log token. Concurrency tests pass when DATABASE_URL is provided.

## B. Baseline
- Baseline commit: 3d196a5 (main) after round-10 and allergen-order fixes merged and deployed.
- Live URL: https://twiggy-genie-opal-three.vercel.app
- Branch for this closeout: chore/audit-evidence-closeout.

## C. Findings
See AUDIT_FINDINGS.md. Fixed: 9 (TG-SEC-001, TG-COM-001..005, TG-SIM-001, F-01..F-04, F-06, F-07, F-08, F-10, F-12). Accepted risk: TG-DB-001 (postcss/zod). Documented limitations: TG-MCP-001, TG-RATE-001, F-05, F-09, F-11.

## D. Changes made
- Production fail-open fixes: src/lib/config.ts, src/db/index.ts, src/lib/email.ts.
- Transactional order placement, revalidation, address binding: src/core/orders.ts, src/core/confirmations.ts, src/db/schema.ts.
- Simulator and cancel atomicity: src/core/simulator.ts, src/core/orders.ts.
- Allergen fail-safe and token lifecycle: src/lib/guardrails.ts, src/core/users.ts, app/api/auth/tokens/*.
- Strict affirmative parser: src/agent/nlu.ts.
- Verification hardening: src/core/verifications.ts.
- CI: .github/workflows/ci.yml (lint + audit report-only).
- Lint: eslint.config.mjs, package.json lint script.
- Tests: tests/prompt-injection.test.ts, tests/fuzz.test.ts, tests/indexes.test.ts, tests/e2e/browser.spec.ts, tests/auth.test.ts additions.
- Docs: README, SECURITY, TESTING, DEPLOYMENT, EVALUATION, audit docs.

## E. Test results
- `npm run typecheck`: exit 0 (AUDIT_EVIDENCE/typecheck.txt).
- `npm test`: 114 passed, 3 skipped (AUDIT_EVIDENCE/test.txt).
- `npm run lint`: exit 0 (0 errors, warnings only).
- `npm run build`: exit 0 (AUDIT_EVIDENCE/build.txt).
- `npm audit --omit=dev`: 3 vulnerabilities (postcss, zod) (AUDIT_EVIDENCE/audit-omit-dev.txt).
- `npm audit`: same (AUDIT_EVIDENCE/audit-full.txt).
- `npm run eval`: 40/40 intents, 0 violations (AUDIT_EVIDENCE/eval.txt).
- `npm run mcp:smoke` (live): ALL CHECKS PASSED (AUDIT_EVIDENCE/mcp-smoke.txt).
- `npm run http:smoke` (local): ALL CHECKS PASSED (AUDIT_EVIDENCE/http-smoke-local.txt).
- Browser E2E: runs in the CI `e2e` job (`.github/workflows/ci.yml`) with Chromium and Postgres 16; spec updated to the real single-page auth UI.
- Live probe: GET / 200, eval token 201, /api/auth/me 401 without cookie, MCP no auth 401, security headers present (AUDIT_EVIDENCE/live-probe.txt).

## F. Ten verification passes
See AUDIT_ROUNDS.md. Rounds 1-11 all PASSED or PASSED WITH DOCUMENTED LIMITATIONS. No FAILED rounds.

## G. Remaining risks
- In-memory rate limiter is per instance, not shared.
- Timing side channels on signup and reset are partially mitigated.
- postcss and zod transitive vulnerabilities require major upgrades (accepted).
- Browser E2E runs in the CI `e2e` job (`.github/workflows/ci.yml`) once green; it was fixed to target the real single-page auth UI.
- Live HTTP OTP smoke blocked without VERCEL_TOKEN or mailbox access.

## H. Deployment readiness
READY WITH DOCUMENTED LIMITATIONS. Live URL responds 200 and MCP smoke passes.

## I. Portfolio claims
Can claim: server-side guardrails, transactional orders, confirmation binding, production config validation, 114 tests, lint, eval 40/40, live MCP smoke. Cannot claim: multi-instance rate limiting, medical-grade allergen safety, load testing, screen reader, live HTTP OTP smoke.

## J. Final recommendation
Merge the closeout PR after review. Keep production secrets in Vercel env. Run concurrency tests in CI with Postgres (already configured). Document blocked items in TESTING.md.