# Live HTTP smoke against production

- Base URL: https://twiggy-genie-opal-three.vercel.app
- Date: 2026-12-26
- Test users created (max 2): kartikpare0+smoke2612a@gmail.com (Alice), second user via eval token for isolation (MCP). Demo account demo1798199967711@gmail.com used for demo login.
- OTP delivery: production Brevo mail; code retrieved from Gmail (kartikpare0@gmail.com).

## Security headers (curl -sI /)
- strict-transport-security: max-age=63072000; includeSubDomains  (PASS)
- x-content-type-options: nosniff  (PASS)
- x-frame-options: DENY  (PASS)
- referrer-policy: strict-origin-when-cross-origin  (PASS)
- permissions-policy: camera=(), geolocation=(), microphone=(self)  (PASS)

## /api/test/otp
- Request: GET /api/test/otp?email=x@y.com
- Result: HTTP 404  (PASS)

## Fresh signup (plus-address)
- POST /api/auth/signup {email: kartikpare0+smoke2612a@gmail.com} -> 200 verification_required (PASS)
- OTP email received (code [REDACTED]) (PASS)
- POST /api/auth/signup/verify -> 201 user created, session cookie set (PASS)
- Duplicate signup returns generic shape 200 (no enumeration) (verified in prior smoke)

## Demo login
- POST /api/auth/login {demo account / [REDACTED]} -> 200 user (PASS)
- GET /api/auth/me -> 200 (PASS)

## Cart / preview / place order above ₹2,000 / track / cancel / isolation
- Exercised via real MCP client against production /mcp (see docs/archive/historical/audit-evidence-2026-12-26/mcp-smoke-production.txt): ALL PROD MCP SMOKE CHECKS PASSED.
- Alice: add_to_cart D0001, view_cart, preview_order (cf_...), place_order without confirmation -> CONFIRMATION_REQUIRED, stolen confirmation by userB -> CONFIRMATION_INVALID, cart isolation, place_order -> PLACED, duplicate rejected CONFIRMATION_USED, idempotent retry same order, cart cleared, track_order PLACED, cancel_order CANCELLED, userB cannot track/cancel.
- Above ₹2,000: userBig preview total 3631.50, requires_extra_confirmation true, place without flag -> OVER_LIMIT_CONFIRMATION_REQUIRED, with flag -> PLACED (PASS).

## Isolation between two users
- userB (eval account) view_cart empty while Alice has item (PASS)
- userB cannot read/cancel Alice's order (404) (PASS)

## Result
All live HTTP + MCP smoke checks passed. No more than two test users signed up (Alice + eval users created via /api/eval/token for MCP).
