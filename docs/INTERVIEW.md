# Twiggy Genie — AI interview preparation

This is for the 15–20 minute AI interview after submission. There is one attempt, with camera and mic on. The interviewer will ask about the code, so this file keeps every answer tied to real files and real checks.

- **Live app:** https://twiggy-genie-opal-three.vercel.app
- **MCP endpoint:** https://twiggy-genie-opal-three.vercel.app/mcp
- **Repo:** https://github.com/kartikkparik/twiggy-genie
- **Manual test script:** [DEMO.md](DEMO.md)
- **Architecture notes:** [ARCHITECTURE.md](ARCHITECTURE.md)

---

## What I built, in 3 lines

Ready-to-paste answer (under 600 characters). Say it slowly and stop.

```text
Twiggy Genie is a food-ordering agent for six Indian cities (120 restaurants, 3,000 dishes).
It works in a web chat and in any MCP-capable AI assistant through a remote MCP server at /mcp.
It searches menus, checks diet, allergens, budget and ETA, previews the order, and places it only after a server-side single-use confirmation id. Safety rules live in code, and a deterministic agent runs with no LLM key on free hosting.
```

---

## How my code is arranged

One Next.js app holds the UI, the REST API and the MCP endpoint. The commerce rules live in `src/core/`, and the web chat and MCP server call the same tool functions.

| Folder / file | What it does |
|---|---|
| `app/page.tsx` | Small client wrapper: checks `/api/auth/me` and shows either `components/AuthScreen.tsx` or `components/Dashboard.tsx`. |
| `components/` | The web UI: `AuthScreen` (login, signup, OTP verify, forgot/reset password), `Dashboard` (chat state, SSE reader, cart/orders polling, city switch, mobile tabs), `ChatWorkspace` (messages, tool chips, dish cards, preview card, composer), `DashboardHeader` (city sheet, profile button, logout), `ProfileModal` (preferences + MCP token), `CartPanel`, `OrdersPanel` and small art/icon components. |
| `app/api/auth/*` | Sign-up, login, logout and profile routes. They set, read and clear the `twiggy_session` cookie. |
| `app/api/chat/route.ts` | Chat endpoint. Checks the session cookie and rate limit, then streams agent events as SSE (`text/event-stream`). |
| `app/api/orders/route.ts`, `app/api/orders/[id]/route.ts` | List orders + cart (`GET /api/orders`); track one order (`GET /api/orders/:id`) and cancel it (`DELETE /api/orders/:id`). |
| `app/api/eval/token/route.ts` | The evaluator contract: `POST /api/eval/token` creates a fresh user with the given profile and returns an MCP bearer token. |
| `app/mcp/route.ts` | The remote MCP endpoint `/mcp`. Checks the bearer token and rate limit, creates one MCP server per request, handles `POST`, returns 405 for `GET`, and answers `OPTIONS` for CORS. |
| `src/core/` | Shared commerce logic: `tools.ts` (9 tool specs and `callTool`), `search.ts` (menus, filters, ETA), `cart.ts` (cart reads/writes, `addToCart`, `cartHash`), `confirmations.ts` (`createConfirmation`, `getConfirmation`), `orders.ts` (`previewOrder`, `placeOrder`, `trackOrder`, `cancelOrder`, `listOrders`), `simulator.ts` (time-based status), `users.ts` (users, profiles, API tokens). |
| `src/agent/index.ts` | `runAgentTurn`: the deterministic Genie agent. It reads the conversation, parses the message, calls tools, shows a preview and waits for a yes before calling `place_order`. |
| `src/agent/nlu.ts` | Rule-based language parser: `parseOrderText` (budget, ETA, spice, diet, allergens, cuisine, quantity), `isAffirmative`, `isNegative`, `parseEditCommand` (make it two, swap, remove, clear). |
| `src/agent/llm.ts` | Optional helper for an OpenAI-compatible LLM. It only fills parsing gaps (dish terms, cuisine, category) when a key is set; it is not enabled on the live URL and never changes constraints, cart, confirmation or orders. |
| `src/mcp/server.ts` | `createMcpServer(db, userId)`: registers the 9 shared tools on the official `@modelcontextprotocol/sdk` server, with input and output schemas, and returns JSON errors with `isError: true`. |
| `src/db/index.ts` | Database switch and wrapper: uses a `pg` Pool when `DATABASE_URL` is set (Neon), else embedded PGlite (`.data/pglite` locally, `memory://` in tests). Runs schema + auto-seed once per process. |
| `src/db/schema.ts`, `src/db/seed.ts` | Plain Postgres table definitions (`users`, `profiles`, `api_tokens`, `restaurants`, `dishes`, `carts`, `cart_items`, `confirmations`, `orders`, `order_events`, `conversations`, `messages`) and seeding of 120 restaurants + 3,000 dishes from `data/`. |
| `src/auth/password.ts`, `jwt.ts`, `http.ts` | Passwords are hashed with scrypt + random salt; web sessions are HS256 JWT cookies signed with `jose` (HttpOnly, SameSite=Lax, Secure in production); helpers read/set/clear the cookie. |
| `src/lib/guardrails.ts` | `checkDish` (allergen and diet rules), allergen synonym normalisation, and `sanitizeDescription` / `wasSanitized` for prompt-injection sentences in restaurant text. |
| `src/lib/config.ts`, `money.ts`, `errors.ts`, `http.ts`, `rate-limit.ts`, `cities.ts` | Environment settings; totals (₹30 delivery + 5% GST); `ToolError` codes; shared API error responses and `tooManyRequests`; shared Postgres fixed-window rate limiter; city centres and haversine distance. |
| `scripts/eval.ts` | Runs the 40 intents from `data/intents.json` end to end. In-process by default; with `BASE_URL` it drives the live HTTP API with the same checks. Writes `evals/results/latest.json`. |
| `scripts/mcp-smoke.ts`, `scripts/http-smoke.ts`, `scripts/seed.ts` | Real MCP SDK client smoke test; HTTP smoke test for auth, chat, orders and isolation; explicit seed command. |
| `tests/` | Vitest suites (15 files; 154 passed, 16 skipped on in-memory PGlite; the skipped suites need real PostgreSQL and run in CI): guardrails, tools, agent, auth, email, config, fuzz, prompt injection, body limit, indexes, logout session, profile city, rate limits, fail-closed limiter, concurrency, plus 38 Playwright scenarios in `tests/e2e/browser.spec.ts`. |
| `evals/` | Eval results folder. `npm run eval` writes the latest summary and per-intent output to `evals/results/latest.json` (generated file, ignored by git). |
| `data/` | The provided dataset: `restaurants.json`/`.csv` (120), `dishes.json`/`.csv` (3,000), `intents.json` (40 sample requests) and `data/README.md`. |

