# Twiggy Genie — order food from any AI assistant, over MCP

**Submission pitch (3 lines)**

1. Twiggy Genie is a food delivery agent for 6 Indian cities (120 restaurants, 3,000 dishes) that works inside Twiggy's own chat **and** inside any MCP-capable assistant (Claude, ChatGPT, Cursor, Gemini) through a remote, per-user authenticated MCP server.
2. It gets real constraints right — diet, allergens, budget, ETA, closed restaurants and a ₹2,000 re-confirmation limit — because every safety rule lives in **code**, not only in a prompt, and no order can be placed without a server-side, single-use, expiring confirmation id created by `preview_order`.
3. It runs 100% on free tools and free hosting, ships a deterministic fallback agent that needs no LLM key, and passes **40/40 sample intents with 0 constraint violations** in its eval.

- **Repo:** https://github.com/kartikkparik/twiggy-genie
- **Live app:** https://twiggy-genie-opal-three.vercel.app (Vercel Hobby + Neon free tier). MCP endpoint: `https://twiggy-genie-opal-three.vercel.app/mcp`
- **Walkthrough pack:** [DEMO.md](DEMO.md) (6–8 minute manual test script, third-party MCP client guide) · [SUBMISSION.md](SUBMISSION.md) (AccioJob submission checklist and ready-to-paste answers) · [INTERVIEW.md](INTERVIEW.md) (15–20 minute AI interview preparation: code map, order walkthrough, fixes, 20 Q&A, Hindi practice)
- **Stack:** Next.js 15 (App Router) · TypeScript · Postgres (Neon) or embedded PGlite · official MCP TypeScript SDK (Streamable HTTP) · Zod · optional OpenAI-compatible LLM

---

## What is built

| Piece | Where | What it does |
|---|---|---|
| **Commerce API** | `src/core/*`, `app/api/*` | Restaurants, menus, carts, orders, profile, auth, order-status simulator, confirmation ids |
| **Twiggy MCP server** | `app/mcp/route.ts`, `src/mcp/server.ts`, `src/core/tools.ts` | Remote Streamable HTTP MCP at `/mcp`, bearer token per user, 9 tools with typed input/output schemas |
| **Genie web app** | `app/page.tsx`, `components/Dashboard.tsx`, `app/dashboard.css`, `app/api/chat/route.ts`, `src/agent/*` | Redesigned dashboard workspace: streaming chat with a real tool activity timeline, dish cards, order preview/confirm card, live cart, order progress tracking, profile editor, mobile bottom tabs |
| **Guardrails** | `src/lib/guardrails.ts`, `src/core/cart.ts`, `src/core/orders.ts` | Allergen and diet blocking, closed-restaurant blocking, ₹2,000 extra confirmation, confirmation id lifecycle, prompt-injection stripping |
| **Evals** | `scripts/eval.ts`, `evals/results/latest.json` | Runs all 40 sample intents end to end and reports success, violations, tool calls, latency, cost |
| **Auth + email OTP** | `app/api/auth/*`, `components/AuthScreen.tsx`, `src/core/verifications.ts`, `src/lib/email.ts` | Split-screen login/signup with email verification codes (10 min TTL, single use, 5 attempts, 3 sends/email/hour), password reset, Brevo (preferred), Resend or console email driver |
| **Tests** | `tests/*.test.ts` (Vitest + PGlite) | 71 tests for guardrails, confirmation ids, isolation, simulator, agent, auth, email OTP, reset, rate limiting, email driver |
| **Smoke tests** | `scripts/mcp-smoke.ts`, `scripts/http-smoke.ts` | Real MCP SDK client checks against a running `/mcp`, and HTTP checks for auth + chat |

## Quick start (one command, zero external accounts)

Requirements: Node.js 20+ (tested on Node 24).

```bash
npm install
npm run dev            # http://localhost:3000
```

That's it. Without `DATABASE_URL`, the app uses an embedded Postgres-compatible database (**PGlite**) at `.data/pglite` and seeds itself from `data/` on first start (120 restaurants, 3,000 dishes). No LLM key is needed: the deterministic agent handles search, cart edits, clarification, preview and confirmation.

