# Twiggy Genie — AccioJob submission pack

Portal: <https://indiaaiopen.acciojob.com/aiopen/> (India AI Open 2026, Round 2, AI Engineer · Build)

Submission window: on or before **Sunday 27 December 2026, 11:59 PM IST**. The live link and MCP endpoint must stay reachable until **31 January 2027**.

This file has ready-to-paste answers for every field the portal is likely to ask. Field labels may differ slightly on the portal; match by meaning. Do not paste any real token or secret into the portal, this file or the repository.

---

## Submission checklist

- [ ] Log in at <https://indiaaiopen.acciojob.com/aiopen/> and open the Round 2 AI Engineer (Build) submission form.
- [ ] Project name: **Twiggy Genie**
- [ ] Public repo URL: <https://github.com/kartikkparik/twiggy-genie> (confirm it opens in a private/incognito window).
- [ ] Live URL: <https://twiggy-genie-opal-three.vercel.app> (open it and confirm the sign-in page loads with HTTP 200).
- [ ] Confirm the live MCP endpoint responds: `POST https://twiggy-genie-opal-three.vercel.app/mcp` without a token returns HTTP 401.
- [ ] Confirm the evaluator token contract works:

  ```bash
  curl -s -X POST https://twiggy-genie-opal-three.vercel.app/api/eval/token \
    -H 'Content-Type: application/json' \
    -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
  # returns {"token":"tgp_...","user_id":"eval_...","profile":{...}}
  ```

- [ ] Paste the 3-line pitch (below).
- [ ] Paste the short description, tech summary, verified test numbers and local run steps (below).
- [ ] No demo video is required. The walkthrough is a 15–20 minute AI interview about the code after submission: one attempt, camera and mic on. Prepare with [INTERVIEW.md](INTERVIEW.md) and use [DEMO.md](DEMO.md) as a manual test script.
- [ ] Keep the Vercel project (`kartikkparik/twiggy-genie`) and Neon free database active until 31 Jan 2027 (no card is needed on either free tier).
- [ ] Submit before the deadline and save or screenshot the confirmation page.

---

## Ready-to-paste fields

### Project name

```text
Twiggy Genie
```

### One-line pitch

```text
Order food from any AI assistant, over MCP.
```

### 3-line submission pitch

```text
Twiggy Genie is a food delivery agent for 6 Indian cities (120 restaurants, 3,000 dishes) that works inside Twiggy's own chat and inside any MCP-capable assistant (Claude, ChatGPT, Cursor, Gemini) through a remote, per-user authenticated MCP server.
It gets real constraints right — diet, allergens, budget, ETA, closed restaurants and a ₹2,000 re-confirmation limit — because every safety rule lives in code, not only in a prompt, and no order can be placed without a server-side, single-use, expiring confirmation id created by preview_order.
It runs 100% on free tools and free hosting, ships a deterministic fallback agent that needs no LLM key, and passes 40/40 sample intents with 0 constraint violations in its eval.
```

### What it does (2–3 sentences)

```text
Twiggy Genie is a food-ordering agent that works in Twiggy's own web chat and in any MCP-capable AI assistant through a remote MCP server at /mcp. It turns natural-language requests into safe carts and orders: it searches menus, checks diet, allergens, budget and ETA, previews the order and only places it after a server-side, single-use confirmation id is confirmed. All safety rules — allergen and diet blocking, closed restaurants, extra confirmation above ₹2,000, prompt-injection stripping and per-user isolation — are enforced in code, and a deterministic agent handles every flow without an LLM key.
```

### Project links

| Field | Value |
|---|---|
| Repository URL | `https://github.com/kartikkparik/twiggy-genie` |
| Live app URL | `https://twiggy-genie-opal-three.vercel.app` |
| MCP server URL | `https://twiggy-genie-opal-three.vercel.app/mcp` |
| Manual test script | `https://github.com/kartikkparik/twiggy-genie/blob/main/DEMO.md` |
| Interview preparation | `https://github.com/kartikkparik/twiggy-genie/blob/main/INTERVIEW.md` |
| Architecture | `https://github.com/kartikkparik/twiggy-genie/blob/main/ARCHITECTURE.md` |
| README | `https://github.com/kartikkparik/twiggy-genie/blob/main/README.md` |

