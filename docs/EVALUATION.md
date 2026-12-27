# Evaluation

## Contract
- `POST /api/eval/token` creates a fresh user and returns a `tgp_…` token that works as the MCP bearer token.
- `/mcp` exposes 9 tools.
- 40 intents from the organizer dataset in `data/intents.json`.

## Running
- In-process: `npm run eval` → writes `evals/results/latest.json` with the mode, counts, latency, tool calls and failures.
- Live HTTP: `BASE_URL=https://twiggy-genie-opal-three.vercel.app npm run eval` → same intents and checks against the deployed server (fresh signup per intent, `/api/chat` SSE turns, `/api/orders` reads).
- MCP smoke: `BASE_URL=https://twiggy-genie-opal-three.vercel.app npm run mcp:smoke` (official MCP SDK client).
- HTTP smoke: `BASE_URL=https://twiggy-genie-opal-three.vercel.app npm run http:smoke` (auth and chat checks).

## Latest in-process result (2026-12-27, Node 24, PGlite)
- 40/40 intents passed, 0 constraint violations, 3.05 average tool calls, about 50 ms average latency, 0 LLM tokens, $0 cost.

The eval is a deterministic sample of 40 scripted intents, not proof of open-ended language coverage. The same numbers are in the README "Eval results" section.

## Reproducibility
Results are saved under `evals/results/` with the mode and counts recorded.
