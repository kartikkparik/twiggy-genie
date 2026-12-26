# Twiggy Genie â€” AI interview preparation

This is for the 15â€“20 minute AI interview after submission. There is one attempt, with camera and mic on. The interviewer will ask about the code, so this file keeps every answer tied to real files and real checks.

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
| `app/page.tsx` | The whole web app screen: sign-up and log-in form, Genie chat, tool chips, cart panel, orders panel and profile editor. It calls `/api/*` with `fetch`. |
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
| `src/lib/config.ts`, `money.ts`, `errors.ts`, `http.ts`, `rate-limit.ts`, `cities.ts` | Environment settings; totals (â‚¹30 delivery + 5% GST); `ToolError` codes; shared API error responses and `tooManyRequests`; shared Postgres fixed-window rate limiter; city centres and haversine distance. |
| `scripts/eval.ts` | Runs the 40 intents from `data/intents.json` end to end. In-process ÖX§zÍùÛÎ…ªìrëS…ëh¢V¥­æÊ¶§NŠŞiÛazjŞiÛh¢Z.¶›­‰ÛÄƒ˜Xğrø•Û-v‹­¡÷ìzŞ¹ëÂ
I^
X—5ö÷Væ
IÎ
Kî
H.
I¢Â
IN
K6'G6ò6'Eö—FV×6
Iş
X~
JÎ
K"
Jî
X~
H"
K.
Kş
In
Kî
H‚
K
X¾
JN
X
K
X
Z@£bâ¢®
J®
XŞ
K
X
K^
XŞ
Jş
X"
IN
K
I^
J
XŞ
J¾
K
XŞ
Jî
X~
Kn
J‚
Hn
H
J
X¢¢¢
Hş
IÎ
X~
H.
Iò&Wf–WtæD6²‚–
I®
K.
Kî
JN
Kâ
K
Xƒ¢&Wf–Wuö÷&FW&
Iş
X.
K"(i"&Wf–Wt÷&FW&†7&2ö6÷&Rö÷&FW'2çG6’(i"7&VFT6öæf—&ÖF–öæ†7&2ö6÷&Rö6öæf—&ÖF–öç2çG6’6öæf—&ÖF–öç6
Iş
X~
I^
XŞ
K
XŞ
Iò
Jî
X~
H"6eòââæ
Hn
H
J
X
K
X~
KR
I^
K
JN
Kâ
K
X‚ƒ
Jî
Kş
J
Iò
I^
X
K
Jî
JòŞ
K
X
Jî
Kâ
ZB
Hş
IÎ
X~
H.
Iò6öçfW'6F–öç2ç7FFV
Jî
X~
H"VæF–æv
IN
Kv—F–ærÒv6öæf—&Òv
K
In
JN
Kâ
K
X‚Â
J®
XŞ
K
X
K^
XŞ
Jş
X"
Jn
Kş
In
Kî
JN
Kâ
K
X‚Â
IN
KFöæV
H~
K^
X~
H.
Iò
JŞ
X~
IÎ
JN
Kâ
K
X
ZB54R
K
Xr
Iş
X~
I^
XŞ
K
XŞ
Iò
IN
K
Iş
X.
K"
I®
Kş
J®
XŞ
K‚T’
J®
K
Jn
Kş
In
JN
Xr
K
X
H.
Z@£râ¢®
Jş
X.
IÎ
KÎ
K'–W2"
K.
Kş
In
Kî
Hƒ¢¢¢Æ6T÷&FW&
I^
J
XŞ
J¾
K
XŞ
Jî
X~
Kn
J‚
Hn
H
J
X
IÎ
Kî
H.
I®
JN
Kâ
K
Xƒ¢vWD6öæf—&ÖF–öæÂ
Jş
X.
IÎ
KÎ
KÂW6VEöFÂW‡—&W5öFÂ
J¾
Kş
KvWD6'Ef–Wv
IN
K6'D†6†
K
Xr
I^
Kî
K
XŞ
Iò
IN
K
Iş
X¾
Iş
K"
I^
Kâ
Jî
Kş
K.
Kî
J
ZB
J¾
Kş
K
K^
K’UDDR6öæf—&ÖF–öç24UBW6VEöBÒæ÷r‚’ââæ
K
Xr
Hn
H
J
X
Hş
IR
JÎ
Kî
K
I^
Xr
K.
Kş
Hò
I^
XŞ
K.
X~
Jâ
I^
K
JN
Kâ
K
X‚Â÷&FW'6
Iş
X~
JÎ
K"
Jî
X~
H"÷&Eòââæ
J®
H.
I^
XŞ
JN
Kò
IN
K÷&FW%öWfVçG6
Jî
X~
H"Ä4TF
H~
K^
X~
H.
Iò
J
Kî
K.
JN
Kâ
K
X‚Â6ÆV$6'F
I®
K.
Kî
JN
Kâ
K
X‚
IN
K'V–ÆD÷&FW%f–Wv
K.
XÎ
Iş
Kî
JN
Kâ
K
X
Z@£’â¢®
IÎ
K^
Kî
JÂ
IN
K÷&FW'2
J®
X
J
K#¢¢¢
Hş
IÎ
X~
H.
IòÆ6VEö÷&FW&
J¾
XŞ
K.
X
Ir
I^
Xr
K
Kî
JR$÷&FW"Æ6VB"
I^
K
JN
Kâ
K
X
ZBT’÷&FW&
H~
K^
X~
H.
Iò
J®
Kî
I^
KfWF6„÷&FW'2‚–
K
XrtUBö’ö÷&FW'6
Jî
H
I~
Kî
JN
Kâ
K
X
ZBÆ—7D÷&FW'6(i"7–æ4÷&FW%7FGW6†7&2ö6÷&R÷6–×VÆF÷"çG6’
K
Jî
Jò
I^
Xr
K
Kş
K
Kî
JÂ
K
Xr
K
XŞ
Iş
X~
Iş
K‚
JÎ
Jn
K.
JN
Kâ
K
X‚Â
IN
K÷&FW'2
J®
X
J
K"
K
KB
K
X~
I^
H.
J
Jî
X~
H"
H^
J®
J
X~
Iò
K
X¾
JN
Kâ
K
X
Z@