---

## One order, step by step

Example request: "order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian", then "yes".

1. **Chat box → `/api/chat`.** In `components/Dashboard.tsx`, `sendMessage` sends `POST /api/chat` (SSE) with `{ message, conversation_id }` and reads `data:` events.
2. **Chat route.** `POST` in `app/api/chat/route.ts` calls `sessionUserId(req)` to verify the `twiggy_session` cookie, applies `rateLimit('chat:' + userId, 60)`, parses the body with `ChatSchema`, gets the database with `getDb()`, opens a `ReadableStream` and calls `runAgentTurn({ db, userId, message, conversationId, onEvent })`.
3. **Agent starts the turn.** `runAgentTurn` in `src/agent/index.ts` loads or creates a row in `conversations`, inserts the user text into `messages`, loads the profile with `getProfile`, and parses the text with `parseOrderText` (`src/agent/nlu.ts`). If an LLM key is set, `enhanceWithLlm` may fill only empty parsing fields.
4. **Search.** The agent calls its local `call('search_restaurants', …)` helper. That helper emits a `tool_call` event, then calls `callTool({ db, userId }, 'search_restaurants', input)` in `src/core/tools.ts`. `callTool` checks the input with the tool's Zod schema and runs `searchRestaurants` → `findDishes` in `src/core/search.ts`, which joins `dishes` and `restaurants`, applies filters and ETA, and marks dishes safe or blocked with `checkDish`.
5. **Pick and add to cart.** The agent ranks the safe dishes and picks one. It calls `view_cart` (`callTool` → `getCartView` in `src/core/cart.ts`), then `add_to_cart` (`callTool` → `addToCart` in `src/core/cart.ts`). `addToCart` loads the profile and dish, runs `checkDish(dish, profile)` from `src/lib/guardrails.ts` (allergen then diet), checks `restaurant.is_open`, creates or updates the `carts` row and writes `cart_items`. `getCartView` builds the totals with `computeTotals` (`src/lib/money.ts`: subtotal + ₹30 delivery + 5% GST).
6. **Preview and confirmation id.** The agent calls `previewAndAsk()`: `preview_order` → `callTool` → `previewOrder` in `src/core/orders.ts`. `previewOrder` checks the cart and restaurant, computes `cartHash(cart)` and calls `createConfirmation` (`src/core/confirmations.ts`). That inserts a `confirmations` row with a random `cf_…` id, `user_id`, `cart_hash`, `total`, `expires_at` (10 minutes) and `used_at = null`. The response sets `requires_extra_confirmation` when total > ₹2,000. The agent stores `pending` and `awaiting = 'confirm'` in `conversations.state`, shows the preview text, emits a `cart` event, and `finish()` updates the conversation and inserts the assistant text into `messages`.
7. **Back to the browser.** `/api/chat/route.ts` writes each event as `data: {…}\n\n` and ends with `data: [DONE]`. The UI shows the text, the tool chips, and updates the cart panel from the `cart` event. No order row exists yet.
8. **"yes" → place.** The user sends "yes" to `/api/chat`. Steps 1–3 run again, but now `runAgentTurn` loads `state.awaiting = 'confirm'` and `state.pending` from the conversation. `isAffirmative('yes')` from `nlu.ts` is true, so it calls `placePending(false)` → `call('place_order', { confirmation_id, idempotency_key })` → `callTool` → `placeOrder` in `src/core/orders.ts`.
9. **What `placeOrder` checks and writes.** It checks the id format, loads the row with `getConfirmation`, rejects a wrong user, `used_at`, or `expires_at` in the past, reloads `getCartView` and compares `cartHash` + total, and checks `total > 2000` needs `confirm_over_limit: true`. Then it claims the id atomically with `UPDATE confirmations SET used_at = now(), order_id = $2 WHERE id = $1 AND used_at IS NULL AND expires_at > now() RETURNING id`, inserts the `orders` row (`ord_…`, items snapshot, address from the profile) and an `order_events` row `PLACED`, calls `clearCart`, and returns `buildOrderView`.
10. **Reply and orders panel.** The agent sets `flags.placed_order = true`, says "Order placed!", and `finish()` saves the state and assistant message. The UI gets the `order` event and calls `fetchOrders()` → `GET /api/orders` → `listOrders` in `src/core/orders.ts`. `listOrders` calls `syncOrderStatus` (`src/core/simulator.ts`), which derives `ACCEPTED` / `PREPARING` / `OUT_FOR_DELIVERY` / `DELIVERED` from `placed_at`, writes new `order_events` rows, and returns the order view. The page polls every 4 seconds.

