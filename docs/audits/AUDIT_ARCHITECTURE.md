> Historical record from the 26 December 2026 audit rounds. Commits, counts and deployment ids in this file are from that day. The current state is in `AUDIT_FINAL_REPORT.md`.

# Audit Architecture

## Trust boundaries
1. **Browser / web client** (untrusted): sends cookies; never trusted for identity, price, safety, confirmation or order state.
2. **MCP external client** (untrusted): bearer token; same policy as web.
3. **Server** (trusted): all guardrails, pricing, confirmation, order state live here.
4. **Database** (trusted store): Postgres/PGlite; constraints enforce integrity.
5. **LLM** (untrusted helper): only fills search-filter gaps; never authority for identity, price, availability, safety, confirmation or order state.
6. **Dataset** (untrusted data): restaurant descriptions sanitized; dish names shown as-is, never executed.
7. **Email provider** (trusted delivery): Brevo/Resend/console.

## Request flows
- Auth: signup → pending verification row + email code → verify code → user row + session cookie. Login → JWT cookie. Logout → clear cookie. Forgot/reset password → code → set new password.
- Chat: POST /api/chat (session) → runAgentTurn → tool calls → SSE events.
- Commerce: search_restaurants / get_menu → add_to_cart (guardrails) → view_cart → preview_order (confirmation id) → place_order (explicit confirm) → track/cancel/list orders.
- MCP: POST /mcp (bearer token) → createMcpServer bound to user → same tool specs.

## Auth boundaries
- Web: HttpOnly, SameSite=Lax, Secure in prod JWT cookie (`twiggy_session`), HS256, 7-day TTL.
- MCP: SHA-256 hashed bearer tokens in `api_tokens`, per-user.
- OTP: 6-digit, HMAC-SHA256 hashed with session secret, 10-min TTL, 5 attempts, 3 sends/hour.
- Password: scrypt + random salt.

## Data ownership
- Every table keyed by `user_id`; queries always filter by user_id. Orders/cart/confirmations/profiles/conversations/messages owned by user.
- Restaurants/dishes shared read-only dataset.

## State transitions
- Order: PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED (simulator time-based). CANCELLED terminal from PLACED/ACCEPTED.
- Confirmation: unused → used (single-use, expires 10 min).
- Cart: one restaurant per cart; items unique per (cart, dish).

## API inventory (summary)
Routes: /api/auth/{login,logout,me,signup,signup/verify,signup/resend,forgot-password,reset-password}, /api/chat, /api/eval/token, /api/orders, /api/orders/[id], /mcp.
All auth routes rate-limited per IP. Chat per user. MCP per user (300/60s). eval/token 120/min.

## MCP tools (9)
search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order, list_orders. All require bearer token. Same guardrails as web.

## DB schema (key tables)
users, email_verifications, profiles, api_tokens, restaurants, dishes, carts, cart_items, confirmations, orders, order_events, conversations, messages. See src/db/schema.ts.

## Config (env)
DATABASE_URL, PGLITE_PATH, AUTO_SEED, SESSION_SECRET, SESSION_TTL_SECONDS, CONFIRMATION_TTL_SECONDS, DELIVERY_FEE_INR, GST_RATE, OVER_LIMIT_INR, SIM_*_SECONDS, RATE_LIMIT_ENABLED, BREVO_API_KEY/RESEND_API_KEY, MAIL_FROM, LLM_*. See .env.example.

## Known leads (to reproduce/fix)
1. Confirmation parser over-affirmative (nlu.ts isAffirmative).
2. Non-atomic order placement (orders.ts).
3. Diet/allergen revalidation timing.
4. Allergen fail-safe.
5. Production config fail-open.
6. API token lifecycle (cap/revoke).
7. Delivery address binding.
8. Simulator/cancellation transitions.
