# Evaluation

## Contract
- `POST /api/eval/token` creates a fresh user + MCP bearer token.
- `/mcp` exposes 9 tools.
- 40 intents in `data/intents.json`.

## Running
- In-process: `npm run eval` → writes `evals/results/latest.json` with git SHA, mode, counts, latency, tool calls, failures.
- Live: update `scripts/eval.ts` for OTP signup flow before claiming deployed HTTP proof.

## Reproducibility
Save results under `evals/results/` with git SHA and mode recorded.
EOF