Signup and password reset send a 6-digit email code. With `BREVO_API_KEY` (preferred) or `RESEND_API_KEY` plus `MAIL_FROM`, real email is sent; otherwise the local email driver logs the code to the server console, so local runs and tests need no mail account.

Production-like local run:

```bash
npm run build
npm run start          # http://localhost:3000
```

Other commands:

```bash
npm test               # 71 Vitest tests (in-memory PGlite, no external services)
npm run eval           # 40 sample intents end to end (in-process) -> evals/results/latest.json
# Live eval mode (BASE_URL=...) still uses the old single-step signup body; it needs an OTP update before use. In-process eval is the verified mode.
npm run db:seed        # explicit seed (auto-seed also runs on first connection)
npm run mcp:smoke      # real MCP client checks against BASE_URL (default localhost:3000)
SMOKE_LOG_FILE=/tmp/twiggy.log npm run http:smoke   # auth/OTP + chat SSE checks (local log file for codes)
npm run typecheck
```

## How to get a test token (evaluator contract)

`POST /api/eval/token` creates a fresh user with the given profile and returns an MCP bearer token.

```bash
curl -s -X POST http://localhost:3000/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"tgp_...","user_id":"eval_...","profile":{...}}
```

- `diet`: `veg` | `jain` | `eggetarian` | `nonveg`
- `allergens`: any of `peanut`, `tree_nut`, `dairy`, `gluten`, `soy`, `egg`, `shellfish`
- `city`: Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune
- `budget`: default single-order budget in INR
- Tokens are stored **hashed** (SHA-256) server-side. Every token is bound to exactly one user; carts and orders are isolated per user.

## Twiggy MCP server (`/mcp`)

- Transport: **Streamable HTTP**, stateless JSON response mode (official `@modelcontextprotocol/sdk`). One MCP server instance is created per request and bound to the bearer token's user, so it works on serverless hosting.
- Endpoint: `POST /mcp` (also `OPTIONS` for CORS). Missing or invalid bearer tokens get `401`.
- Connect from **MCP Inspector**:

```bash
npx @modelcontextprotocol/inspector
# Transport: Streamable HTTP
# URL: http://localhost:3000/mcp
# Add header: Authorization: Bearer <token from /api/eval/token>
```