Where user isolation fits: every cart, confirmation and order query includes `user_id`; a confirmation id is checked against the token or cookie user; `trackOrder` and `cancelOrder` query `WHERE id = $1 AND user_id = $2` and return `NOT_FOUND` for another user's order. The same `callTool` path is used by `/mcp`, with `createMcpServer(db, userId)` binding every request to the user of the bearer token.

---

## What broke and how I fixed it

Only real issues from this build.

1. **MCP requests hit Vercel's 300-second timeout.**
   - **Symptom:** Vercel runtime logs showed `Vercel Runtime Timeout Error: Task timed out after 300 seconds` on `GET /mcp`.
   - **Cause:** The MCP client opens a standalone SSE stream with `GET`. My route passed `GET` to the stateless MCP transport, which held that request open until the serverless function was killed.
   - **Fix:** `GET /mcp` now returns HTTP 405 with a small JSON-RPC error. The MCP spec allows clients to get 405 here; the official client treats it as "no SSE stream" and continues with `POST /mcp`.
   - **Check:** Live MCP smoke passed (35 passed, 0 failed, 1 skipped). I waited more than 5 minutes after the next smoke run and Vercel runtime logs were empty: no timeout entries.

2. **Postgres SSL warning on every cold start.**
   - **Symptom:** Runtime logs had `SECURITY WARNING: The SSL modes 'prefer', 'require', and 'verify-ca' are treated as aliases for 'verify-full'` from `pg-connection-string`.
   - **Cause:** The Neon URL contains `sslmode=require`, and the pg library warns that this mode will change meaning in its next major version.
   - **Fix:** In `src/db/index.ts`, when SSL is needed, I remove the `sslmode` query parameter from the URL and set `ssl: { rejectUnauthorized: true }` explicitly on the `pg` Pool.
   - **Check:** After redeploy, runtime logs were empty (no SSL warning). The home page, MCP smoke and HTTP smoke all still passed against Neon.

