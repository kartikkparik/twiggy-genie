# Twiggy Genie ‚Äî AccioJob submission pack

Portal: <https://indiaaiopen.acciojob.com/aiopen/> (India AI Open 2026, Round 2, AI Engineer ¬∑ Build)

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
- [ ] No demo video is required. The walkthrough is a 15‚Äì20 minute AI interview about the code after submission: one attempt, camera and mic on. Prepare with [INTERVIEW.md](INTERVIEW.md) and use [DEMO.md](DEMO.md) as a manual test script.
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
Twiggy Genie is a food delivery agent for 6 Indian cities (120 restaurants, 3,000 dishes) that works inside Twiggy's own chat and through a remote, per-user authenticated MCP server. Compatibility with Claude, ChatGPT, Cursor and Gemini is expected for any client that speaks Streamable HTTP, but was not individually tested; only the official MCP SDK client was smoke-tested.
It gets real constraints right ‚Äî diet, allergens, budget, ETA, closed restaurants and a ‚Çπ2,000 re-confirmation limit ‚Äî because every safety rule lives in code, not only in a prompt, and no order can be placed without a server-side, single-use, expiring confirmation id created by preview_order.
It runs 100% on free tools and free hosting, ships a deterministic fallback agent that needs no LLM key, and passes 40/40 sample intents with 0 constraint violations in its eval.
```

### What it does (2‚Äì3 sentences)

```text
Twiggy Genie is a food-ordering agent that works in Twiggy's own web chat and in any MCP-capable AI assistant through a remote MCP server at /mcp. It turns natural-language requests into safe carts and orders: it searches menus, checks diet, allergens, budget and ETA, previews the order and only places it after a server-side, single-use confirmation id is confirmed. All safety rules ‚Äî allergen and diet blocking, closed restaurants, extra confirmation above ‚Çπ2,000, prompt-injection stripping and per-user isolation ‚Äî are enforced in code, and a deterministic agent handles every flow without an LLM key.
```

### Project links

| Field | Value |
|---|---|
| Repository URL | `https://github.com/kartikkparik/twiggy-genie` |
| Live app URL | `https://twiggy-genie-opal-three.vercel.app` |
| MCP server URL | `https://twiggy-genie-opal-three.vercel.app/mcp` |
| Manual test script | `https://github.com/kartikkparik/twiggy-genie/blob/main/docs/DEMO.md` |
| Interview preparation | `https://github.com/kartikkparik/twiggy-genie/blob/main/docs/INTERVIEW.md` |
| Architecture | `https://github.com/kartikkparik/twiggy-genie/blob/main/docs/ARCHITECTURE.md` |
| README | `https://github.com/kartikkparik/twiggy-genie/blob/main/README.md` |

### Tech stack summary

```text
Next.js 15 App Router + React 19 + TypeScript 6 on Node.js. Postgres via pg on Neon free tier in production; embedded PGlite (Postgres-compatible) locally and in tests with auto-seed from the provided dataset (120 restaurants, 3,000 dishes). Official @modelcontextprotocol/sdk Streamable HTTP transport for the stateless remote MCP server (9 typed tools, Zod schemas). Auth: scrypt password hashing, jose HS256 HttpOnly session cookie, per-user MCP tokens stored as SHA-256 hashes. Order-status simulator, SSE streauñ)ﬁ≥æ:’»ZÆ«.µ8^∂ä%jZﬁi‹´jtË≠Êù∂¶≠Êù∂ä%¢Îi∫ÿù∞∏^ÆÑˆÃâÈ]≤◊h∫⁄~«≠Îûª{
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
- **No demo video is expected.** The walkthrough is a 15‚Äì20 minute AI interview about the code after submission (one attempt, camera and mic on). Prepare with [INTERVIEW.md](INTERVIEW.md); [DEMO.md](DEMO.md) is a manual test script. The interview itself is not done yet.
- **Live link depends on the free accounts staying active** until 31 Jan 2027 (Vercel Hobby + Neon free). No paid plan or card is used.
- **No LLM key is deployed.** The deployed agent is deterministic; optional LLM parsing is supported in code but not enabled on the live URL.
