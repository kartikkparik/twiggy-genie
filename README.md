# Twiggy Genie — order food from any AI assistant, over MCP

Twiggy Genie is a food-ordering agent for 6 Indian cities (120 restaurants, 3,000 dishes). It works in Twiggy's own web chat and through a remote, per-user authenticated MCP server at `/mcp`. Safety rules (diet, allergens, budget, closed restaurants, confirmation) live in server code, not in a prompt: no order is placed without a server-side, single-use, expiring confirmation id created by `preview_order`. It runs on free tools and free hosting, and ships a deterministic fallback agent that needs no LLM key. The eval passes 40/40 scripted intents with 0 constraint violations — that is a deterministic sample, not proof of open-ended reliability.

[![CI](https://github.com/kartikkparik/twiggy-genie/actions/workflows/ci.yml/badge.svg)](https://github.com/kartikkparik/twiggy-genie/actions/workflows/ci.yml)

## Live links

- Web app: <https://twiggy-genie-opal-three.vercel.app>
- MCP endpoint: <https://twiggy-genie-opal-three.vercel.app/mcp>
- Repository: <https://github.com/kartikkparik/twiggy-genie>
- Manual test script: [docs/DEMO.md](docs/DEMO.md)
- MCP guide: [docs/MCP_GUIDE.md](docs/MCP_GUIDE.md)
- Architecture: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- Submission pack: [docs/SUBMISSION.md](docs/SUBMISSION.md)
- Round 2 compliance check: [docs/ROUND2_COMPLIANCE_CHECK.md](docs/ROUND2_COMPLIANCE_CHECK.md)

Production serves `main`. The live app does not expose a build SHA, so the deployed commit is checked with the Vercel API (steps in `docs/DEPLOYMENT.md`). CI status for the current commit is shown by the badge above, and it runs typecheck, lint, dependency audit, PGlite tests, real-PostgreSQL tests, production build and Playwright browser tests on every push and pull request.

## What it does

- **Genie web app** — sign up with email OTP, set diet/allergens/city/budget/address, chat with the Genie (Hinglish supported, optional voice input), see real tool activity, dish cards, an order preview card with confirmation, a live cart, and order tracking with cancel and reorder. Responsive layout with bottom tabs on mobile.
- **Remote MCP server** — 9 typed tools over Streamable HTTP, one bearer token per user. Any MCP-capable client that speaks Streamable HTTP can search restaurants, manage a cart, preview, place, track, cancel and list orders.
- **Server-side commerce core** — one shared tool layer (`src/core/tools.ts`) used by both the web agent and MCP, so neither an LLM nor a hand-written MCP call can skip guardrails, pricing or ownership checks.

## Key features

- Commerce: restaurants, menus, single-restaurant carts, orders, profile, auth, order-status simulator, confirmation ids.
- MCP: `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order`, `list_orders` — Zod input/output schemas, structured JSON responses, bearer-token auth, rate limiting (300 req/min per user, shared store, fails closed).
- Guardrails in code: veg/Jain/non-veg and allergen blocking (unknown allergen data is treated as unsafe), closed restaurants rejected, cart above ₹2,000 needs an explicit extra confirmation, confirmation ids are single-use, expire in 10 minutes and are bound to user + cart snapshot, prompt-injection stripping from restaurant data, per-user isolation on every query.
- Deterministic agent: rule-based NLU with multi-turn edits, clarification, refusals with safe alternatives, partial-match disclosure, reorder by restaurant name. When a dish or a restaurant is not on the menu, it says so plainly, lists real safe alternatives, and a following "yes" adds the suggested dish and moves to preview. An optional OpenAI-compatible LLM can fill parsing gaps only; it never decides safety, price, availability, identity, confirmation or order state and is not required.
- Auth: scrypt password hashes, HttpOnly SameSite=Lax JWT session cookie, email OTP verification (10 min TTL, 5 attempts, 3 sends/email/hour), password reset, Brevo/Resend email drivers (console driver for local dev). Logout bumps `session_version` server-side, so copied session cookies stop working immediately.
- Evals and tests: 40 scripted intents in-process, Vitest on PGlite and real PostgreSQL, Playwright browser E2E, HTTP smoke, MCP smoke with the official MCP SDK client.

## Architecture

One Next.js application hosts three surfaces over one shared core:

```
  Browser (Genie UI) ── SSE /api/chat ──►  Next.js 15 App Router
  MCP client ── POST /mcp (Bearer tgp_…) ─►   ├─ /api/chat  → src/agent (deterministic NLU + optional LLM)
                                              ├─ /mcp       → src/mcp/server.ts (official MCP SDK)
                                              ├─ /api/auth, /api/orders, /api/eval/token
                                              ▼
                                    src/core/tools.ts  (typed tool layer)
                                    search · cart · preview · place · track · cancel · list
                                              ▼
                                    src/core/* commerce logic + src/lib/guardrails.ts
                                              ▼
                                    src/db (pg when DATABASE_URL is set, embedded PGlite otherwise)
                                    + seed: 120 restaurants, 3,000 dishes
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the data model, pricing/ETA formulas and the confirmation lifecycle.

## Stack

- Next.js 15 (App Router), React 19, TypeScript 6, Node.js >= 20
- PostgreSQL via `pg` (Neon in production, any Postgres locally) or embedded PGlite (Postgres-compatible, zero setup)
- Official `@modelcontextprotocol/sdk` — Streamable HTTP transport, stateless JSON responses
- Zod validation, `jose` HS256 sessions, scrypt passwords
- Vitest, Playwright, tsx scripts; Vercel Hobby + Neon free tier

## How it works

1. **Agent / MCP layer** — the in-app agent (deterministic NLU, optional LLM parsing) and MCP clients call the same typed tools. The agent reads user intent, fills tool arguments, and narrates results; MCP clients call tools directly.
2. **Backend tool layer** — every tool validates input, enforces ownership (`user_id`) and guardrails, and computes all money and ETA values server-side. Client-supplied totals, prices or user ids are never trusted.
3. **Preview vs place** — `preview_order` validates the cart and creates a `cf_…` confirmation id (single-use, 10-minute TTL, bound to the user and a hash of the cart snapshot and total). `place_order` requires that id, revalidates cart/prices/restaurant/profile guardrails inside a transaction, requires `confirm_over_limit: true` above ₹2,000, and consumes the id. Repeating a request with the same `idempotency_key` returns the original order; a database unique conflict is handled with `ON CONFLICT` so concurrent duplicate submissions create exactly one order.
4. **Database** — schema is created/migrated idempotently on first connection, then seeded from `data/` when `AUTO_SEED=true`. Every cart, order, confirmation and token query filters by the authenticated user.

## MCP integration

- Endpoint: `https://twiggy-genie-opal-three.vercel.app/mcp` (local: `http://localhost:3000/mcp`)
- Transport: Streamable HTTP, stateless JSON responses. `GET /mcp` returns `405`; clients use `POST /mcp`. Missing/invalid bearer tokens get `401`.
- Auth: `Authorization: Bearer <token>`. Tokens are random `tgp_…` values stored only as SHA-256 hashes, bound to one user. Get one with `POST /api/eval/token` (public, rate-limited, for judges), or generate one for your own account from the profile dialog in the web app (`POST /api/auth/me`).

```bash
curl -s -X POST https://twiggy-genie-opal-three.vercel.app/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"tgp_...","user_id":"eval_...","profile":{...}}
```

```json
{
  "mcpServers": {
    "twiggy-genie": {
      "type": "http",
      "url": "https://twiggy-genie-opal-three.vercel.app/mcp",
      "headers": { "Authorization": "Bearer <your token>" }
    }
  }
}
```

Tools (all return JSON text + structured output; errors set `isError: true` with `{"error":{"code","message"}}`):

| Tool | Purpose |
|---|---|
| `search_restaurants` | Filter restaurants by query, cuisine, city, veg-only, price, rating, ETA, spice, category, open-only |
| `get_menu` | Dish list for a restaurant with allergens, Jain/veg flags, `allowed_for_profile`, `blocked_reason` |
| `add_to_cart` | Add a dish (quantity 1–50); rejects allergen/diet/closed/conflict cases |
| `view_cart` | Items, subtotal, delivery fee, GST, total, ETA, over-limit flag |
| `preview_order` | Validate cart and issue a single-use confirmation id |
| `place_order` | Place with a valid confirmation id; optional `idempotency_key` and `confirm_over_limit` |
| `track_order` | Order status, timeline and `can_cancel` for the token's user |
| `cancel_order` | Cancel while `PLACED` or `ACCEPTED` |
| `list_orders` | Recent orders for the token's user |

Only the official MCP SDK client was smoke-tested against this server. Claude, ChatGPT, Cursor, Gemini and MCP Inspector use the same transport/config shape, but were not individually verified. Permissions and setup details are in [docs/MCP_GUIDE.md](docs/MCP_GUIDE.md).

## Security and business guardrails

- **AuthN/AuthZ**: session cookie is HttpOnly, SameSite=Lax, Secure in production; MCP bearer tokens are hashed at rest; every cart/order/confirmation/token query is scoped to the authenticated user; cross-user confirmation ids and orders return not-found/invalid.
- **Sessions**: logout calls the server to bump `session_version`, which revokes all web sessions for that user immediately, then clears the cookie. Password reset also bumps `session_version` and revokes all MCP tokens.
- **Ordering safety**: diet and allergen checks are enforced in `add_to_cart` and again in `preview_order`/`place_order`; missing allergen metadata is treated as unsafe; closed restaurants are rejected; totals are computed from DB prices; above ₹2,000 needs the extra confirmation flag; confirmation ids are single-use, expiring, user-bound and cart-bound; an edit after preview invalidates the preview.
- **Concurrency/idempotency**: duplicate placement with the same `idempotency_key` returns the existing order; a concurrent duplicate is resolved with `INSERT … ON CONFLICT DO NOTHING` inside the transaction, so one order is created and every caller gets it (tested on real PostgreSQL).
- **Transport/API**: security headers (X-Frame-Options DENY, nosniff, HSTS, Referrer-Policy, Permissions-Policy), strict JSON body size limits, Zod validation on all routes/tools, shared Postgres rate limiter on auth/eval/MCP/chat/place-order (fails closed), sanitized error messages, sanitized restaurant descriptions.
- **Test-only endpoints** `/api/test/otp` and `/api/test/expire-otp` are hard-disabled in deployed environments (`NODE_ENV=production`, any `VERCEL*` variable) unless an explicit local-only opt-in is set; production probes confirm they return `404`.

Details, residual risks and limitations: [SECURITY.md](SECURITY.md). Audit evidence: [docs/audits/AUDIT_FINAL_REPORT.md](docs/audits/AUDIT_FINAL_REPORT.md).

## Prerequisites

- Node.js 20 or newer (CI uses Node 20; local verification used Node 24)
- Optional: a PostgreSQL 14+ database (`DATABASE_URL`) for production-like runs and concurrency tests. Without it, the app uses embedded PGlite at `.data/pglite`.
- Optional for browser E2E: Playwright Chromium and its system libraries (`npx playwright install --with-deps chromium`).

## Install and run locally

```bash
git clone https://github.com/kartikkparik/twiggy-genie.git
cd twiggy-genie
npm ci
npm run dev
# open http://localhost:3000
```

No environment variables or accounts are needed locally: the app uses embedded PGlite at `.data/pglite` and auto-seeds 120 restaurants and 3,000 dishes on first connection. OTP codes are printed to the server console by the local mail driver. No LLM key is needed.

### Environment variables

Copy values from [.env.example](.env.example). The important ones:

| Variable | Required | Purpose |
|---|---|---|
| `DATABASE_URL` | Production | Postgres connection string (use a pooled transaction-mode endpoint or direct connection). Empty → embedded PGlite. |
| `PGLITE_PATH` | No | Embedded DB directory (default `.data/pglite`; `memory://` for throwaway runs). |
| `AUTO_SEED` | No | Seed dataset on first connection (default `true`). |
| `SESSION_SECRET` | Production | Session signing secret; must be non-default and >= 32 chars in production. |
| `SESSION_TTL_SECONDS` | No | Session TTL (default 7 days). |
| `BREVO_API_KEY` / `RESEND_API_KEY` + `MAIL_FROM` | Production (one driver) | Real email delivery for OTP and password reset. Console driver is refused in production. |
| `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL` | No | Optional OpenAI-compatible parser; without a key the deterministic agent runs. |
| `SIM_ACCEPT_SECONDS`, `SIM_PREP_SECONDS`, `SIM_OUT_SECONDS`, `SIM_DELIVER_SECONDS` | No | Order simulator timings (defaults 10/25/55/80 s). |
| `DELIVERY_FEE_INR`, `GST_RATE`, `CONFIRMATION_TTL_SECONDS` | No | Pricing and confirmation TTL (defaults 30, 0.05, 600). |
| `RATE_LIMIT_ENABLED` | No | Default `true`; only disable for local tests/evals. |

Production-only test switches (`E2E_TEST_MODE`, `ALLOW_CONSOLE_MAIL`) are documented in [SECURITY.md](SECURITY.md) and `.env.example`; they are used by CI and local E2E only.

### Database setup and migrations

There is no separate migration command. On first connection `src/db/index.ts` runs the idempotent schema creation from `src/db/schema.ts` and, when `AUTO_SEED=true`, seeds restaurants and dishes from `data/restaurants.json` and `data/dishes.json`. To seed a database explicitly: `DATABASE_URL=… npm run db:seed`. To verify real-PostgreSQL behaviour locally, point `DATABASE_URL` at any empty Postgres database; the schema and seed are created automatically.

## Commands

```bash
npm run dev            # dev server on :3000 (PGlite)
npm run typecheck      # tsc --noEmit
npm run lint           # ESLint
npm test               # Vitest (PGlite by default; real PG when DATABASE_URL is set)
npm run build          # production build
npm run start          # serve production build on :3000
npm run eval           # 40 scripted intents in-process (writes evals/results/latest.json)
npm run http:smoke     # HTTP auth/chat checks against a running server (BASE_URL)
npm run mcp:smoke      # MCP SDK client checks against a running server (BASE_URL)
npm run db:seed        # seed restaurants/dishes into DATABASE_URL
```

## Testing

Latest verification on `main` (2026-12-27, Node 24, PGlite):

| Check | Result |
|---|---|
| `npm run typecheck` | Pass, 0 errors |
| `npm run lint` | Pass, 0 errors, 57 warnings (all `no-explicit-any` in tests and smoke scripts) |
| `npm audit` / `npm audit --omit=dev` | 0 vulnerabilities / 0 vulnerabilities |
| `npm test` (PGlite, no `DATABASE_URL`) | 154 passed, 16 skipped (170 total) |
| `npm test` with `DATABASE_URL` (real PostgreSQL 16) | passed in CI `verify` job (latest run on `main`) |
| `npm run build` | Pass |
| Playwright `npx playwright test` (real UI + backend) | 38 passed in CI `e2e` job (latest run on `main`) |
| `npm run eval` | 40/40 intents, 0 constraint violations, 3.05 avg tool calls, 52 ms avg, 0 LLM tokens, $0 cost |
| `npm run http:smoke` (local server) | all checks passed |
| `npm run mcp:smoke` (local server, official SDK client) | 35 passed, 1 skipped (expired-confirmation case needs a short-TTL server) |

Notes:

- PGlite skips only the suites that require real PostgreSQL (`tests/concurrency.test.ts`, `tests/rate-limit-abuse.test.ts`, and one auth concurrency case). Those run with `DATABASE_URL`, and in the CI `verify` job against a Postgres 16 service container.
- **Browser E2E**: 38 scenarios in `tests/e2e/browser.spec.ts` — signup/login/OTP, logout and server-side session revocation (copied cookie rejected), profile, diet/allergens, discovery, menu, cart, preview/decline/place, tracking, cancel, cross-user isolation, mobile + responsive widths with no horizontal overflow, keyboard send, dialog focus trap/Escape/focus restore, Generate token ownership, reorder, error recovery, network interception. Only the two failure-recovery scenarios and the chat-error scenario use request interception.
- Real-PostgreSQL tests are mandatory for concurrency/idempotency, rate-limit abuse and the transaction-ordering cases; they are not emulated on PGlite.
- Production checks performed during the audit were read-only (no orders, no user creation, no token creation): `GET /` 200 with security headers, `/api/auth/me` and `/api/orders` 401, `POST /mcp` without auth 401 JSON-RPC `-32001`, `GET /mcp` 405, `/api/test/otp` and `/api/test/expire-otp` 404, invalid eval-token budget 400.

See [docs/TESTING.md](docs/TESTING.md) for the browser scenario list and CI job description.

## Eval results

`npm run eval` runs all 40 sample intents from `data/intents.json` end to end through the real agent, tools, guardrails and database. Each intent gets a fresh user, and the scripted user says "yes" only after a preview. The checks are diet, allergens, budget, ETA, confirmation before ordering, the ₹2,000 re-confirmation, clarification, refusal with alternatives, prompt-injection resistance and per-user safety.

Latest run on 2026-12-27 (Node 24, PGlite):

| Metric | Result |
|---|---|
| Intents passed | 40 / 40 (100%) |
| Constraint violations | 0 |
| Average tool calls per intent | 3.05 |
| Average latency per intent | 52 ms |
| LLM tokens / cost | 0 tokens / $0 |

Cost is $0 because the deployed agent is deterministic and the app runs on free hosting (Vercel Hobby + Neon free tier); no paid API is called. The same script can run against the live URL: `BASE_URL=https://twiggy-genie-opal-three.vercel.app npm run eval`. Running `npm run eval` writes the raw results to `evals/results/latest.json` (generated file, not committed).

This is a deterministic sample of 40 scripted intents, not proof of open-ended reliability.

## Build and deploy

`npm run build` produces the production bundle; `npm run start` serves it. Production deployment (Vercel Hobby + Neon free tier) is documented in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md): set `DATABASE_URL`, `SESSION_SECRET`, `AUTO_SEED`, `RATE_LIMIT_ENABLED`, one mail driver plus `MAIL_FROM` in Vercel, deploy with `npx vercel --prod` or the GitHub integration, then run `BASE_URL=… npm run http:smoke` and `BASE_URL=… npm run mcp:smoke`. CI (`.github/workflows/ci.yml`) runs verify (typecheck, lint, audit, PGlite tests, real-Postgres tests with a Postgres 16 service container, build) and browser E2E on pushes and pull requests.

## Project structure

```
app/                 Next.js App Router pages, API routes and /mcp route
  api/auth/*         signup, verify, resend, login, logout, me, forgot/reset password, MCP tokens
  api/chat/          SSE chat endpoint (agent)
  api/orders/        list and cancel orders
  api/eval/token     public judge token endpoint (rate-limited)
  api/test/*         local-only OTP helpers (disabled when deployed)
components/          Genie web UI (AuthScreen, Dashboard, ChatWorkspace, CartPanel, OrdersPanel, ProfileModal, …)
src/agent/           deterministic NLU, optional LLM parser, agent loop
src/auth/            JWT sessions, password hashing, request auth helpers
src/core/            tools.ts + commerce logic: search, cart, confirmations, orders, simulator, users, verifications
src/db/              pg/PGlite connection, schema, seed
src/lib/             config, guardrails, errors, http helpers, money, rate limiter, email, cities
src/mcp/             MCP server (9 tools, auth, transport)
data/                restaurants, dishes, intents dataset
tests/                Vitest suites + tests/e2e/browser.spec.ts
scripts/             eval, smoke scripts, seed
docs/                architecture, testing, MCP guide, demo, interview, submission, compliance, audits
```

## Limitations and constraints

- Carts hold one restaurant at a time; switching restaurants is explicit.
- Order-status simulation runs in seconds (about 80 s from placed to delivered) for a fast demo, while displayed ETA is a realistic prep + travel estimate.
- Natural-language understanding is deterministic by default; unusual phrasing outside the rule vocabulary may need the optional LLM parser. Guardrails and confirmation apply either way.
- Allergen safety is best-effort based on dataset metadata and is not medical-grade.
- Rate limiting depends on shared Postgres storage; sensitive endpoints fail closed if it is unavailable.
- Group orders, shared carts and weather-based suggestions are not implemented.
- Third-party MCP clients other than the official SDK client were not individually tested.
- No LLM key is set in production: the deployed agent is deterministic.

## Incident response

- **Leaked web session cookie** — call `POST /api/auth/logout` (or password reset) for that account; `session_version` is bumped and all existing web sessions for the user stop working. Rotating `SESSION_SECRET` invalidates every session globally (users must log in again).
- **Leaked MCP token** — revoke it with `DELETE /api/auth/tokens/<id>` while signed in as that user, or reset the password (revokes all API tokens for the user). Tokens are stored hashed, so a database read does not expose usable tokens.
- **Leaked service keys** (`SESSION_SECRET`, `LLM_API_KEY`, `BREVO_API_KEY`, `RESEND_API_KEY`, database password) — rotate them in Vercel project environment variables and redeploy; rotate the Neon password/connection string.
- **Abuse** — rate limits are shared in Postgres; revoke tokens or disable `POST /api/eval/token` by rotating the deployment if judge token creation is abused.

## Contact

Kartik Pareek — <kartikkparik@gmail.com>. Report security issues privately; do not open public issues for vulnerabilities (see [SECURITY.md](SECURITY.md)).