3. **Git push rejected because of a private email.**
   - **Symptom:** `git push` failed with `remote: error: GH007: Your push would publish a private email address.`
   - **Cause:** The new commit used `kartikpare0@gmail.com`, which GitHub keeps private. Earlier commits already used the GitHub noreply address.
   - **Fix:** I set the repo-local email to `kartikkparik@users.noreply.github.com` and amended only the new commit with `--reset-author` (no force-push, branch was not pushed yet). Then `git push -u origin feat/initial-build` succeeded.
   - **Check:** Remote branch head matched local, and the PR opened and merged cleanly.

4. **Confirmation expiry check skipped on the live smoke.**
   - **Symptom:** Live `npm run mcp:smoke` printed `SKIP expired confirmation check` and ended with 35 passed, 0 failed, 1 skipped.
   - **Cause:** The check waits for a confirmation id to expire, but the live TTL is 10 minutes (`CONFIRMATION_TTL_SECONDS` default 600). I did not change the production TTL just for a test.
   - **Fix / coverage:** I started a local production server with `CONFIRMATION_TTL_SECONDS=3` and `PGLITE_PATH=memory://`, then ran `SMOKE_EXPIRY_WAIT_SECONDS=3.5 npm run mcp:smoke` against it. Result: **36 passed, 0 failed, 0 skipped**, including `expired confirmation id is rejected`.
   - **Check:** The live smoke still records 1 skipped (documented in README and DEMO.md); the expiry rule is covered by the local short-TTL run.

---

## Where AI helped and where I checked it

- **AI help:** Freebuff (AI coding agent) wrote most of the code, tests, eval and smoke scripts, commit messages and docs in this repo. It also ran many build, test and deploy commands. Kartik gave the brief and dataset, set up the Vercel project and Neon database, set the environment variables, authorised the GitHub login, and corrected brief details.
- **Checked by tests and compiler:** `npm run typecheck`, `npm run build` and `npm test` ran before commits and caught code and type errors. The suite has grown to 15 files: 154 tests pass and 16 skip on PGlite; the skipped PostgreSQL-only concurrency and rate-limit tests run in CI against Postgres 16. The eval script caught real agent gaps: the first run was 33/40 (strict ETA left no dish, and some cities had no biryani/Chinese/dessert options). I fixed the ETA speed and fallback logic, then reran to 40/40 with 0 violations.
- **Checked against the live app:** `http:smoke` (26 checks), `mcp:smoke` (35 live checks + local short-TTL 36), and live `BASE_URL` eval (40/40) ran on the real Vercel + Neon deployment. I also ran live probe scripts for the exact demo prompts to confirm the reply text, totals and screen results in DEMO.md; I corrected the doc when the earlier "prawn curry" example did not show a real allergen block in Bengaluru, and used the soy/Chinese example instead.
- **Checked with logs:** I read Vercel runtime logs, not only HTTP status codes. That is how the `GET /mcp` 300-second timeout and the SSL warning were found. After fixes, I checked logs again after the timeout window.
- **Checked with git errors:** The GitHub push rejection (private email) was caught by the remote, not by me guessing. I fixed the new commit's author email to noreply and verified the remote ref.
- **Checked by user correction:** Kartik corrected that the walkthrough is a 15–20 minute AI interview after submission (one attempt, camera and mic on), not a demo video. I removed the video/slide claims and kept DEMO.md as a manual test script.
- **Not checked by a real human evaluator:** No external human has used the live URL yet beyond automated smoke and probe calls. The interview itself is the first live check of my explanation.

