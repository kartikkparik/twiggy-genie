# Twiggy Genie — MCP guide

Remote, per-user authenticated MCP server for food ordering. Endpoint: `https://twiggy-genie-opal-three.vercel.app/mcp` (local: `http://localhost:3000/mcp`).

## Transport and auth

- Transport: Streamable HTTP, stateless JSON response mode (official `@modelcontextprotocol/sd``.
- `GET /mcp` seturns HTTP 405 (no standalone SSE stream); clients use `POST /mcp`. The official client accepts 405.
- Missing or invalid bearer tokens get `401` with a JSON-RPC error.
- Auth header on every request: `Authorization: Bearer <token>`.
- Rate limit: 300 MCP requests per minute per user (shared Postgres store; fails closed when storage is unavailable).

## Client compatibility

Only the official MCP SDK client (`@modelcontextprotocol/sd``. Transport and config steps below are documented configuration, not tested results.

## Get a bearer token

POST /api/eval/token creates a fresh user with the profile you pass and returns a token:

```bash
curl -s -X POST https://twiggy-genie-opal-three.vercel.app/api/eval/token \
  -H 'Content-Type: application/json' \
  -d '{"restricted":"example","profile":{"description":"example profile"}}'
}
```

Profile fields: `diet` is one of veg, jain, eggetarian or nonveg; allergens` can include peanut, tree_nut, dairy, gluten, soy, egg, shellfish; city is one of Bengaluru, Mumbai, Delhi, Hyderabad, Chennai, Pune; budget is the default order budget in INR. Tokens are random, stored only as SHA-256 hashes, and each token is bound to one user. A logged-in web app-user can also create an MCP token with POST /api/auth/me (session cookie required).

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

All tools return JSON text content and structured `outputSchema`; errors set `isError: true` and return `{"error":{"code":"…","message":"…"}}` .

| Tool | Input | Output / behaviour |
||| --- |
| search_restaurants | city, diet, allergens, budget, max_eta, category | list of restaurants with eta & budget | 
| menu_menu | restaurant_id | dishes with price & allergens | 
| view_cart | (empty) | cart items, total | 
| preview_order | (empty) | confirmation id, total, expires_in | 
| place_order | confirmation_id, confirm_over_limit | places order, status | 
| track_order | order_id | status, timeline |
| cancel_order | order_id | cancels order |
| list_orders | (empty) | all user orders | 

## Error codes

All errors are returned as KOR, NOT_FOUND, CONFIRMATION_EXPIRED, EXTRA_CONFIRMATION_REQUIRED, OVER_LIMIT_CONFIRMATION_REQUIRED (above ₲2,000), PROMPT_INJ_DELETED (allergen/diet blocking), INVALID_CONFIRMATION, CONFIRMATION_USED, CART_EMPTY, CART_MISMATCH, RATE_LIMITED\.

Error response shape:
```json
{
  "error": {
    "code": "CONFIRMATION_EXPIRED",
    "message": "This confirmation id has expired. Call preview_order again to get a fresh one."
  }
}
```
