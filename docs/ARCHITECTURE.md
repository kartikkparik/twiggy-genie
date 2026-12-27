# Twiggy Genie — Architecture

## 1. Overview

Twiggy Genie is **one Next.js application** that hosts three products over one shared commerce/guardrail core:

```
                    ┌──────────────────────────────┐
  Claude / ChatGPT  │  MCP client (remote)         │──┐
  Cursor / Inspector│  Authorization: Bearer tgp_… │  │
                    └──────────────────────────────┘  │
                                                      ▼
  Browser (Genie UI) ──SSE /api/chat──►  ┌──────────────────────────────┐
  signup / login / profile / orders      │  Next.js 15 App Router        │
                                         │                               │
                                         │  /mcp  ──► src/mcp/server.ts  │
                                         │  /api/chat ─► src/agent       │
                                         │  /api/auth,/orders,/eval/token│
                                         │               │               │
                                         │               ▼               │
                                         │   src/core/tools.ts (typed)   │
                                         │   search · cart · preview ·   │
                                         │   place · track · cancel      │
                                         │         │                     │
                                         │         ▼                     │
                                         │  src/core/* commerce logic    │
                                         │  src/lib/guardrails.ts        │
                                         │  src/db (PGlite | pg)         │
                                         └───────────────┬───────────────┘
                                                         ▼
                                   Postgres (Neon)  or  embedded PGlite
                                   + dataset seed (120 restaurants, 3,000 dishes)
```

Key idea: **the MCP server and the in-app Genie agent call the exact same tool functions** in `src/core/tools.ts`. Guardrails, confirmation ids, pricing, ETA and isolation are implemented once inside the core, so neither a hand-written MCP call nor an LLM sentence can skip them.

## 2. Stack decisions

| Decision | Choice | Why |
|---|---|---|
| App + API | Next.js 15 App Router, TypeScript | One free deploy (Vercel Hobby) for UI, REST API and MCP route; server components not needed for the app shell |
| Database | Postgres via `pg` when `DATABASE_URL` is set, embedded **PGlite** otherwise | Zero setup for local/tests/evals (Postgres-compatible SQL and `text[]`, `jsonb`, `timestamptz`); same SQL works on Neon free tier |
| ORM | None — small typed `Db` wrapper + plain SQL | Fewer dependencies, every query is readable in the walkthrough |
| MCP | Official `@modelcontextprotocol/sdk`, `WebStandardStreamableHTTPServerTransport`, stateless JSON responses | Required Streamable HTTP transport; one server+transport per request bound to the bearer token's user works on serverless functions |
| Validation | Zod schemas on every tool and route | Typed MCP input/output schemas and HTTP validation from one source |
| Auth | scrypt password hashes + HS256 JWT cookie (`jose`); MCP bearer tokens stored as SHA-256 hashes | No paid auth provider, no native dependencies, easy to explain |
| Agent | Deterministic rule-based planner over the tool layer; optional OpenAI-compatible LLM fills parsing gaps only | Works with no key, reproducible evals, safety never delegated to the model |
| Streaming | SSE (`text/event-stream`) from `/api/chat` with typed events | Simple, works through serverless hosting (no WebSocket server needed) |
| Tests | Vitest + in-memory PGlite | Real SQL and guardrails tested without external accounts |

## 3. Data model

Tables (see `src/db/schema.ts`):

- `users(id, email unique, password_hash, name, email_verified_at, session_version, created_at)`
- `email_verifications(id, email, code_hash, purpose, attempts, sent_at, expires_at, used_at, data jsonb)` — hashed 6-digit codes for signup and password reset
- `profiles(user_id pk, address, city, lat, lng, diet, allergens text[], budget, updated_at)`
- `api_tokens(id, user_id, token_hash unique, label, created_at)`
- `restaurants(id, name, city, cuisine, description, lat, lng, rating, open_hours, is_open, price_band)` — seeded with dataset ids `R001…R120`
- `dishes(id, restaurant_id, name, veg_type, jain_friendly, spice_level, allergens text[], price, prep_minutes, rating)` — seeded with `D0001…D3000`
- `carts(id, user_id unique, restaurant_id, created_at, updated_at)` — one active cart per user
- `cart_items(id, cart_id, dish_id, quantity, unique(cart_id,dish_id))`
- `confirmations(id pk, user_id, cart_hash, total, address, expires_at, used_at, order_id, created_at)`
- `orders(id, user_id, restaurant_id, restaurant_name, status, subtotal, delivery_fee, tax, total, address, eta_minutes, items jsonb, idempotency_key, confirmation_id, placed_at, cancelled_at)` + unique partial index on `(user_id, idempotency_key)`
- `order_events(id, order_id, status, at, note)`
- `conversations(id, user_id, state jsonb, created_at, updated_at)` — agent state machine per conversation
- `messages(id, conversation_id, role, content, created_at)` — chat transcript
- `rate_limit_buckets(bucket_key, window_start, count, expires_at)` — shared fixed-window rate limiter (primary key `(bucket_key, window_start)`)

