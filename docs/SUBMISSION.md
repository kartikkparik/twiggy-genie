# Twiggy Genie — submission pack

Portal: <https://indiaaiopen.acciojob.com/aiopen/> (India AI Open 2026, Round 2, AI Engineer · Build)

Submission deadline: **Sunday 27 December 2026, 11:59 PM IST**. The live link and MCP endpoint should stay reachable until **31 January 2027**.

This file has ready-to-paste answers for the portal fields. Labels on the portal may differ slightly; match by meaning. Never paste a real token or secret into the portal, this file or the repository.

---

## Submission checklist

- [ ] Log in at <https://indiaaiopen.acciojob.com/aiopen/> and open the Round 2 AI Engineer (Build) form.
- [ ] Project name: **Twiggy Genie**
- [ ] Public repo URL: <https://github.com/kartikkparik/twiggy-genie> (confirm it opens in a private/incognito window).
- [ ] Live URL: <https://twiggy-genie-opal-three.vercel.app> (confirm the sign-in page loads with HTTP 200).
- [ ] Confirm the live MCP endpoint responds: `POST https://twiggy-genie-opal-three.vercel.app/mcp` without a token returns HTTP 401.
- [ ] Confirm the evaluator token contract works:

  ```bash
  curl -s -X POST https://twiggy-genie-opal-three.vercel.app/api/eval/token \
    -H 'Content-Type: application/json' \
    -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
  # returns {"token":"tgp_...","user_id":"eval_...","profile":{...}}
  ```

- [ ] Paste the pitch, description, tech summary and verified numbers below.
- [ ] No demo video is required. The walkthrough is a 15–20 minute AI interview about the code after submission: one attempt, camera and mic on. Use [INTERVIEW.md](INTERVIEW.md) to prepare and [DEMO.md](DEMO.md) as a manual test script.
- [ ] Keep the Vercel project (`kartikkparik/twiggy-genie`) and Neon free database active until 31 Jan 2027.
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
Twiggy Genie is a food-ordering agent for 6 Indian cities (120 restaurants, 3,000 dishes) that works inside Twiggy's own web chat and inside any MCP-capable assistant through a remote, per-user authenticated MCP server at /mcp.
It gets real constraints right — diet, allergens, budget, ETA, closed restaurants and a ₹2,000 re-confirmation limit — because every safety rule lives in server code, not only in a prompt, and no order can be placed without a server-side, single-use, expiring confirmation id created by preview_order.
It runs on free tools and free hosting, ships a deterministic fallback agent that needs no LLM key, and passes 40/40 scripted intents with 0 constraint violations in its eval.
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
| README | `https://github.com/kartikkparik/twiggy-genie/blob/main/README.md` |
| Manual test script | `https://github.com/kartikkparik/twiggy-genie/blob/main/docs/DEMO.md` |
| Interview preparation | `https://github.com/kartikkparik/twiggy-genie/blob/main/docs/INTERVIEW.md` |
| Architecture | `https://github.com/kartikkparik/twiggy-genie/blob/main/docs/ARCHITECTURE.md` |
| MCP guide | `https://github.com/kartikkparik/twiggy-genie/blob/main/docs/MCP_GUIDE.md` |

### Tech stack summary

```text
Next.js 15 App Router + React 19 + TypeScript 6 on Node.js. PostgreSQL via pg on Neon free tier in production; embedded PGlite (Postgres-compatible) locally and in unit tests, with auto-seed from the provided dataset (120 restaurants, 3,000 dishes). Official @modelcontextprotocol/sdk Streamable HTTP transport for the stateless remote MCP server (9 typed tools, Zod schemas). Auth: scrypt password hashing, jose HS256 HttpOnly SameSite=Lax session cookie with server-side session revocation on logout, per-user MCP tokens stored as SHA-256 hashes. Order-status simulator, SSE streaming chat with visible tool calls. Tests: Vitest on PGlite and real PostgreSQL, Playwright browser E2E, HTTP smoke, MCP smoke with the official MCP SDK client. Hosted free on Vercel Hobby + Neon; no paid services required.
```