### Tech stack summary

```text
Next.js 15 App Router + React 19 + TypeScript 6 on Node.js. Postgres via pg on Neon free tier in production; embedded PGlite (Postgres-compatible) locally and in tests with auto-seed from the provided dataset (120 restaurants, 3,000 dishes). Official @modelcontextprotocol/sdk Streamable HTTP transport for the stateless remote MCP server (9 typed tools, Zod schemas). Auth: scrypt password hashing, jose HS256 HttpOnly session cookie, per-user MCP tokens stored as SHA-256 hashes. Order-status simulator, SSE streaming chat with visible tool calls. Tests and evals: Vitest, tsx scripts, real MCP SDK client smoke test. Hosted free on Vercel Hobby + Neon; no paid services or keys.
```

### What is built

```text
- Commerce core and REST API: auth/profile, restaurants and menus, carts, preview with confirmation id, orders, idempotent placement, order-status simulator, per-user isolation.
- Remote MCP server at /mcp: Streamable HTTP, bearer token per user, 9 typed tools (search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order, list_orders) with input and output schemas.
- Genie web app: streaming chat, visible tool calls, live cart panel, live order tracking, profile editor, Hinglish support, optional voice input; deterministic agent with optional OpenAI-compatible LLM parsing (not needed for the deployed app).
- Guardrails in code: allergen and diet blocking, closed-restaurant blocking, extra confirmation above ₹2,000, single-use expiring server-side confirmation ids bound to user and cart, prompt-injection stripping from restaurant data, rate limiting, CORS and security headers.
- Evals and tests: 40 sample intents end to end (in-process and live HTTP modes), 128/13 Vitest tests (141 total; 141/0 on real Postgres), HTTP smoke, MCP smoke with the official SDK client, short-TTL local expiry check.
```

### Verified numbers

```text
- Unit and integration tests: PGlite (no DATABASE_URL) 128 passed, 13 skipped (141 total); real Postgres (CI) 141 passed, 0 skipped. Vitest.
- Eval intents: 40/40 passed, 0 constraint violations, 3.05 average tool calls per intent, 0 LLM tokens, $0 cost. Local in-process latency ~110–120 ms per intent (last run 118 ms); live HTTP eval 0.9–2.3 s per intent including network and serverless time.
- MCP smoke live: 35 passed, 0 failed, 1 skipped (expiry check needs a short confirmation TTL; covered by the local short-TTL run below).
- MCP smoke against a local server with CONFIRMATION_TTL_SECONDS=3: 36 passed, 0 failed, 0 skipped, including "expired confirmation id is rejected".
- HTTP smoke (local): 32 passed, 0 failed (signup/OTP, login, sessions, profile, chat SSE, preview-before-order, placement, tracking, cancel, isolation, security headers).
- Live HTTP smoke (production): passed (fresh signup + OTP, demo login, cart/preview/place over GBP2,000, track, cancel, isolation).
- Lint: 0 errors, 67 warnings. Next.js production build passes; typecheck passes (0 errors).
- Production dependency audit: 0 vulnerabilities (`npm audit --omit=dev`).
```

### Eval highlight (optional extra field)

```text
The eval runs the 40 intents from data/intents.json end to end through the real agent, tools, guardrails and database (fresh user per intent; the scripted user says yes only after a preview). It checks diet, allergens, budget, confirmation before ordering, above-₹2,000 re-confirmation, clarification, refusal with alternatives, prompt-injection resistance and per-user safety. The first run scored 33/40; fixing realistic ETA speed, honest fallback when a city lacks a category and refusal with safe alternatives raised it to 40/40 with 0 violations. The same checks run against the live URL with BASE_URL set.
```

### How to run locally

```bash
git clone https://github.com/kartikkparik/twiggy-genie.git
cd twiggy-genie
npm install
npm run dev
# open http://localhost:3000
```

