# Evaluation

## Contract
- `POST /api/eval/token` creates a fresh user + MCP bearer token.
- `/mcp` exposes 9 tools.
- 40 intents in `data/intents.json`.

## Running
- In-process: `npm run eval` → writes `evals/results/latest.json` with git SHA, mode, counts, latency, tool calls, failures. Latest: 40/40, 0 violations.
- Live HTTP MCP smoke: `BASE_URL=... npm run mcp:smoke` (passed against production).
- Live HTTP OTP signup smoke is blocked without VERCEL_TOKEN or mailbox access.

## Reproducibility
Save results under `evals/results/` with git SHA and mode recorded.
EOF