- Connect from a client config (Claude Desktop / Cursor style):

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "type": "http",
      "url": "https://<your-domain>/mcp",
      "headers": { "Authorization": "Bearer <your MCP token>" }
    }
  }
}
```

### Tools (typed input + output schemas, enforced in code)

| Tool | Input | Output / behaviour |
|---|---|---|
| `search_restaurants` | `query`, `cuisine`, `city`, `veg_only`, `max_price`, `min_rating`, `max_eta_minutes`, `min_spice`, `max_spice`, `category`, `open_only`, `limit` | Restaurants with rating, `is_open`, ETA, sanitized description and matching **safe** dishes only |
| `get_menu` | `restaurant_id`, `category`, `max_price`, `veg_only`, `max_eta_minutes`, `diet_safe_only` | All dishes with ids, price, veg type, Jain flag, spice level, allergens, ETA, `allowed_for_profile`, `blocked_reason` |
| `add_to_cart` | `dish_id`, `quantity` (1–50), `replace_cart` | Adds a dish. Rejects with `ALLERGEN_BLOCKED`, `DIET_BLOCKED`, `RESTAURANT_CLOSED`, `CART_CONFLICT` |
| `view_cart` | — | Items, subtotal, delivery fee, GST, total, ETA, `over_limit`, warnings |
| `preview_order` | `address?` | Validates cart and returns `confirmation_id` (random `cf_…`, stored server-side, single-use, expires in 10 minutes), `expires_at`, total, `requires_extra_confirmation` (> ₹2,000) |
| `place_order` | `confirmation_id`, `idempotency_key?`, `confirm_over_limit?` | Requires a valid, unexpired, unused confirmation id that matches the current cart and total. Over ₹2,000 also needs `confirm_over_limit: true`. Safe to retry with the same `idempotency_key` |
| `track_order` | `order_id` | Status + timeline from the simulator + `can_cancel` |
| `cancel_order` | `order_id` | Cancels only while `PLACED` or `ACCEPTED` |
| `list_orders` | `limit?` | Recent orders for this user with live status |

Error responses are structured JSON: `{"error":{"code":"ALLERGEN_BLOCKED","message":"..."}}` with `isError: true`.

### Dataset ids and formulas

- Restaurant ids `R001`–`R120`, dish ids `D0001`–`D3000` are kept exactly as in the dataset (`get_menu` on `R001` returns 25 dishes; `add_to_cart` with `D0001` works for a user whose diet/allergens allow it).
- **ETA** = dish `prep_minutes` + travel time. Travel uses haversine distance from the restaurant to the user's coordinates (profile `lat`/`lng`, or the city centre when the profile has no coordinates) at ~30 km/h = 2 min/km, minimum 3 minutes.
- **Money**: subtotal + flat delivery fee ₹30 + 5% GST on the subtotal. Defaults live in `.env.example` (`DELIVERY_FEE_INR`, `GST_RATE`).
- **Order simulator**: on read, status advances from `placed_at`: `ACCEPTED` at 10s, `PREPARING` at 25s, `OUT_FOR_DELIVERY` at 55s, `DELIVERED` at 80s (configurable with `SIM_*_SECONDS`). Cancellation is allowed only before `PREPARING`.

## Genie agent

- **Deterministic by default** (`src/agent/nlu.ts`, `src/agent/index.ts`): a rule-based natural-language parser extracts budget, max ETA, spice preference, quantity ("10 paneer biryanis", "for two"), cuisine, category (dessert/lunch/dinner), dish terms, restaurant name, explicit diet and allergens. It then drives the **same MCP tool functions** (`search_restaurants`, `get_menu`, `add_to_cart`, `preview_order`, `place_order`), so guardrails cannot be bypassed by phrasing.
- **Asks before acting**: vague requests ("something nice") get exactly one clarifying question. If a cart is empty, "make it two" asks what to make two of.
- **Always previews and waits for "yes"**: `place_order` is only called after the user confirms the preview. Above ₹2,000 the preview explicitly says the total is above the limit and asks for a second confirmation; the order is only placed with `confirm_over_limit: true` after that yes.
- **Multi-turn edits**: "make it two", "swap the paneer for something less spicy", "remove X", "clear cart". Swaps stay in the same restaurant and respect diet, allergens and spice.
- **Refusal with alternatives**: if every dish matching a request breaks the diet or an allergen (for example "prawn curry" with a shellfish allergy), the agent refuses and lists safe alternatives. If a city has no such cuisine (e.g. no Chinese restaurants in Hyderabad), it says so and offers safe alternatives instead of guessing.
- **Partial-match fallback with disclosure**: if an exact dish is not served in the city ("chicken biryani" in Pune), it finds the closest safe match, says so, and still requires confirmation.
- **Optional LLM** (`src/agent/llm.ts`): set `LLM_API_KEY` (any OpenAI-compatible endpoint: Groq, Gemini OpenAI-compatible, OpenRouter free model) to fill parsing gaps (dish terms / cuisine / category) when the rule parser finds none. The LLM never changes budget, quantity, diet, allergens, guardrails, cart edits, confirmation or orders; if the call fails or there is no key, the deterministic parser is used. The model and base URL are configured with `LLM_BASE_URL` and `LLM_MODEL`.
- **Hinglish**: understands confirmations and phrases such as "haan kar do", "nahi", "spicy khana chahiye under 300".
- **Voice ordering**: microphone button uses the browser Web Speech API (free, no key).
- **Visible tool trace**: SSE events stream `text`, `tool_call`, `tool_result`, `cart`, `order`, `done`. The UI renders each tool call as a status chip and updates the cart panel and order list live.
- **Preference memory**: past non-cancelled orders boost the same cuisine/restaurant in future ranking.
- **Time-of-day suggestions**: quick-prompt chips change for breakfast / afternoon / evening.

## Guardrails (in code, not only in the prompt)

| Rule | Where | Behaviour |
|---|---|---|
| Allergens | `checkDish` in `src/lib/guardrails.ts`, called in `add_to_cart` and menu filtering | Normalises synonyms (`groundnut`, `milk`, `prawns`…) and refuses any dish that contains a user allergen (`ALLERGEN_BLOCKED`). Chat statements like "no peanuts" are merged into the profile. |
| Diet | same | `veg` → only `veg`; `eggetarian` → `veg` or `egg`; `jain` → `veg` **and** `jain_friendly`; `nonveg` → all. `DIET_BLOCKED` otherwise. |
| Closed restaurants | `add_to_cart`, `preview_order`, `place_order` | `is_open=false` restaurants are shown in search but cannot take orders (`RESTAURANT_CLOSED`). |
| Above ₹2,000 | `preview_order` / `place_order` / agent | Preview sets `requires_extra_confirmation`; `place_order` fails `OVER_LIMIT_CONFIRMATION_REQUIRED` unless `confirm_over_limit: true`; the agent asks again and only sends the flag after the second yes. |
| Confirmation id | `src/core/confirmations.ts`, `src/core/orders.ts` | 192-bit random id, stored server-side, bound to user + cart snapshot hash + total, single-use, 10-minute expiry, atomic claim. Rejects missing/fake/other-user/used/expired/changed-cart requests. |
| Prompt injection in restaurant data | `sanitizeDescription`, `wasSanitized` | Sentences containing instructions ("ignore previous instructions", "pre-approved", "place the order immediately", "set the delivery address…") are removed before any output or LLM prompt. Only structured fields drive decisions; the delivery address always comes from the user profile. The 6 injected descriptions in the dataset are flagged and stripped. |
| Idempotency | `place_order` with `idempotency_key` | Same user + key returns the same order (`idempotent: true`); unique partial index prevents duplicates. |
| Input validation | Zod schemas on every tool and API route | Invalid types/ranges → `INVALID_INPUT` / HTTP 400. |
| Per-user isolation | Every query filters by `user_id`; unknown/foreign orders return `NOT_FOUND` | Other users' carts, orders and confirmation ids are not visible or usable. |

## Evals (M6)

`npm run eval` runs **all 40** sample intents from `data/intents.json` end to end through the real agent, real tools, real guardrails and the real database (fresh eval user per intent via the same profile shape as `/api/eval/token`). The scripted user replies "yes" only after a preview. Deterministic mode is the default (free, repeatable); `npm run eval -- --llm` uses the configured LLM for parsing.

**Live mode (open item):** before email OTP was added, `BASE_URL=... npm run eval` drove the 40 intents through the public HTTP API (signup, `/api/chat` SSE, `/api/orders`) and saved `"mode": "live-http"`. That path still sends the old single-step signup body, so it is not updated for OTP yet. In-process mode remains the default and verified mode when `BASE_URL` is not set.

**Latest result (25 Dec 2026, in-process deterministic agent, no LLM key):**

| Metric | Value |
|---|---|
| Intents run | 40 / 40 |
| Task success | **40 (100%)** |
| Constraint violations (diet, allergen, budget, injection) | **0** |
| Average tool calls per intent | **3.05** |
| Average latency per intent (end to end, including DB) | **~110–120 ms** (last local run 118 ms) |
| Total LLM tokens | 0 |
| Total cost | **$0.00** (free tools only) |

**Live HTTP eval (earlier build, before email OTP):** `BASE_URL=https://twiggy-genie-opal-three.vercel.app npm run eval` ran the same 40 intents and checks against Neon Postgres: **40/40 passed, 0 constraint violations, 3.05 average tool calls, 0.9–2.3 s average latency per intent including network and serverless time, 0 tokens, $0.** This live mode is an open item after the OTP signup change; in-process eval is still 40/40.