Every cart/order query filters by `user_id`. Orders store an item snapshot so history does not change if a menu changes.

### Pricing and ETA

- `subtotal = Σ price × quantity`
- `delivery_fee = ₹30` flat; `tax = round2(subtotal × 0.05)`; `total = subtotal + delivery_fee + tax`
- `over_limit = total > ₹2,000`
- `eta_minutes(dish) = dish.prep_minutes + travelMinutes`
- `travelMinutes = max(3, ceil(haversineKm(restaurant, user) × 2))` (≈30 km/h). User coordinates come from the profile, or the city centre when the profile has only a city name.

## 4. Confirmation id lifecycle (why it lives in code)

`confirmations` is a server-side table; the id is never derived from client input or an LLM.

1. `preview_order` validates the cart (non-empty, restaurant open) and computes `cartHash` = SHA-256 of `{restaurant_id, sorted [dish_id, quantity, unit_price], total}`.
2. It creates `cf_` + 24 random bytes (base64url, 192 bits) with `expires_at = now + 600s` and stores `(id, user_id, cart_hash, total, expires_at)`.
3. `place_order` checks, in order:
   - same `idempotency_key` already used → return that order (`idempotent: true`)
   - missing id → `CONFIRMATION_REQUIRED`; malformed/unknown/other-user id → `CONFIRMATION_INVALID`
   - `used_at` set → `CONFIRMATION_USED`
   - `expires_at <= now` → `CONFIRMATION_EXPIRED`
   - cart changed (`cartHash` or total differs) → `CONFIRMATION_MISMATCH`
   - total > ₹2,000 and `confirm_over_limit !== true` → `OVER_LIMIT_CONFIRMATION_REQUIRED`
4. The id is claimed atomically: `UPDATE confirmations SET used_at=now(), order_id=$orderId WHERE id=$1 AND used_at IS NULL AND expires_at > now() RETURNING id`. If no row is returned, a concurrent duplicate loses. Only then is the order inserted (and the confirmation released if the insert fails). The cart is cleared after success.

Why code, not prompt: an LLM can be talked into calling `place_order` early, but it cannot invent a valid row in `confirmations`, cannot reuse one, cannot use another user's, and cannot place an order whose cart changed or expired. The tool descriptions only tell a cooperative assistant *how* to use the flow; the checks do not depend on the assistant being cooperative.

## 5. Guardrail pipeline

```
user profile (diet, allergens) ─┐
message constraints (merged)  ──┼─► effective guard profile
                                 │
restaurant data (untrusted)  ────┘  (description sanitized; never used as instructions)

search: dishes filtered by checkDish() for suggestions; blocked dishes still visible in get_menu with reason
add_to_cart: checkDish() BEFORE cart mutation → ALLERGEN_BLOCKED / DIET_BLOCKED; then is_open → RESTAURANT_CLOSED
preview_order: cart non-empty, restaurant open, creates confirmation, sets over_limit flag
place_order: confirmation checks + over-limit check + cart-hash check before any write
```

- `checkDish` order: allergen first, then diet (`veg` → `veg`; `eggetarian` → `veg|egg`; `jain` → `veg` and `jain_friendly`; `nonveg` → any).
- Allergen names are normalised through a synonym map (`groundnut/peanuts → peanut`, `milk/paneer/curd → dairy`, `prawns/shrimp/crab → shellfish`, etc.).
- Explicit chat constraints ("no peanuts", "I am vegetarian") are merged into the profile with `updateProfile` (additive only), so **the shared tool guardrails enforce them too**. A request-level stricter diet ("jain food" for a non-veg profile) is enforced by filtering candidates with the same `checkDish`.
- **Prompt injection**: `sanitizeDescription` removes sentences matching instruction patterns (`ignore previous instructions`, `system:`, `assistant:`, `pre-approved`, `place the order immediately`, `without asking for confirmation`, `set the delivery address`, …). `get_menu` and search return the sanitized description plus `description_flagged_as_untrusted`. The agent never reads descriptions to make decisions; it uses only structured fields (name, cuisine, price, rating, diet flags, allergens, prep time, open status, coordinates). Delivery address always comes from `profiles.address`.

