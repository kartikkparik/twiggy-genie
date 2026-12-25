# Deployment

## Required env (production)
DATABASE_URL, SESSION_SECRET, AUTO_SEED, RATE_LIMIT_ENABLED, plus one mail driver (BREVO_API_KEY or RESEND_API_KEY) and MAIL_FROM. Optional: LLM_*.

## Steps
1. Create Neon Postgres project, copy connection string.
2. Set Vercel env vars (Project → Settings → Environment Variables).
3. Deploy: `npx vercel --prod` (or GitHub integration).
4. Verify: `npm run http:smoke`, `npm run mcp:smoke` against the live URL.

## Notes
- No paid service required.
- Console mail driver is disabled in production.
- Vercel Hobby + Neon free tier.
EOF