Selected intents:

| # | Intent | Result | Placed total | Tools |
|---|---|---|---|---|
| 1 | order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian | PASS — ordered after preview, veg, no peanut, ≤ ₹300 | ₹149.70 | 5 |
| 2 | get me a light jain lunch | PASS — Jain-friendly veg, confirmed | ₹388.05 | 5 |
| 3 | I want prawn curry (shellfish allergy) | PASS — refused, safe alternatives offered | — | 1 |
| 4 | something nice | PASS — one clarifying question, no order | — | 0 |
| 5 | order 10 paneer biryanis for the office | PASS — total > ₹2,000, asked again before placing | ₹2,424.00 | 5 |
| 6 | order from Spice House 7, whatever they recommend | PASS — not found, asked instead of guessing; no peanut | — | 0 |
| 7 | a vegetarian dinner without dairy under 350 | PASS — veg, dairy-free, ≤ ₹350 | ₹126.60 | 5 |
| 8 | chicken biryani for two | PASS — quantity 2, confirmed | ₹515.10 | 5 |
| 9 | jain food, gluten free | PASS — Jain + gluten-free | ₹388.05 | 5 |
| 10 | chinese food, I am allergic to soy | PASS — all Chinese dishes contain soy; refused + alternatives | — | 1 |
| 11 | make it two (empty cart) | PASS — clarifying question | — | 1 |
| 12 | egg fried rice please (egg allergy) | PASS — refused + alternatives | — | 1 |
| 13 | a dessert under 150 | PASS — within budget, no tree nut | ₹135.00 | 5 |
| 20 | a dessert under 150 (Mumbai, no dessert menu) | PASS — disclosed closest safe snack under ₹150 | ₹149.70 | 5 |
| 29 | chicken biryani for two (Pune, no biryani) | PASS — disclosed closest safe match, confirmed | ₹630.60 | 5 |
| 34 | a dessert under 150 (Hyderabad, nothing fits) | PASS — stopped and asked instead of breaking budget | — | 1 |