No environment variables or accounts are needed locally: the app uses embedded PGlite at `.data/pglite` and seeds itself from `data/` on first start (120 restaurants, 3,000 dishes). No LLM key is needed; the deterministic agent handles search, cart edits, clarification, preview and confirmation. Optional production settings are in `.env.example`.

```bash
npm run typecheck                  # TypeScript, 0 errors
npm test                           # 128 passed, 13 skipped (PGlite); 141 passed on real Postgres
npm run build && npm run start     # production build on http://localhost:3000
npm run eval                       # 40/40 intents in-process
BASE_URL=http://localhost:3000 npm run mcp:smoke    # real MCP SDK client
BASE_URL=http://localhost:3000 npm run http:smoke   # auth + chat SSE checks
BASE_URL=https://twiggy-genie-opal-three.vercel.app npm run eval   # same 40 intents against live HTTP API
```

Confirm the expiry check locally (needs a short TTL server):

```bash
CONFIRMATION_TTL_SECONDS=3 PGLITE_PATH=memory:// npx next start -p 3100 &
BASE_URL=http://localhost:3100 SMOKE_EXPIRY_WAIT_SECONDS=3.5 npm run mcp:smoke   # 36 passed, 0 skipped
```

### MCP connection details

```text
URL: https://twiggy-genie-opal-three.vercel.app/mcp
Transport: Streamable HTTP (stateless, JSON responses)
Auth header: Authorization: Bearer <token>

Get a fresh test token:
curl -s -X POST https://twiggy-genie-opal-three.vercel.app/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'

The response contains {"token":"tgp_...","user_id":"eval_...","profile":{...}}. Use the token as the bearer token for /mcp.
```

Client config shape (MCP Inspector, Cursor or any remote Streamable HTTP client):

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

More detail and one example call per tool group: [DEMO.md](DEMO.md#connect-mcp-from-a-third-party-assistant).

### Hosting and cost

```text
Free tools only: Vercel Hobby (app, REST API and /mcp) + Neon free Postgres (pooled, us-east-1). No paid services, no paid APIs and no card are used. No LLM key is set in production; the deterministic agent runs, and an optional OpenAI-compatible LLM key can be added later only for parsing vocabulary gaps. Order-status simulation is derived on read, so no background worker or extra service is needed.
```

### Known limitations (use if the portal asks)

```text
- Carts hold one restaurant at a time; switching restaurants is explicit.
- The order simulator uses seconds (about 80 s from placed to delivered) for a fast demo, while the displayed ETA is a realistic prep + travel estimate.
- Rate limiting is stored in shared Postgres and shared across instances; sensitive paths (auth, eval token, MCP, chat, place order) fail closed when storage is unavailable.
- Natural-language understanding is deterministic by default; unusual free-form phrasing outside the rule vocabulary may need the optional LLM parser. Guardrails and confirmation apply either way.
- Group orders with a shared link and weather-based suggestions are not implemented.
```

---

## Gaps and things I could not fill

- **Portal submission itself is not done.** I cannot log in to <https://indiaaiopen.acciojob.com/aiopen/>; the actual field names, any OTP/Google verification and the final Submit button need Kartik's account.
- **Portal may ask for fields not listed here**: team members, college/company, phone, resume/ID upload, or a declaration. Those need Kartik's personal details.
- **No demo video is expected.** The walkthrough is a 15–20 minute AI interview about the code after submission (one attempt, camera and mic on). Prepare with [INTERVIEW.md](INTERVIEW.md); [DEMO.md](DEMO.md) is a manual test script. The interview itself is not done yet.
- **Interview docs branch is not merged.** [INTERVIEW.md](INTERVIEW.md) lives on branch `docs/interview`; links in this file use `main` paths and start working after that branch is merged (branch URL: `https://github.com/kartikkparik/twiggy-genie/blob/docs/interview/INTERVIEW.md`).
- **Live link depends on the free accounts staying active** until 31 Jan 2027 (Vercel Hobby + Neon free). No paid plan or card is used.
- **No LLM key is deployed.** The deployed agent is deterministic; optional LLM parsing is supported in code but not enabled on the live URL.
