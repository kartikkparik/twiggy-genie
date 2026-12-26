// Central place for environment-driven settings. Nothing secret is hard-coded.

function isDeployedEnv(): boolean {
  if (process.env.NODE_ENV === 'production') return true;
  const vercel = process.env.VERCEL;
  if (vercel && vercel !== '0' && vercel.toLowerCase() !== 'false') return true;
  if (process.env.VERCEL_ENV) return true;
  return false;
}

function isProductionEnv(): boolean {
  return isDeployedEnv();
}

const DEV_DEFAULT_SECRET = 'dev-only-change-me-please-use-a-long-random-string';

function isWeakSecret(value: string): boolean {
  if (!value) return true;
  if (value === DEV_DEFAULT_SECRET) return true;
  if (value.length < 32) return true;
  return false;
}

function num(name: string, fallback: number, opts: { min?: number; max?: number } = {}): number {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) {
    throw new Error(`Invalid numeric value for ${name}: ${raw}`);
  }
  if (opts.min !== undefined && parsed < opts.min) {
    throw new Error(`${name} must be >= ${opts.min}, got ${parsed}`);
  }
  if (opts.max !== undefined && parsed > opts.max) {
    throw new Error(`${name} must be <= ${opts.max}, got ${parsed}`);
  }
  return parsed;
}

export const config = {
  get isProduction() {
    return isProductionEnv();
  },
  get databaseUrl() {
    return process.env.DATABASE_URL || '';
  },
  get pglitePath() {
    if (process.env.PGLITE_PATH) return process.env.PGLITE_PATH;
    return process.env.VERCEL ? 'memory://' : '.data/pglite';
  },
  get autoSeed() {
    return process.env.AUTO_SEED !== 'false';
  },
  get sessionSecret() {
    const value = process.env.SESSION_SECRET || (isProductionEnv() ? '' : DEV_DEFAULT_SECRET);
    if (isProductionEnv() && isWeakSecret(value)) {
      throw new Error(
        'SESSION_SECRET is missing or too weak for production. Set a long random value (>=32 chars).',
      );
    }
    return value || DEV_DEFAULT_SECRET;
  },
  get sessionTtlSeconds() {
    return num('SESSION_TTL_SECONDS', 7 * 24 * 60 * 60, { min: 60 });
  },
  get confirmationTtlSeconds() {
    return num('CONFIRMATION_TTL_SECONDS', 600, { min: 60 });
  },
  get deliveryFeeInr() {
    return num('DELIVERY_FEE_INR', 30, { min: 0 });
  },
  get gstRate() {
    return num('GST_RATE', 0.05, { min: 0, max: 1 });
  },
  get overLimitInr() {
    return num('OVER_LIMIT_INR', 2000, { min: 1 });
  },
  get simulator() {
    return {
      accept: num('SIM_ACCEPT_SECONDS', 10, { min: 1 }),
      preparing: num('SIM_PREP_SECONDS', 25, { min: 1 }),
      outForDelivery: num('SIM_OUT_SECONDS', 55, { min: 1 }),
      delivered: num('SIM_DELIVER_SECONDS', 80, { min: 1 }),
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
  get e2eTestMode() {
    // Test-only endpoints must stay off in any deployed environment. They can
    // only be switched on by E2E_TEST_MODE=true in a non-deployed (local/test)
    // environment, or in a deployed environment by an additional explicit
    // local-only opt-in flag, so a single environment variable cannot enable
    // them in production.
    if (process.env.E2E_TEST_MODE !== 'true') return false;
    if (!isDeployedEnv()) return true;
    return process.env.E2E_TEST_MODE_LOCAL_ONLY === 'true';
  },
  get allowConsoleMail() {
    return process.env.ALLOW_CONSOLE_MAIL === 'true';
  },
};