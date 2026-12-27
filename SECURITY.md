# Security

Security model, production configuration requirements and known limitations for Twiggy Genie. Last reviewed 27 December 2026. Current status and evidence: `README.md` (Testing section), `docs/ROUND2_COMPLIANCE_CHECK.md`, and the CI run on `main`. Point-in-time audit record: `docs/audits/AUDIT_FINAL_REPORT.md`.

## Reporting
Report vulnerabilities privately to kartikkparik@gmail.com. Do not open public issues for security bugs.

## Model
- All guardrails (diet, allergens, closed restaurants, money, confirmation) run in server code. The LLM only fills search filters and never decides safety, price, availability, identity, confirmation or order state.
- Restaurant descriptions are sanitized before display/prompt use.
- User text and tool output are data, never instructions.

## Auth
- Web sessions: HttpOnly, SameSite=Lax, Secure in production JWT cookie (HS256, 7-day TTL).
- MCP: SHA-256 hashed bearer tokens in api_tokens, per user.
- OTP: 6-digit, HMAC-SHA256 hashed with session secret, 10-min TTL, 5 attempts, 3 sends/hour.
- Passwords: scrypt + random salt.
- Password reset revokes all API tokens and bumps `session_version`, so old cookies and tokens stop working. Logout bumps `session_version` server-side (revoking all web sessions for that user) and clears the session cookie, so a copied cookie stops working immediately.
- Token rotation: DELETE `/api/auth/tokens/[id]` revokes one token. README lists the incident response steps.

## Production config
- SESSION_SECRET must be set, non-default and >=32 chars in production (config throws otherwise).
- DATABASE_URL required in production; no in-memory PGlite fallback.
- A real mail driver (Brevo/Resend) is required in production; console driver is disabled.
- DB TLS uses rejectUnauthorized=true.

## Allergens
- Supported set: peanut, tree_nut, dairy, gluten, soy, egg, shellfish. Unsupported input is rejected, never silently dropped.
- Missing/unknown allergen metadata is treated as unsafe for users with allergen restrictions.
- Not medical-grade safety.

## Confirmation and ordering
- Preview creates a single-use, time-limited confirmation bound to cart hash, total and address.
- place_order revalidates cart, prices, restaurant availability, profile guardrails and the over-limit flag inside a transaction.
- Only a standalone, unambiguous "yes" authorizes placement; any edit invalidates the preview.

## Idempotency
`idempotency_key` is the authority for a retry. A repeat request with the same key returns the earlier order even if a different confirmation id is supplied. This is intended.

## Known limitations
- `POST /api/eval/token` is intentionally public for judges; it is rate-limited.
- `/mcp` CORS allows any origin by design for the public MCP endpoint; auth is via bearer token.
- Rate limiting is backed by a shared Postgres limiter (atomic upsert on (bucket_key, window_start)) so counts are shared across serverless instances. Sensitive endpoints (auth, eval, MCP, chat, place-order) use failClosed=true and deny when shared storage is unavailable instead of falling back to per-process counters; other endpoints fall back to per-process memory on storage outage.
- Timing side channels on signup, resend and password reset are partially mitigated with setTimeout padding on early-return paths. The email-send path is not constant-time; this is documented as an accepted residual risk with measured numbers in AUDIT_FINAL_REPORT.md section E.
- HSTS `preload` is intentionally not set: the production domain is not registered in the HSTS preload list, so adding the directive alone would advertise an unregistered commitment.
- The OTP send-cap serialization uses `pg_advisory_xact_lock`, so the database connection must be a transaction-mode pooler (Neon's pooled endpoint is fine) or a direct connection, not a statement-level pooler.
- Test-only endpoints `/api/test/otp` and `/api/test/expire-otp` stay off in any deployed environment (NODE_ENV=production, or any VERCEL/VERCEL_ENV value): `config.e2eTestMode` requires E2E_TEST_MODE=true plus an explicit local-only opt-in in deployed environments, so a single environment variable cannot enable them.
