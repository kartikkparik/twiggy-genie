# Round 2 compliance check

India AI Open 2026, Round 2, AI Engineer · Build. This page maps the original Round 2 brief to what is in the repository, and gives the evidence for each line.

Checked on `main` on 27 December 2026, against the code, the dataset files and a live production run. A line marked Verified was seen in this repository or in a live response, not copied from an older report.

## Dataset

| Brief | Where | Evidence | Status |
|---|---|---|---|
| Organizer dataset `twiggy_genie_v1`: 120 restaurants, 3,000 dishes, 6 cities, 40 sample intents, JSON and CSV, real fields | `data/` | 120 restaurants, 3,000 dishes, 40 intents counted from the files; ids R001–R120 and D0001–D3000; cities Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune | Verified |
| Organizer README kept as given | `data/README.md` | Unchanged text, including the prompt-injection heads-up and the "keep the ids" note | Verified |

## Required contract

| Brief | Where | Evidence | Status |
|---|---|---|---|
| `POST /api/eval/token` with `{diet, allergens, city, budget}` creates a fresh user and returns `{"token": "..."}` | `app/api/eval/token/route.ts` | Live call returns `token`, `user_id`, `profile`; rate-limited; invalid budget gives 400 | Verified |
| That token works as the MCP bearer token | `src/auth/` + `app/mcp/route.ts` | MCP smoke with the official SDK client; live `POST /mcp` without a token returns 401 JSON-RPC `-32001` | Verified |
| README explains how to get a test token | `README.md` → MCP integration | Exact `curl` shown, plus the client config shape | Verified |
| 8 required tools with typed schemas | `src/core/tools.ts` | `search_restaurants`, `get_menu`, `add_to_cart`, `view_cart`, `preview_order`, `place_order`, `track_order`, `cancel_order` (plus `list_orders`), Zod input and output schemas | Verified |

## M1 to M6

| Brief | Where | Evidence | Status |
|---|---|---|---|
| M1 Sign up, log in, profile with address, diet, allergens, budget; every cart and order belongs to one user | `app/api/auth/*`, `src/core/users.ts` | `tests/auth.test.ts`, `tests/tools.test.ts`, browser E2E; per-user isolation on every query | Verified |
| M2 Search with filters, menus, carts, order lifecycle, simulator, closed restaurants refuse orders | `src/core/search.ts`, `cart.ts`, `orders.ts`, `simulator.ts` | `tests/tools.test.ts`; lifecycle PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED in `simulator.ts` | Verified |
| M2 ETA = prep time + distance-based travel | `src/core/search.ts` (`dishEta`, `travelMinutes`) | Formula in code; covered by `tests/tools.test.ts` | Verified |
| M3 Remote MCP over Streamable HTTP, per-user auth, typed schemas, real client | `src/mcp/server.ts`, `app/mcp/route.ts` | `scripts/mcp-smoke.ts` with the official MCP SDK client (35 passed, 1 skipped); live 401 without a token | Verified |
| M3 `place_order` never succeeds without an unexpired confirmation id | `src/core/orders.ts` | Single-use `cf_…` id, 10-minute TTL, bound to user and cart hash; tested in `tests/tools.test.ts` and concurrency tests on real PostgreSQL | Verified |
| M4 Natural-language ordering, multi-turn, one clarifying question, preview then yes | `src/agent/index.ts`, `nlu.ts` | `tests/agent.test.ts`, 40-intent eval, browser E2E | Verified |
| M4 Missing dish or restaurant: plain "not on the menu" reply with real safe alternatives, then a "yes" adds the suggestion and reaches preview | `src/agent/index.ts` | `tests/agent.test.ts` (poha, pizza, unknown restaurant, yes follow-up); live reply for "poha order karo", "pizza", "sushi order karo" | Verified |
| M5 Guardrails in code: allergens, diet, ₹2,000 limit, injected descriptions ignored | `src/lib/guardrails.ts`, `src/core/cart.ts`, `orders.ts` | `tests/guardrails.test.ts`, `tests/prompt-injection.test.ts`, `tests/tools.test.ts` | Verified |
| M6 Eval script runs at least 25 sample intents end to end | `scripts/eval.ts` | 40/40 passed, 0 constraint violations, 3.05 average tool calls, 47 ms average latency, 0 tokens, $0 | Verified |
| M6 Results in README | `README.md` → Eval results | Table with the metrics above | Verified |

## Good to have and bonus

| Brief | Where | Evidence | Status |
|---|---|---|---|
| G1 Streaming replies with a readable tool-call trace | `app/api/chat/route.ts`, UI | SSE events for tool calls, results, cart and text; visible in the web app | Verified |
| G2 Preference memory from past orders | `src/agent/index.ts` (`list_orders`), `nlu.ts` (`reorder …`) | Order history and reorder by restaurant name in chat | Verified |
| G3 Live order tracking pushed into chat | SSE + `track_order` + simulator | Tracking, cancel and reorder in chat; browser E2E | Verified |
| Bonus: Hinglish, voice input, responsive mobile layout | `src/agent/nlu.ts`, UI | E2E mobile and responsive checks; Hinglish phrasings in the agent tests | Verified |
| Bonus not built: group orders with a shared link, weather-based suggestions | — | Listed as not implemented in README limitations | Declared |

## Submission requirements

| Brief | Where | Evidence | Status |
|---|---|---|---|
| Public repo created after 21 Dec 2026 | GitHub | `kartikkparik/twiggy-genie`, created 2026-12-25, public | Verified |
| Live link that works without the user | Vercel | `https://twiggy-genie-opal-three.vercel.app` returns 200 on the sign-in page | Verified |
| README.md and ARCHITECTURE.md | repo root, `docs/ARCHITECTURE.md` | Both present and current | Verified |
| Tests and eval script | `tests/`, `scripts/` | 150 passed, 16 skipped locally; real PostgreSQL and 38 Playwright scenarios in CI | Verified |
| 3-line submission pitch | `docs/SUBMISSION.md` → 3-line submission pitch | Ready to paste into the portal | Verified |
| Free tools only, no paid API | whole stack | Vercel Hobby + Neon free tier; deterministic agent needs no LLM key; eval cost $0 | Verified |

## Known limits (stated, not hidden)

- The eval is a deterministic sample of 40 scripted intents, not proof of open-ended language coverage.
- Only the official MCP SDK client was smoke-tested. Claude, ChatGPT, Cursor, Gemini and MCP Inspector use the same transport and config shape but were not individually verified.
- The live link depends on the free Vercel and Neon accounts staying active until 31 January 2027.
- Allergen safety is best effort from the dataset metadata, not medical grade.