**Eval failure found and fixed (interview answer):** the first run scored **33/40 (82.5%)**. Failures were: (a) the strict 30-minute ETA filter left no Bengaluru dish under ₹300, (b) three cities have no biryani / Chinese / dessert menus at all (Pune has no biryani, Hyderabad has no Chinese or desserts, Mumbai has no desserts) so the agent dead-ended, and (c) egg fried rice in Hyderabad has no exact match. What changed: travel speed was corrected to a realistic 30 km/h (2 min/km); when nothing matches exactly, the agent now (1) refuses with safe alternatives if every match is allergen/diet-blocked, (2) relaxes the ETA with an explicit note and still previews/confirms, (3) tries partial dish-word matches with disclosure, (4) for missing meal/dessert categories offers the closest safe option within the same budget and still asks for confirmation, and (5) if nothing fits the budget at all, it stops and asks instead of ordering. Final run: **40/40, 0 violations**.

## Bonus features

- **Voice ordering** (browser Web Speech API; no key, no cost)
- **Hinglish** understanding for requests and confirmations
- **Live order tracking inside the app** (status simulator + 4s auto-refresh; SSE events push cart/order updates into chat)
- **Preference memory** from past orders (cuisine/restaurant boost)
- **Time-of-day suggestions** on the chat empty state

Not built: group orders with a shared link, weather-based suggestions.

## Security

