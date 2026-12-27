> Historical record from the 26 December 2026 audit rounds. Commits, counts and deployment ids in this file are from that day. The current state is in `AUDIT_FINAL_REPORT.md`.

# Audit Attack Surface

Externally reachable or security-sensitive components. Updated for branch `final/round2-complete-security-hardening` (base `3dad700`).

## API routes

| Route | Method | Who can access | Input | Auth | DB ops | Rate limit | Notes |
|---|---|---|---|---|---|---|---|
| `/api/auth/signup` | POST | anyone | JSON body (SignupSchema) | none | insert verification row | signup 20/min/IP, otp-send 10/min/IP (fail-closed) | pending signup, no user row |
| `/api/auth/signup/verify` | POST | anyone | email + 6-digit code | none | create user + session | otp-verify 30/min/IP (fail-closed) | sets session cookie |
| `/api/auth/signup/resend` | POST | anyone | email | none | update/insert verification | otp-send 10/min/IP (fail-closed) | |
| `/api/auth/login` | POST | anyone | email + password | none | read user | login 30/min/IP + 10/min/account (fail-closed) | sets session cookie |
| `/api/auth/logout` | POST | anyone | none | cookie | none | none | clears cookie |
| `/api/auth/me` | GET/PATCH/POST | session user | profile patch | session | read/update profile; create token (POST) | none | ownership by session |
| `/api/auth/forgot-password` | POST | anyone | email | none | maybe insert verification | forgot 10/min/IP (fail-closed) | generic response |
| `/api/auth/reset-password` | POST | anyone | email + code + password | none | update user + delete tokens | reset 20/min/IP (fail-closed) | bumps session_version |
| `/api/auth/tokens` | GET/POST | session user | label | session | list/create tokens | none | cap 10/user |
| `/api/auth/tokens/[id]` | DELETE | session user | id param | session | delete own token | none | owner-scoped |
| `/api/chat` | POST | session user | message, conversation_id | session | conversations/messages, tool calls | chat 60/min/user | SSE stream |
| `/api/orders` | GET/POST | session user | filters/body | session | list/create order | none (order placement rate limited via confirmation) | |
| `/api/orders/[id]` | GET/PATCH/DELETE | session user | id | session | read/cancel | none | owner-scoped |
| `/api/eval/token` | POST | anyone (intentional) | diet/allergens/city/budget | none | create eval user + token | eval-token 120/min/IP (fail-closed) | CORS * |
| `/api/test/otp` | GET | E2E only | email query | none (gated) | read dev outbox | none | 404 unless E2E_TEST_MODE and not Vercel |
| `/api/test/expire-otp` | POST | E2E only | email query | none (gated) | update verification expiry | none | 404 unless E2E_TEST_MODE and not Vercel |
| `/mcp` | POST/GET/DELETE/OPTIONS | bearer token | JSON-RPC | bearer token | per tool | mcp 300/min/user | stateless streamable HTTP, CORS * |

## MCP tools (9)

search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order, list_orders. All bound to the authenticated user; same guardrails as web.

## Security-sensitive libraries

- `src/lib/config.ts` — env validation, production fail-closed for secret/DB/mail.
- `src/lib/rate-limit.ts` — Postgres-backed atomic counters with memory fallback (fail-closed option for sensitive endpoints).
- `src/lib/guardrails.ts` — diet/allergen/prompt-injection rules.
- `src/lib/money.ts` — totals.
- `src/auth/*` — JWT, password, session.
- `src/core/*` — users, verifications, cart, orders, confirmations, search, simulator, tools.
- `src/db/*` — schema, migrations, seed.

## External services

- Database: Neon Postgres (prod) / PGlite (dev/test).
- Email: Brevo (preferred) / Resend / console (dev).
- LLM: OpenAI-compatible (optional; deterministic fallback).
- Hosting: Vercel (serverless).

## Test-only surfaces

- `/api/test/otp`, `/api/test/expire-otp` — gated by `config.e2eTestMode` (false on Vercel; true only when `E2E_TEST_MODE=true` off Vercel).
- In-memory dev mail outbox (`getDevMailOutbox`) — dev/console driver only.