// Test environment: isolated in-memory PGlite database, no rate limits, fast simulator.
if (!process.env.DATABASE_URL) {
  process.env.PGLITE_PATH = process.env.PGLITE_PATH || 'memory://';
  process.env.DATABASE_URL = '';
}
process.env.RATE_LIMIT_ENABLED = 'false';
process.env.AUTO_SEED = 'true';
process.env.SESSION_SECRET = 'test-secret-for-vitest-only-0123456789';
process.env.LLM_API_KEY = '';
process.env.CONFIRMATION_TTL_SECONDS = '600';
process.env.RESEND_API_KEY = '';
process.env.MAIL_FROM = '';
