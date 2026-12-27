# Round 2 compliance check

Checked against the real repository on 27 December 2026 at main commit `a9686f166afb7410c5d1ae2dece20c92afbaf1a1`. Docs only; no behaviour or code changes.

| Item | Evidence | Status |
|---|---|---|
| Dataset: 120 restaurants R001–R120, 3,000 dishes D0001–D3000, 6 cities, 40 intents, JSON and CSV | `data/restaurants.json`, `data/dishes.json`, `data/intents.json`, `data/README.md` | Verified |
| Dataset README is the organizer text, unchanged | `data/README.md` | Verified |
| `POST /api/eval/token` takes `{diet, allergens, city, budget}` and returns `{"token": "..."}` | `app/api/eval/token/route.ts`, `src/core/users.ts` | Verified |
| Token works as the MCP bearer token at `/mcp` | `src/mcp/server.ts`, `src/auth/*` | Verified |
| README explains how to get a test token with exact curl | `README.md` (MCP integration) | Verified |
| 8 required tools exist with typed schemas: search_restaurants, get_menu, add_to_cart, view_cart, preview_order, place_order, track_order, cancel_order (plus list_orders) | `src/core/tools.ts` (`TOOL_SPECS`) | Verified |
| M1 auth and profile | `app/api/auth/*`, `src/core/users.ts`, `src/core/verifications.ts` | Verified |
| M2 commerce API: filters, ETA = prep + travel, lifecycle PLACED→ACCEPTED→PREPARING→OUT_FOR_DELIVERY→DELIVERED, closed restaurants refuse orders | `src/core/search.ts`, `src/core/cart.ts`, `src/core/orders.ts`, `src/core/simulator.ts` | Verified |
| M3 MCP: per-user auth, typed schemas, real client tested | `app/mcp/route.ts`, `scripts/mcp-smoke.ts` | Verified |
| M4 agent: multi-turn, one clarifying question, preview then yes | `src/agent/index.ts`, `src/agent/nlu.ts`, `tests/agent.test.ts` | Verified |
| M5 guardrails in code: allergen, diet, ₹2,000, injected restaurant descriptions ignored | `src/lib/guardrails.ts`, `src/core/tools.ts`, `tests/prompt-injection.test.ts` | Verified |
| M6 eval script with at least 25 sample intents and results in README | `scripts/eval.ts`, `data/intents.json`, `README.md` | Verified |
| G1 streaming plus tool-call trace | `/api/chat` SSE, `AgentEvent` in `src/agent/index.ts` | Verified |
| G2 preference memory | `loadPreference()` in `src/agent/index.ts` | Verified |
| G3 live tracking in chat | `track_order` and `list_orders` handling in `src/agent/index.ts` | Verified |
| Bonus extensions (group carts, weather suggestions) | Listed as not implemented in `README.md` limitations | Not claimed |
| Submission requirements: public repo, live link, README.md and ARCHITECTURE.md, tests and eval script, 3-line pitch | repository, `docs/SUBMISSION.md` | Verified |

Real code gaps found: none. The only gaps found were stale documentation numbers and wording; those are fixed in this docs PR. Historical audit files keep their historical banners.