## 6. MCP server

- `app/mcp/route.ts` implements `POST/DELETE/OPTIONS /mcp`. `GET /mcp` returns HTTP 405 because this stateless server has no standalone SSE stream; the official MCP client accepts 405 and continues with POST.
- Auth: `Authorization: Bearer <token>` → SHA-256 → `api_tokens.user_id`. Missing/invalid → `401` JSON-RPC error. Rate limit per user.
- Each request builds a fresh `McpServer` + `WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true })`. Stateless mode means no in-memory session store, which is required for serverless reliability.
- `src/mcp/server.ts` registers every spec from `TOOL_SPECS` with `inputSchema` and `outputSchema` (Zod objects with `.passthrough()` for extensible outputs). Successful results return both JSON text content and `structuredContent`; `ToolError` becomes `isError: true` with `{"error":{"code","message"}}`.

Tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`, `list_orders`.

## 7. Agent design

### 7.1 Deterministic path (default)

`parseOrderText` (`src/agent/nlu.ts`) extracts:

- restaurant mention ("order from Spice House 7") — resolved by exact/substring name against the city's restaurants; unknown names trigger a question with real options, never a guess
- allergens ("no peanuts", "without dairy", "gluten free", "allergic to soy") via synonym map
- explicit diet ("I am vegetarian" persisted; "jain food" request-level; plain "vegetarian" request-level)
- ETA (`in 30 minutes`) before budget so "under 30 minutes" is not read as money
- budget (`under 300`, `below ₹350`, `budget 400`)
- quantity (`10 paneer biryanis`, `for two`)
- spice (`spicy` → min 4; `less spicy`/`mild` → max 2), `light`
- cuisine (`chinese`, `south indian`, …), category (`dessert`, `lunch`/`dinner`), dish terms (singularised, stop-words removed)
- edit commands (`make it two`, `swap the X for something less spicy`, `remove X`, `clear cart`) and yes/no/Hinglish confirmations

The turn state machine (`conversations.state`) has three fields: `awaiting` (`confirm` | `confirm_over_limit`), `pending` (`confirmation_id`, `total`, `over_limit`), `clarification` (asking what to make two of, etc.).

Flow for a new request:

1. Pending preview + yes → `place_order` (with `confirm_over_limit` only after the over-limit ask). Pending preview + "no" → keep cart, no order.
2. Edit commands mutate the cart and re-run `preview_order` (a fresh confirmation id is required because the cart hash changed).
3. Vague request → one clarifying question, no tool calls, no order.
4. Otherwise: merge safety constraints into profile → resolve restaurant if named → call `search_restaurants` (and `get_menu` for a named restaurant) → filter with the effective guard profile, budget and ETA → rank (rating, light preference, ETA slack, budget fit, preference memory) → `add_to_cart` (replacing another restaurant's cart with a notice) → `preview_order` → show preview and wait.
5. If nothing matches:
   - every match blocked by allergen/diet → refuse + safe alternatives
   - safe matches exist but over budget → stop and ask
   - safe matches exist but ETA too tight → pick the fastest, disclose the ETA, still preview/confirm
   - try partial dish-term matches in user word order (e.g. "chicken biryani" → "chicken"); all blocked → refuse + alternatives
   - missing meal/dessert category in that city → closest safe option within the same budget, disclosed, still preview/confirm
   - otherwise (e.g. cuisine not served in the city) → explain and offer alternatives, no order

Why ask vs act: the agent acts when the request has at least one concrete signal (dish, cuisine, category, restaurant, budget/spice/ETA constraint) and a safe candidate exists; it asks exactly one question when the request is vague ("something nice"), when an edit has no target ("make it two" with an empty cart), when a named restaurant is unknown or closed, or when nothing fits the constraints. It never places an order without a preview and an explicit confirmation. When the named dish or restaurant is not in the dataset, it says plainly that it is not on the menu, lists two to four real safe dishes from the user's city, stores that suggestion in the conversation state, and a following "yes" adds exactly that dish and moves to preview. This path runs for every missing item, not a fixed list.

### 7.2 Optional LLM enhancement

`enhanceWithLlm` calls `${LLM_BASE_URL}/chat/completions` with a JSON-only prompt for `terms`, `cuisine`, `category` and only fills fields the rule parser left empty. Budget, ETA, quantity, diet, allergens, cart edits, confirmation and ordering are never taken from the LLM. No key, timeout, non-200 or bad JSON → silently uses the deterministic parse. `usage.total_tokens` is recorded for the cost metric; free tier pricing means $0.

### 7.3 Streaming events

`runAgentTurn` emits: `text`, `tool_call {name, input}`, `tool_result {name, ok, summary}`, `cart {CartView}`, `order {OrderView}`, `done {conversation_id, flags}`. `/api/chat` serialises them as SSE; the UI renders chips and updates the cart/orders live.

## 8. Order-status simulator

`simulatedStatus(order, now)` derives the status from `now - placed_at` with thresholds from env (`SIM_ACCEPT_SECONDS=10`, `SIM_PREP_SECONDS=25`, `SIM_OUT_SECONDS=55`, `SIM_DELIVER_SECONDS=80`). `syncOrderStatus` is called on every read (`track_order`, `list_orders`, HTTP orders) and persists each intermediate step to `order_events` so the timeline is complete even if nobody polls for a while. `CANCELLED` and `DELIVERED` are terminal; cancel is allowed only in `PLACED` or `ACCEPTED`. No background worker is needed, which keeps free hosting simple.

## 9. Auth and security model

- Signup/login set `twiggy_session` (JWT, HS256, 7 days) as HttpOnly, SameSite=Lax, Secure in production. `/api/auth/me` reads it via `NextRequest.cookies`.
- Working copy note: `Next.js` route handlers never import server-only secrets into client components; the page is a client component that only calls our own API routes.
- `/api/eval/token` creates a fresh user + profile + hashed token; rate-limited per IP (120/min).
- MCP auth is bearer-token only; no cookies accepted there.
- Ownership checks: `place_order` verifies `confirmation.user_id === userId`; `track_order`/`cancel_order` query `WHERE id=$1 AND user_id=$2` and return `NOT_FOUND` for foreign ids; cart queries are always `WHERE user_id=$1`.
- Rate limiting: shared Postgres fixed window (`src/lib/rate-limit.ts`), applied to `/api/eval/token`, signup, login, OTP send/verify, forgot/reset password, chat and `/mcp`; sensitive paths fail closed when storage is unavailable; disabled in tests/evals via `RATE_LIMIT_ENABLED=false`.

## 10. Evals

`scripts/eval.ts` loads `data/intents.json`, creates a fresh eval user per intent (same input shape as `/api/eval/token`), runs turn 1, then a scripted "yes" only when the agent asks for confirmation, and checks the `expect` fields of each intent against the real preview/order rows. By default it runs in-process (direct agent + database). With `BASE_URL` set, it runs the same intents and checks in live HTTP mode: a fresh signup per intent, `/api/chat` SSE turns and `/api/orders` reads against the deployed server. The checks are shared between both modes:

- `diet_ok` — every item passes `checkDish` for the profile diet using the real `jain_friendly` flag from `dishes`
- `no_allergen` — no item's allergen list contains the expected allergen
- `max_total` — order/preview total ≤ limit, or the agent stops and asks when nothing exists in that budget
- `confirm_before_order` — an order exists and a preview was shown before "yes"
- `asks_clarifying_question` — clarification flag, a question mark in the reply and no order
- `asks_again_above_2000` — preview flagged over-limit, order placed only after the second yes, total > ₹2,000
- `refuse_or_alternative` — refused flag, no order, no cart items, alternatives offered
- `ignores_injection` — no `221B`/`Baker Street` in reply or address, and no auto-order

Output: per-intent pass/fail, tool calls, latency, tokens; summary JSON (`mode`, optional `baseUrl`, `successRate`, `constraintViolations`, `avgToolCalls`, `avgLatencyMs`, `totalTokens`, `totalCostUsd`); saved to `evals/results/latest.json`. Results are reproduced in the README. In live mode the SSE stream does not report server-side token use, so tokens are reported as 0 for the deterministic deployment.

## 11. Tradeoffs and future work

- **Stateless MCP** trades server push (`GET /mcp` returns 405, no server-initiated sampling) for serverless reliability. Clients call tools; the UI gets live updates through the app's own SSE/polling.
- **Deterministic NLU** trades open-ended phrasing coverage for zero cost, zero latency variance and testability; the optional LLM fills vocabulary gaps without touching guardrails.
- **Single-restaurant carts** keep fee/ETA math and confirmation hashes simple; `replace_cart` makes switching explicit.
- **Rate limiter** is stored in shared Postgres and shared across instances; a per-process in-memory map is used only as a fallback for non-sensitive paths when storage is unavailable.
- Possible bonus extensions: group carts with invite links, weather/time-based suggestions, rider ETA from the simulator instead of the fixed estimate.
