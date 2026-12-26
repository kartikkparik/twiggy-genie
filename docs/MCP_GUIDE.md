# Twiggy Genie — MCP guide

Remote, per-user authenticated MCP server for food ordering. Endpoint: `https://twiggy-genie-opal-three.vercel.app/mcp` (local: `http://localhost:3000/mcp`).

## Transport and auth

- Transport: Streamable HTTP, stateless JSON response mode (official `@modelcontextprotocol/sdk`).
- `GET /mcp` returns HTTP 405 (no standalone SSE stream); clients use `POST /mcp`. The official client accepts 405.
- Missing or invalid bearer tokens get `401` with a JSON-RPC error.
- Auth header on every request: `Authorization: Bearer <token>`.
- Rate limit: 300 MCP requests per minute per user (shared Postgres store; fails closed when storage is unavailable).

## Get a bearer token

`POST /api/eval/token` creates a fresh user with the profile you pass and returns a token:

```bash
curl -s -X POST https://twiggy-genie-opal-three.vercel.app/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":500}'
# -> {"token":"tgp_...","user_id":"eval_...","profile":{...}}
```

Profile fields: `diet` is `veg`, `jain`, `eggetarian` or `nonveg`; `allergens` can include `peanut`, `tree_nut`, `dairy`, `gluten`, `soy`, `egg`, `shellfish`; `city` is one of `Bengaluru`, `Mumbai`, `Delhi`, `Hyderabad`, `Chennai`, `Pune`; `budget` is the default order budget in INR. Tokens are random, stored only as SHA-256 hashes, and each token is bound to one user. A logged-in web app user can also create an MCP token with `POST /api/auth/me` (session cookie required).

## Client compatibility

Only the official MCP SDK client (`@modelcontextprotocol/sdk`) was smoke-tested against this server, locally and in production. MCP Inspector, Cursor, Claude Desktop and other clients use the same Streamable HTTP transport and config shape, but were not individually verified. The steps below are documented configuration, not tested results.

## Client configuration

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

If a desktop client only supports local stdio servers, bridge it with:

```bash
npx -y mcp-remote https://twiggy-genie-opal-three.vercel.app/mcp \
  --header "Authorization: Bearer <your token>"
```

MCP Inspector:

```bash
npx @modelcontextprotocol/inspector
# Transport: Streamable HTTP
# URL: https://twiggy-genie-opal-three.vercel.app/mcp
# Header: Authorization: Bearer <token>
```

## Tools

All tools return JSON text content and structured `outputSchema`; errors set `isError: true` and return `{"error":{"code":"…","message":"…"}}`.

| Tool | Input | Output / behaviour |
|---|---|---|
| `search_restaurants` | `query`, `cuisine`, `city`, `veg_only`, `max_price`, `min_rating`, `max_eta_minutes`, `min_spice`, `max_spice`, `category`, `open_only`, `limit` | Restaurants with rating, `is_open`, ETA, sanitized description and matching safe dishes only |
| `get_menu` | `restaurant_id`, `category`, `max_price`, `veg_only`, `max_eta_minutes`, `diet_safe_only` | All dishes with ids, price, veg type, Jain flag, spice level, allergens, ETA, `allowed_for_profile`, `blocked_reason` |
| `add_to_cart` | `dish_id`, `quantity` (1–50), `replace_cart` | Adds a dish. Rejects with `ALLERGEN_BLOCKED`, `DIET_BLOCKED`, `RESTAURANT_CLOSED`, `CART_CONFLICT` |
| `view_cart` | — | Items, subtotal, delivery fee, GST, total, ETA, `over_limit`, warnings |
| `preview_order` | `address?` | Validates cart and returns `confirmation_id` (`cf_…`, single-use, expires in 10 minutes), `expires_at`, total, `requires_extra_confirmation` (> ₹2,000) |
| `place_order` | `confirmation_id`, `idempotency_key?`, `confirm_over_limit?` | Requires a valid, unexpired, unused confirmation id matching the current cart and total. Over ₹2,000 also needs `confirm_over_limit: true`. Safe to retry with the same `idempotency_key` |
| `track_order` | `order_id` | Status + timeline from the simulator + `can_cancel` |
| `cancel_order` | `order_id` | Cancels only while `PLACED` or `ACCEPTED` |
| `list_orders` | `limit?` | Recent orders for this user with live status |

Guardrails on MCP are the same code as the web app: allergen/diet blocking in `add_to_cart` and `get_menu`; closed restaurants rejected with `RESTAURANT_CLOSED`; carts above ₹2,000 need `confirm_over_limit: true`; confirmation ids are server-side, single-use, expiring and bound to user + cart snapshot; all queries filter by the token's user, so other users get `NOT_FOUND`.

## Safety calls to show

- `place_order` with `{}` → error `CONFIRMATION_REQUIRED`.
- Repeating a used `cf_…` id → error `CONFIRMATION_USED`.
- A confirmation id is single-use, expires after 10 minutes, is bound to the user and cart snapshot, and another user's token cannot use it or see the order.

See `docs/DEMO.md` for a full manual test script and verified example calls.
```