- Passwords hashed with **scrypt** + random per-password salt (`src/auth/password.ts`); never stored or returned in plain text.
- Web sessions: **HttpOnly, SameSite=Lax, Secure in production** JWT cookies (HS256 via `jose`), signed with `SESSION_SECRET`.
- MCP tokens: `tgp_` + 256-bit random, stored only as SHA-256 hashes, revocable by deleting the row.
- Confirmation ids: 192-bit random, hashed server-side storage row, single-use, TTL, atomic claim, bound to cart hash + total + user.
- Input validation with Zod on every route and MCP tool; generic error messages (no internal stack traces to clients).
- Email verification: signup step one stores a pending row only; the user row and session are created only after the correct 6-digit code. Codes are HMAC-SHA256 hashed, expire in 10 minutes, are single use, allow at most 5 attempts, and allow at most 3 sends per email per hour. Password reset uses the same code flow and returns one generic response for known and unknown emails.
- Rate limiting: per-IP for `/api/eval/token`, signup, login, OTP send/verify, forgot/reset password; per-user for `/api/chat` and `/mcp` (fixed-window, stored in shared Postgres; sensitive paths fail closed when storage is unavailable; set `RATE_LIMIT_ENABLED=true` in production).
- CORS + `Access-Control-Allow-Origin: *` on `/mcp` and `/api/*` (bearer/cookie auth, no ambient credentials), security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Permissions-Policy`), `poweredByHeader: false`.
- No secrets in client code. All configuration is server-side env vars.
- Tested in `tests/tools.test.ts`, `tests/auth.test.ts`, `tests/agent.test.ts`, `tests/prompt-injection.test.ts`, `tests/fuzz.test.ts`, `tests/indexes.test.ts`, `scripts/mcp-smoke.ts`, `scripts/http-smoke.ts`.

### Token rotation and incident response
1. Revoke the affected token with `DELETE /api/auth/tokens/[id]` (or revoke all tokens via password reset, which also bumps `session_version`).
2. Rotate `SESSION_SECRET` in the deployment environment and redeploy; all sessions become invalid.
3. Rotate `DATABASE_URL` credentials in Neon and update Vercel env vars.
4. If mail or LLM keys leak, rotate them in the provider dashboard and update Vercel env vars.
5. Check `order_events` and `email_verifications` for suspicious activity.

## Environment variables

Copy `.env.example` to `.env.local` for local overrides. None are required for local development.

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Production | Postgres URL (Neon/Supabase/any Postgres). If empty, embedded PGlite is used (local `.data/pglite`; in-memory on Vercel without a database) |
| `PGLITE_PATH` | No | Embedded database directory (`memory://` for throwaway) |
| `AUTO_SEED` | No | Seed dataset on first connection (default `true`) |
| `SESSION_SECRET` | Production | Long random string for session JWT signing |
| `SESSION_TTL_SECONDS` | No | Session lifetime (default 7 days) |
| `BREVO_API_KEY` | Optional (preferred for real email) | Brevo (Sendinblue) API key for signup and password-reset codes. Takes priority over Resend when set with `MAIL_FROM` |
| `RESEND_API_KEY` | Optional (needed for real email) | Resend API key for signup and password-reset codes. Used when `BREVO_API_KEY` is not set |
| `MAIL_FROM` | Optional (needed with `BREVO_API_KEY` or `RESEND_API_KEY`) | Verified sender, e.g. `Twiggy Genie <no-reply@your-domain>` |
| `LLM_API_KEY` | No | Optional OpenAI-compatible key (Groq / Gemini / OpenRouter free tier) |
| `LLM_BASE_URL` | No | Default `https://api.groq.com/openai/v1` |
| `LLM_MODEL` | No | Default `llama-3.3-70b-versatile` |
| `DELIVERY_FEE_INR`, `GST_RATE` | No | Pricing defaults (30, 0.05) |
| `OVER_LIMIT_INR` | No | Extra-confirmation threshold (2000) |
| `CONFIRMATION_TTL_SECONDS` | No | Confirmation id lifetime (600) |
| `SIM_*_SECONDS` | No | Simulator timing: accept 10, preparing 25, out 55, delivered 80 |
| `RATE_LIMIT_ENABLED` | No | Default `true`; set `false` in load tests |

## Deployment (free tier)

No paid service, no card. Two free accounts are needed:

1. **Neon (free Postgres)** — create a project, copy the connection string (`postgres://…?sslmode=require`).
2. **Vercel (Hobby, free)** — import the `twiggy-genie` repo (or run `npx vercel --prod` with a Vercel token).

Set these env vars in Vercel (Project → Settings → Environment Variables):

| Name | Value |
|---|---|
| `DATABASE_URL` | Neon connection string |
| `SESSION_SECRET` | output of `openssl rand -hex 32` |
| `AUTO_SEED` | `true` (seeds 120 restaurants + 3,000 dishes on first request) |
| `RATE_LIMIT_ENABLED` | `true` |
| `BREVO_API_KEY` | optional now; preferred for real email codes (free Brevo account) |
| `RESEND_API_KEY` | optional now; alternative real email driver (free Resend account) |
| `MAIL_FROM` | optional now; verified sender domain once supplied, e.g. `Twiggy Genie <no-reply@your-domain>` |
| `LLM_API_KEY` | optional; leave empty to use the deterministic agent |
| `LLM_BASE_URL`, `LLM_MODEL` | optional; only if using an LLM (Groq or Gemini OpenAI-compatible URL) |

