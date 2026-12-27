# Deployment

Production runs on Vercel Hobby with a Neon free Postgres database. Nothing in the deployment path needs a paid service.

## Required environment (production)

`DATABASE_URL`, `SESSION_SECRET`, `AUTO_SEED`, `RATE_LIMIT_ENABLED`, and one mail driver (`BREVO_API_KEY` or `RESEND_API_KEY`) with `MAIL_FROM`. Optional: `LLM_API_KEY`, `LLM_BASE_URL`, `LLM_MODEL`.

## Steps

1. Create a Neon Postgres project and copy the connection string. Use the pooled endpoint (transaction mode) or a direct connection; a statement-level pooler breaks the OTP send-cap advisory lock.
2. Set the environment variables in Vercel (Project → Settings → Environment Variables).
3. Deploy from `main`. Either connect the GitHub repository in Vercel, or deploy from a checkout with `npx vercel --prod`.
4. Verify with `BASE_URL=https://… npm run http:smoke` and `BASE_URL=https://… npm run mcp:smoke`. The MCP smoke script can read OTP codes from a Vercel deployment when `VERCEL_TOKEN` and `VERCEL_DEPLOYMENT_ID` are set.
5. Probe read-only endpoints: `/` returns 200 with security headers, `/api/auth/me` and `/api/orders` return 401, `POST /mcp` without a token returns 401, `GET /mcp` returns 405, `/api/test/otp` and `/api/test/expire-otp` return 404.

## Confirm which commit is live

The app does not expose a build SHA, so read it from Vercel:

```bash
curl -s -H "Authorization: Bearer $VERCEL_TOKEN" \
  "https://api.vercel.com/v6/deployments?projectId=$PROJECT_ID&teamId=$TEAM_ID&target=production&state=READY&limit=1"
# meta.githubCommitSha is the deployed commit
curl -s -H "Authorization: Bearer $VERCEL_TOKEN" \
  "https://api.vercel.com/v2/deployments/$DEPLOYMENT_ID/aliases?teamId=$TEAM_ID"
# confirms which aliases point at that deployment
```

Every deploy creates a new deployment id, so read the current one from the API instead of trusting a note in this file. On 2026-12-27 production was READY, built from `main` at `69dedea` (PR #30), with both aliases `twiggy-genie-opal-three.vercel.app` and `twiggy-genie-kartikkparik.vercel.app` pointing at it.

## Notes

- The console mail driver is refused in production; a real mail driver is required.
- Rotate secrets by updating the Vercel environment variables and redeploying. Incident steps are in the README.
- CI (`.github/workflows/ci.yml`) runs `verify` (typecheck, lint, audit, PGlite tests, real Postgres tests, build) and `e2e` (Playwright) on pushes and pull requests.
