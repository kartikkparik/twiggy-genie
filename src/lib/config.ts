// Central place for environment-driven settings. Nothing secret is hard-coded.

function num(name: string, fallback: number): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number(raw);
  return Number.isFinite(parsed) ? parsed : fallback;
}

export const config = {
  get databaseUrl() {
    return process.env.DATABASE_URL || '';
  },
  get pglitePath() {
    if (process.env.PGLITE_PATH) return process.env.PGLITE_PATH;
    // On Vercel the filesystem is read-only, so fall back to in-memory unless a
    // Postgres DATABASE_URL is configured.
    return process.env.VERCEL ? 'memory://' : '.data/pglite';
  },
  get autoSeed() {
    return process.env.AUTO_SEED !== 'false';
  },
  get sessionSecret() {
    return process.env.SESSION_SECRET || 'dev-only-change-me-please-use-a-long-random-string';
  },
  get sessionTtlSeconds() {
    return num('SESSION_TTL_SECONDS', 7 * 24 * 60 * 60);
  },
  get confirmationTtlSeconds() {
    return num('CONFIRMATION_TTL_SECONDS', 600);
  },
  get deliveryFeeInr() {
    return num('DELIVERY_FEE_INR', 30);
  },
  get gstRate() {
    return num('GST_RATE', 0.05);
  },
  get overLimitInr() {
    return num('OVER_LIMIT_INR', 2000);
  },
  get simulator() {
    return {
      accept: num('SIM_ACCEPT_SECONDS', 10),
      preparing: num('SIM_PREP_SECONDS', 25),
      outForDelivery: num('SIM_OUT_SECONDS', 55),
      delivered: num('SIM_DELIVER_SECONDS', 80),
    };
  },
  get llm() {
    return {
      apiKey: process.env.LLM_API_KEY || '',
      baseUrl: (process.env.LLM_BASE_URL || 'https://api.groq.com/openai/v1').replace(/\/$/, ''),
      model: process.env.LLM_MODEL || 'llama-3.3-70b-versatile',
    };
  },
  get rateLimitEnabled() {
    return process.env.RATE_LIMIT_ENABLED !== 'false';
  },
};