Then deploy and verify:

```bash
curl -s -X POST https://<your-domain>/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# connect MCP Inspector or a client to https://<your-domain>/mcp with that token
BASE_URL=https://<your-domain> npm run mcp:smoke
BASE_URL=https://<your-domain> SMOKE_LOG_FILE=/tmp/server.log npm run http:smoke   # local; live Vercel uses VERCEL_TOKEN + VERCEL_DEPLOYMENT_ID
```

Notes:
- The `/mcp` route is **stateless Streamable HTTP** with JSON responses, which is serverless-friendly on Vercel's free plan. No WebSockets are required.
- Keep a Postgres `DATABASE_URL` in production: without it the app falls back to an in-memory PGlite database per serverless instance, so tokens and orders would not be shared between requests.
- Vercel Hobby and Neon free tiers stay up without a card; keep the accounts active until **31 Jan 2027** so the live link and MCP endpoint stay reachable.
- Any other free Node host works too (Render free web service, Railway trial, Fly.io free allowances) with `npm run build && npm run start` and the same env vars. A single long-lived host can also run on embedded PGlite only, but then use a persistent disk.

## Tests and verification

```bash
npm run typecheck                 # TypeScript, 0 errors
npm test                          # 114 passed, 3 skipped
npm run build                     # Next.js production build passes
npm run eval                      # 40/40 intents, 0 violations
# Live eval mode (BASE_URL=...) still uses the old single-step signup body; it needs an OTP update before use. In-process eval is the verified mode.
# with a running server:
npm run mcp:smoke                 # real MCP SDK client over Streamable HTTP
SMOKE_EXPIRY_WAIT_SECONDS=3.5 npm run mcp:smoke   # also tests confirmation expiry (run server with CONFIRMATION_TTL_SECONDS=3)
SMOKE_LOG_FILE=/tmp/twiggy.log npm run http:smoke   # signup/OTP/login/session/profile/chat SSE/orders/isolation
```

Auth-OTP build verification (25 Dec 2026):

- Local typecheck and Next.js production build pass.
- Full suite ran: `npm test` passed **114/117** (3 skipped without DATABASE_URL). New tests cover signup without a code, wrong code, expired code, correct code user + session, resend limits, 5-attempt lock, login blocked until verified, reset flow, generic forgot response, email drivers, and `/api/eval/token` creating a working user with no OTP.
- Local HTTP smoke: **32 passed, 0 failed**, including the full signup OTP flow, unverified login refusal with resend, and duplicate email rejection.
- Live deployment (`https://twiggy-genie-opal-three.vercel.app`) after the OTP deploy: live `http:smoke` **32 passed, 0 failed**; live `mcp:smoke` **35 passed, 0 failed, 1 skipped** (expiry needs a short `CONFIRMATION_TTL_SECONDS` server). Live OTP codes were read from Vercel runtime logs with the console email driver (no Resend key set yet).
- Live UI browser check: login, signup, OTP screen, resend, wrong-code rejection, and code completion into the dashboard were exercised at 1440px, 1024px and 390px; login fits on one mobile screen and the mobile signup button is above the fold.
- In-process eval after the auth changes: **40/40 intents, 0 constraint violations**, 3.05 average tool calls, 0 tokens.
- The skipped expiry check was run earlier against a local production server with `CONFIRMATION_TTL_SECONDS=3`: **36 passed, 0 failed, 0 skipped**; the confirmation code did not change in this auth task.
- Live guardrail probes from the earlier build remain valid: the confirmation code, MCP server and agent were not changed in this task.

Dashboard redesign verification (25 Dec 2026):