### What is built

```text
- Commerce core and REST API: auth/profile, email OTP, restaurants and menus, single-restaurant carts, preview with confirmation id, orders, idempotent placement, order-status simulator, per-user isolation.
- Remote MCP server at /mcp: Streamable HTTP, bearer token per user, 9 typed tools (search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order, list_orders) with input and output schemas and structured errors.
- Genie web app: streaming chat with visible tool activity, dish cards, order preview/confirm card, live cart panel, live order tracking with cancel and reorder, profile editor, Hinglish support, optional voice input, responsive mobile layout with bottom tabs.
- Missing-item handling: when a dish or a restaurant is not in the dataset, the agent says so plainly and lists real safe alternatives from the user's city; a following "yes" adds the suggested dish and moves to preview. This is generic for every missing item.
- Guardrails in code: allergen and diet blocking (unknown allergen data treated as unsafe), closed-restaurant blocking, extra confirmation above ₹2,000, single-use expiring server-side confirmation ids bound to user and cart, prompt-injection stripping from restaurant data, shared Postgres rate limiting, security headers.
- Evals and tests: 40 scripted intents end to end, Vitest on PGlite and real PostgreSQL (concurrency/idempotency included), 38 Playwright browser scenarios, HTTP smoke, MCP smoke with the official MCP SDK client.
```

### Verified numbers

Verified on `main` on 27 December 2026 (Node 24, PGlite locally, real PostgreSQL 16 and Chromium in CI):

```text
- TypeScript: npm run typecheck passes, 0 errors.
- Lint: npm run lint passes, 0 errors, 57 warnings (all no-explicit-any in tests and smoke scripts).
- Dependency audit: npm audit and npm audit --omit=dev report 0 vulnerabilities.
- Unit/integration tests (Vitest, in-memory PGlite): 154 passed, 16 skipped, 170 total (13 files passed, 2 skipped; the skipped suites require real PostgreSQL).
- Unit/integration tests (Vitest, real PostgreSQL 16): passed in the CI verify job on main, includes concurrent idempotency, duplicate placement, rate-limit abuse and cross-user isolation.
- Production build: npm run build passes.
- Browser E2E (Playwright, real UI + real backend): 38 passed in the CI e2e job on main.
- MCP smoke with the official SDK client (local server): 35 checks passed, 1 skipped (expired-confirmation case needs a short-TTL server).
- HTTP smoke (local server): all auth, chat, cart, order and isolation checks passed.
- Eval (in-process, 40 scripted intents): 40/40 passed, 0 constraint violations, 3.05 average tool calls per intent, 52 ms average latency, 0 LLM tokens, $0 cost.
- Production read-only probes: GET / 200 with security headers; /api/auth/me and /api/orders 401; POST /mcp without auth 401 JSON-RPC -32001; GET /mcp 405; /api/test/otp and /api/test/expire-otp 404.
- Production deployment: state READY, built from `main`, served on twiggy-genie-opal-three.vercel.app (checked through the Vercel API).
```

MCP compatibility: the MCP server was exercised with the official `@modelcontextprotocol/sdk` client (local HTTP smoke: initialize, tool discovery, schemas, all 9 tools, auth failures, invalid input, error responses, cross-user isolation, repeated calls). Claude, ChatGPT, Cursor, Gemini and MCP Inspector were not individually tested.

The eval result is a deterministic evaluation of 40 scripted intents, not a guarantee of 100% open-ended natural-language reliability.

### Eval highlight (optional extra field)

```text
The eval runs the 40 intents from data/intents.json end to end through the real agent, tools, guardrails and database (fresh user per intent; the scripted user says yes only after a preview). It checks diet, allergens, budget, confirmation before ordering, above-₹2,000 re-confirmation, clarification, refusal with alternatives, prompt-injection resistance and per-user safety. The same checks can run against the live URL with BASE_URL set.
```