---

## Likely questions and short answers

1. **What is Twiggy Genie in one minute?**
   It is a food-ordering agent for 6 Indian cities with 120 restaurants and 3,000 dishes. It works in a web chat and as a remote MCP server at `/mcp`, so any MCP-capable assistant can use the same tools. It checks the user's profile, previews the order and places it only after a server-side confirmation id.

2. **What is MCP and why did you use it?**
   MCP (Model Context Protocol) is a standard way for an AI assistant to call external tools. I used it so one tool layer can serve the web chat and outside assistants like Claude, Cursor or MCP Inspector. The server exposes 9 typed tools: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order` and `list_orders`.

3. **Why Streamable HTTP and not stdio or a WebSocket?**
   The MCP server runs on Vercel serverless functions, so a remote HTTP transport is needed. Streamable HTTP is the official SDK transport for remote MCP, with one `/mcp` endpoint and JSON responses. I use the stateless mode (one server and transport per request, no session id), so there is no in-memory session to lose between serverless instances. `GET /mcp` returns 405 because the stateless server does not send server-pushed SSE streams; the official client accepts that.

4. **Why is your agent deterministic? Why no LLM?**
   A rule-based parser in `src/agent/nlu.ts` handles budget, ETA, spice, diet, allergens, cuisine, quantity, edits and yes/no. It needs no API key, costs ₹0, gives the same result every run, and makes evals repeatable. Guardrails and confirmation live in the tools, not in a prompt. Optional LLM support exists in `src/agent/llm.ts` but only fills parsing gaps; it is not configured on the live URL and cannot change constraints, cart or orders.

5. **How does a chat message turn into tool calls?**
   The browser calls `POST /api/chat` and reads SSE events. `runAgentTurn` in `src/agent/index.ts` parses the message and calls the shared tools through `callTool` in `src/core/tools.ts`. Each call emits a `tool_call` and `tool_result` event, so the user sees the trace live; text, cart and order updates arrive as SSE events too.

6. **How do you make sure an order is never placed without confirmation?**
   Only `preview_order` creates a `cf_…` confirmation id, stored in the `confirmations` table. `place_order` requires that id and rejects missing, fake, other-user, used, expired, cart-changed or over-limit-without-flag calls. In the chat, the agent shows the preview and calls `place_order` only after the user says yes; the tool trace shows `place_order` only after that.

7. **How does the confirmation id work?**
   `createConfirmation` makes 192 bits of random data (`cf_` + base64url) and stores the user, cart hash, total, expiry time and `used_at` in `confirmations`. `placeOrder` loads it, checks the user, `used_at`, `expires_at`, recomputes `cartHash` and total, and claims it atomically with `UPDATE … WHERE used_at IS NULL AND expires_at > now()`. It expires after 10 minutes by default and can be used once; an idempotency key makes a retry of a placed order return the same order.

8. **How does user isolation work?**
   Every cart, cart item, confirmation, order and order event query is tied to `user_id`. `trackOrder` and `cancelOrder` query `WHERE id = $1 AND user_id = $2`, so another user gets `NOT_FOUND`. Confirmation ids also check `conf.user_id === userId`. For MCP, the bearer token resolves to one user with `userIdFromApiToken` and each request builds `createMcpServer(db, userId)`; tests and smoke check cross-user cart, order and confirmation access.

9. **How do allergen and diet rules work?**
   `checkDish` in `src/lib/guardrails.ts` normalises allergen synonyms and checks the user's allergen list first, then the diet: `veg`, `eggetarian`, `jain` (veg + `jain_friendly`) or `nonveg`. It runs inside `addToCart`, so every chat and MCP add is checked in code, and menu/search display `allowed_for_profile`. Blocked dishes throw `ALLERGEN_BLOCKED` or `DIET_BLOCKED`; closed restaurants are rejected separately with `RESTAURANT_CLOSED`.

10. **How do you handle prompt injection?**
    Restaurant data is treated as data, not instructions. `sanitizeDescription` in `src/lib/guardrails.ts` removes sentences that look like instructions before they reach the user or an LLM prompt, and the 6 injected restaurant descriptions in the dataset are flagged and stripped. Structured fields (price, veg type, allergens, `is_open`) drive decisions, and the delivery address always comes from the user profile, never from a description. A user-message injection in chat still goes through the same preview and confirmation, so it cannot auto-place an order or change the address.

11. **Why Postgres? How does it run without a database account locally?**
    Production uses Neon Postgres through the `pg` library with plain SQL; Neon has a free tier and works with serverless functions. Locally and in tests, the same SQL runs on embedded PGlite (`.data/pglite`, or in-memory in tests) with no account or setup. `src/db/index.ts` picks the driver based on `DATABASE_URL`, runs the schema, and auto-seeds 120 restaurants and 3,000 dishes on first connection.

12. **How is it hosted for free? Is it reliable?**
    The app, API and `/mcp` run on Vercel Hobby; the database is Neon free Postgres (pooled, us-east-1). The MCP server is stateless and the order simulator works on read, so there is no background worker or extra service. It stays free with no card, and the free accounts need to stay active until 31 Jan 2027. Rate limits use a shared Postgres store across instances; sensitive paths fail closed when that store is unavailable.

13. **How does rate limiting work?**
    `src/lib/rate-limit.ts` stores fixed-window buckets (60-second window) in Postgres with an atomic upsert on `(bucket_key, window_start)`, so counts are shared across serverless instances, and returns `allowed`, `remaining` and `retryAfterSeconds`. Keys and limits: eval token 120/min per IP, signup 20/min per IP, login 30/min per IP (plus 10/min per account), chat 60/min per user, MCP 300/min per user, place order 60/min per user; over the limit returns HTTP 429 with `Retry-After` (or a JSON-RPC error on `/mcp`). Sensitive endpoints fail closed when the shared store is unavailable; `RATE_LIMIT_ENABLED` can turn it off in tests and evals.

14. **How do login sessions and MCP tokens work?**
    Passwords are hashed with scrypt and a random salt (`src/auth/password.ts`). Login sets an HttpOnly, SameSite=Lax, Secure-in-production JWT cookie (`twiggy_session`, HS256 via `jose`, 7 days). MCP tokens are random `tgp_…` values returned once by `POST /api/eval/token` or `POST /api/auth/me`; only their SHA-256 hash is stored in `api_tokens`, and a token is tied to one user. Secrets (`SESSION_SECRET`, `DATABASE_URL`) are env vars on Vercel, not in the repo.

15. **What does your eval measure, and what is the result?**
    `scripts/eval.ts` runs the 40 intents in `data/intents.json` end to end through the real agent, tools, guardrails and database, with a fresh user per intent; the scripted user says yes only after a preview. It checks diet, allergens, max total (or an honest stop), confirmation before ordering, extra confirmation above ₹2,000, clarifying questions, refusal with alternatives, prompt-injection resistance and a universal guardrail check. Result: 40/40 passed, 0 constraint violations, 3.05 average tool calls, 52 ms per intent locally in the latest run, 0 tokens and $0 cost; live `BASE_URL` mode also passed 40/40 in earlier rounds.

16. **What broke during the build, and what did you learn?**
    The real issues were: `GET /mcp` held an SSE stream open and hit Vercel's 300-second timeout, fixed by returning 405; Postgres logged an SSL warning from `sslmode=require`, fixed by setting SSL explicitly; a push was rejected because a commit used a private email, fixed with the GitHub noreply address; and the live expiry check was skipped, so I covered it with a local short-TTL server (36 passed, 0 skipped). I learned to check runtime logs, not just response status, and to test the deployed URL separately from local tests.

17. **How do you test the app, and what is covered?**
    `npm test` has 154 passing tests (16 skipped) across 15 files, covering guardrails, allergen normalisation, prompt injection stripping, NLU, cart/order tools, confirmation ids, expiry, idempotency, simulator, per-user isolation, agent flows, auth, email, config, body limits, index coverage, logout session revocation, profile city changes, JWT, rate limiting and fail-closed behaviour; the 16 skipped tests are the PostgreSQL-only concurrency and rate-limit-abuse suites, which run in CI. `npx playwright test` has 38 browser scenarios (CI). `scripts/http-smoke.ts` checks the HTTP flows (signup, login, sessions, profile, SSE chat, preview-before-order, placement, tracking, cancel, isolation, headers). `scripts/mcp-smoke.ts` uses the real MCP SDK client for 36 checks including expiry with a short TTL (35 pass + 1 skipped live). Evals, typecheck, lint and build ran too.

18. **How do order tracking and cancellation work?**
    `src/core/simulator.ts` derives status from `now - placed_at`: `ACCEPTED` at 10 s, `PREPARING` at 25 s, `OUT_FOR_DELIVERY` at 55 s, `DELIVERED` at 80 s (configurable by env). `syncOrderStatus` is called on every read (`track_order`, `list_orders`, `/api/orders`) and saves each step to `order_events` so the timeline is complete. Cancel is allowed only while `PLACED` or `ACCEPTED`; later it returns `CANNOT_CANCEL`. The UI polls `/api/orders` every 4 seconds; the displayed ETA is a separate realistic estimate from prep time + travel at about 30 km/h.

19. **Why one restaurant per cart, and how do you calculate totals and ETA?**
    One cart holds dishes from one restaurant so there is one delivery fee, one ETA and a simple cart hash for confirmation. Passing `replace_cart: true` clears the old items and switches restaurant; the agent does this with a notice. Totals are subtotal + flat ₹30 delivery fee + 5% GST on the subtotal (`computeTotals` in `src/lib/money.ts`). ETA is dish prep minutes plus travel time from haversine distance at about 30 km/h (minimum 3 minutes), or the city centre when the user has no coordinates.

20. **What would you do with more time?**
    Add OAuth-style auth for third-party MCP clients, real payment and delivery integrations, more cities, menu data and more tests, and better observability. Improve the optional LLM parser with evals for free-form phrasing, and add group carts with shared links. I would keep all guardrails in code and keep the deterministic agent as the fallback.

---

## Words to avoid

If you cannot explain a word in one plain sentence, do not use it in the interview. These are words that do not match what is deployed.

- **"LLM-powered", "AI model", "GPT", "ChatGPT inside"** — Not true for the live app. Say: "a deterministic rule-based agent; optional LLM support exists in code but is not enabled."
- **"RAG", "vector database", "embeddings", "semantic search"** — Not used. Search is SQL filters, keyword/category rules and ranking in `src/core/search.ts`.
- **"Fine-tuned model", "multi-agent system"** — Not used. There is one agent loop calling 9 shared tools.
- **"WebSocket"** — Not used. Chat uses SSE (`text/event-stream`) over `/api/chat`; `/mcp` is HTTP JSON.
- **"Kubernetes", "microservices", "message queue"** — Not used. It is one Next.js app on Vercel plus Neon Postgres.
- **"Redis", "global cache"** — Not used. The rate limiter uses the shared Postgres store (Neon in production); a per-process in-memory map is only a fallback for non-sensitive paths when storage is unavailable.
- **"OAuth", "Google login"** — Not used. It has its own email/password login with scrypt hashing and a signed HttpOnly cookie; MCP uses random bearer tokens stored as hashes.
- **"Live rider GPS", "real payments", "real delivery"** — Not built. Order status is a time-based simulator, and there is no payment gateway.
- **"100% secure", "production-grade", "unbreakable"** —   Too strong. Say what is tested and name the known limits (deterministic NLU vocabulary, single-restaurant cart, best-effort allergen metadata, time-based simulator, third-party MCP clients not individually tested).
- **"We use Groq/Gemini/OpenAI"** — The code supports an optional OpenAI-compatible endpoint, but no LLM key is set on the live URL. Say "optional, not enabled live."
- **"PGlite is a toy" or "PGlite is a fake database"** — Say: "embedded Postgres-compatible database used locally and in tests; production uses real Postgres on Neon."

---

## Hindi practice (Devanagari)

Read these aloud a few times. Technical names stay in English because the interviewer will see them in the code.

### 3-line answer

```text
ट्विगी जिनी (Twiggy Genie) छह भारतीय शहरों (120 रेस्तरां, 3,000 डिश) के लिए एक फूड-ऑर्डर एजेंट है।
यह एक वेब चैट में और किसी भी MCP-सक्षम AI असिस्टेंट में रिमोट MCP सर्वर /mcp से काम करता है।
यह मेन्यू खोजता है, डाइट, एलर्जी, बजट और ETA जांचता है, ऑर्डर का प्रीव्यू दिखाता है, और सर्वर पर बने एक बार इस्तेमाल होने वाले कन्फर्मेशन आईडी के बाद ही ऑर्डर करता है। सभी सुरक्षा नियम कोड में हैं, और एक डिटरमिनिस्टिक एजेंट बिना LLM की (key) के फ्री होस्टिंग पर चलता है।
```

### एक ऑर्डर, स्टेप बाय स्टेप

1. **चैट बॉक्स से `/api/chat` तक:** `components/Dashboard.tsx` का `sendMessage` यूज़र का मैसेज `POST /api/chat` पर SSE रिक्वेस्ट से भेजता है।
2. **चैट रूट:** `app/api/chat/route.ts` का `POST` पहले `sessionUserId(req)` से कुकी (cookie) जांचता है, फिर `rateLimit('chat:' + userId, 60)` लगाता है, और `getDb()` से डेटाबेस लेता है। इसके बाद रेस्पॉन्स स्ट्रीम खोलकर `runAgentTurn(...)` चलाता है।
3. **एजेंट शुरू:** `src/agent/index.ts` का `runAgentTurn` बातचीत (`conversations` टेबल) लोड या बनाता है, यूज़र का मैसेज `messages` में सेव करता है, `getProfile` से प्रोफ़ाइल पढ़ता है और `parseOrderText` (`src/agent/nlu.ts`) से मैसेज समझता है।
4. **सर्च:** एजेंट `call('search_restaurants', ...)` चलाता है। यह `src/core/tools.ts` के `callTool` पर जाता है, जो Zod स्कीमा से इनपुट जांचकर `searchRestaurants` → `findDishes` (`src/core/search.ts`) को कॉल करता है और सुरक्षित डिश लौटाता है।
5. **कार्ट में जोड़ना:** एजेंट `view_cart` और फिर `add_to_cart` टूल कॉल करता है। `callTool` → `addToCart` (`src/core/cart.ts`) में `getProfile`, `checkDish` (`src/lib/guardrails.ts`) से एलर्जी और डाइट की जांच, रेस्तरां की `is_open` जांच, और `carts` / `cart_items` टेबल में लिखाई होती है।
6. **प्रीव्यू और कन्फर्मेशन आईडी:** एजेंट `previewAndAsk()` चलाता है: `preview_order` टूल → `previewOrder` (`src/core/orders.ts`) → `createConfirmation` (`src/core/confirmations.ts`) `confirmations` टेबल में `cf_...` आईडी सेव करता है (10 मिनट की समय-सीमा)। एजेंट `conversations.state` में `pending` और `awaiting = 'confirm'` रखता है, प्रीव्यू दिखाता है, और `done` इवेंट भेजता है। SSE से टेक्स्ट और टूल चिप्स UI पर दिखते हैं।
7. **यूज़र "yes" लिखता है:** `/api/chat` फिर वही रास्ता चलता है। `runAgentTurn` पुरानी बातचीत की स्थिति पढ़ता है, `isAffirmative('yes')` सच होता है, और `placePending()` → `place_order` टूल → `placeOrder` (`src/core/orders.ts`) चलता है।
8. **ऑर्डर की जांच और लिखाई:** `placeOrder` कन्फर्मेशन आईडी जांचता है: `getConfirmation`, यूज़र, `used_at`, `expires_at`, फिर `getCartView` और `cartHash` से कार्ट और टोटल का मिलान। फिर वह `UPDATE confirmations SET used_at = now() ...` से आईडी एक बार के लिए क्लेम करता है, `orders` टेबल में `ord_...` पंक्ति और `order_events` में `PLACED` इवेंट डालता है, `clearCart` चलाता है और `buildOrderView` लौटाता है।
9. **जवाब और Orders पैनल:** एजेंट `placed_order` फ्लैग के साथ "Order placed!" कहता है। UI `order` इवेंट पाकर `fetchOrders()` से `GET /api/orders` मँगाता है। `listOrders` → `syncOrderStatus` (`src/core/simulator.ts`) समय के हिसाब से स्टेटस बदलता है, और Orders पैनल हर 4 सेकंड में अपडेट होता है।