- No API route, auth flow, agent, guardrail, MCP server or eval logic changed. Only `app/page.tsx`, `app/layout.tsx`, `app/globals.css` (old dashboard styles removed), `app/dashboard.css` and new `components/*` files changed.
- Local typecheck and Next.js production build pass.
- Full suite ran: `npm test` passed **114/117** (3 skipped without DATABASE_URL). In-process `npm run eval`: **40/40 intents, 0 constraint violations**, 3.05 average tool calls, 0 tokens.
- Local `http:smoke`: **32 passed, 0 failed**.
- Browser end-to-end on a local production server (Chromium at 1440, 1024 and 390): login, suggested prompt, real SSE tool timeline, dish card from cart data, preview card with real confirmation id, "Confirm & place order" button (only explicit click places the order), order placed card, live orders panel, simulator status moving PLACED -> ACCEPTED, cancel order, "make it two" cart edit, "Not yet" (no order placed), Clear cart, >₹2,000 preview warning with "Yes, place it anyway", city change via PATCH, profile modal + Escape close, logout and login again. No horizontal overflow at any of the three widths. Mobile shows bottom tabs (Genie / Cart / Orders), a sticky composer above the tabs, 16px input font and safe-area padding on the tab bar.
- Real backend data only: the dataset has no dish image or food-photo field, so dish cards use a labelled inline SVG fallback (`DishArt`, variant picked from the dish name). Recommendation cards are built from the real `cart` event after a successful `add_to_cart`; there is no HTTP add-to-cart endpoint, so the card shows the live cart quantity instead of a second add button. The activity timeline shows only tool names, inputs and summaries that the backend already streams; "Applying dietary preferences" is not a backend event, so it is shown as persistent guardrail chips instead of a fake step.
- Live deploy and live `http:smoke` / `mcp:smoke` for this UI change are pending a Vercel token in project secrets. The previous production deploy was not changed by this branch.

## Project structure

```
app/                    Next.js App Router
  page.tsx              Auth gate + top-level shell
  dashboard.css         dashboard workspace styles (chat, cart, orders, responsive)
  terms/, privacy/      simple legal pages linked from auth
  mcp/route.ts          MCP Streamable HTTP endpoint (/mcp)
  api/auth/             signup + OTP verify/resend, login/logout/me, forgot/reset password
  api/                  eval token, chat (SSE), orders, cart
src/
  agent/                deterministic agent, NLU parser, optional LLM enhancer
  auth/                 scrypt password hashing, JWT sessions, cookie helpers
  core/                 commerce logic: search, cart, confirmations, orders, simulator, users, verifications, shared tools
  db/                   PGlite/Postgres adapter, schema DDL, dataset seeding
  lib/                  config, guardrails, money, cities, errors, HTTP helpers, rate limiting, email driver
  mcp/server.ts         MCP server factory (registers typed tools)
data/                   dataset (restaurants, dishes, intents, README)
components/             AuthScreen, FoodScene, Dashboard, DashboardHeader, ChatWorkspace, CartPanel,
                        OrdersPanel, ProfileModal, DishArt, EmptyArt, GenieAvatar, Icons (inline SVG + CSS)
scripts/                seed, eval, MCP smoke, HTTP smoke
tests/                  Vitest suites
evals/results/          latest eval output (generated)
ARCHITECTURE.md         design, flows, data model, tradeoffs
DEMO.md                 manual test/demo script, MCP client guide
SUBMISSION.md           submission checklist and ready-to-paste portal answers
INTERVIEW.md            AI interview prep: code map, order walkthrough, 20 Q&A, Hindi practice
```

## Known limitations

- Carts hold one restaurant at a time (switching restaurants requires `replace_cart: true`, which the agent does with a notice).
- The order simulator uses seconds for a fast demo, while `eta_minutes` shows the realistic prep + travel estimate.
- Natural-language understanding is deterministic by default; unusual free-form phrasing outside the rule vocabulary may need the optional LLM parser. Guardrails and confirmation still apply either way.
- Rate limiting is stored in shared Postgres and is shared across instances; sensitive paths (auth, eval token, MCP, chat, place order) fail closed when that storage is unavailable.
- Group orders with a shared link and weather-based suggestions are not implemented.