### How to run locally

```bash
git clone https://github.com/kartikkparik/twiggy-genie.git
cd twiggy-genie
npm ci
npm run dev
# open http://localhost:3000
```

No environment variables or accounts are needed locally: the app uses embedded PGlite at `.data/pglite` and seeds itself from `data/` on first start (120 restaurants, 3,000 dishes). No LLM key is needed; the deterministic agent handles search, cart edits, clarification, preview and confirmation. Optional production settings are in `.env.example`.

```bash
npm run typecheck                  # TypeScript, 0 errors
npm test                           # Vitest on PGlite (real-Postgres suites skip)
npm run build && npm run start     # production build on http://localhost:3000
npm run eval                       # 40/40 intents in-process
BASE_URL=http://localhost:3000 npm run mcp:smoke    # real MCP SDK client
BASE_URL=http://localhost:3000 npm run http:smoke   # auth + chat SSE checks
```

Real PostgreSQL (recommended before release; required for concurrency/idempotency tests):

```bash
DATABASE_URL=postgres://postgres@127.0.0.1:5432/twiggy_test npm test
```

Browser E2E needs a built server and a dedicated test database; commands are in [TESTING.md](TESTING.md) and the root [README.md](../README.md#testing).

### MCP connection details

```text
URL: https://twiggy-genie-opal-three.vercel.app/mcp
Transport: Streamable HTTP (stateless, JSON responses)
Auth header: Authorization: Bearer <token>

Get a fresh test token:
curl -s -X POST https://twiggy-genie-opal-three.vercel.app/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
```

The response contains `{"token":"tgp_...","user_id":"eval_...","profile":{...}}`. Use the token as the bearer token for `/mcp`.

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

More detail and one example call per tool group: [MCP_GUIDE.md](MCP_GUIDE.md) and [DEMO.md](DEMO.md#connect-mcp-from-a-third-party-assistant).

### Hosting and cost

```text
Free tools only: Vercel Hobby (app, REST API and /mcp) + Neon free Postgres (pooled). No paid services and no paid APIs are required. The deterministic agent runs without any LLM key; an optional OpenAI-compatible LLM key can be added later only for parsing vocabulary gaps. Order-status simulation is derived on read, so no background worker or extra service is needed.
```

### Known limitations (use if the portal asks)

```text
- Carts hold one restaurant at a time; switching restaurants is explicit.
- The order simulator uses seconds (about 80 s placed to delivered) for a fast demo, while the displayed ETA is a realistic prep + travel estimate.
- Rate limiting is stored in shared Postgres and shared across instances; sensitive paths (auth, eval token, MCP, chat, place order) fail closed when storage is unavailable.
- Natural-language understanding is deterministic by default; unusual free-form phrasing outside the rule vocabulary may need the optional LLM parser. Guardrails and confirmation apply either way.
- Allergen safety is best-effort based on dataset metadata and is not medical-grade.
- Group orders with a shared link and weather-based suggestions are not implemented.
- Third-party MCP clients other than the official SDK client were not individually tested.
```

---

## Gaps and owner-only items

- **Portal submission itself is not done.** The actual form, any OTP/Google verification and the final Submit button need Kartik's account.
- **Portal may ask for fields not listed here**: team members, college/company, phone, resume/ID upload, or a declaration. Those need Kartik's personal details.
- **No demo video is expected.** The walkthrough is a 15–20 minute AI interview about the code (one attempt, camera and mic on). Practice with [INTERVIEW.md](INTERVIEW.md); [DEMO.md](DEMO.md) is a manual test script. The interview itself is not done yet.
- **Live link depends on the free accounts staying active** until 31 Jan 2027 (Vercel Hobby + Neon free).
- **Production environment variables** (mail driver, LLM key, `SESSION_SECRET`) are owner-managed in Vercel and cannot be read from the repository or from read-only HTTP probes.