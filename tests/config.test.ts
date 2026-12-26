import { describe, expect, it } from 'vitest';
import { config } from '@/lib/config';

describe('config: production validation', () => {
  it('throws in production without SESSION_SECRET', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSecret = process.env.SESSION_SECRET;
    (process.env as any).NODE_ENV = 'production';
    delete process.env.SESSION_SECRET;
    try {
      expect(() => config.sessionSecret).toThrow();
    } finally {
      (process.env as any).NODE_ENV = prevNodeEnv ?? 'test';
      if (prevSecret !== undefined) process.env.SESSION_SECRET = prevSecret;
    }
  });

  it('throws in production with a short secret', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSecret = process.env.SESSION_SECRET;
    (process.env as any).NODE_ENV = 'production';
    process.env.SESSION_SECRET = 'short';
    try {
      expect(() => config.sessionSecret).toThrow();
    } finally {
      (process.env as any).NODE_ENV = prevNodeEnv ?? 'test';
      if (prevSecret !== undefined) process.env.SESSION_SECRET = prevSecret;
    }
  });

  it('throws in production with dev default secret', () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevSecret = process.env.SESSION_SECRET;
    (process.env as any).NODE_ENV = 'production';
    process.env.SESSION_SECRET = 'dev-only-change-me-please-use-a-long-random-string';
    try {
      expect(() => config.sessionSecret).toThrow();
    } finally {
      (process.env as any).NODE_ENV = prevNodeEnv ?? 'test';
      if (prevSecret !== undefined) process.env.SESSION_SECRET = prevSecret;
    }
  });

  it('throws in production without DATABASE_URL', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevDb = process.env.DATABASE_URL;
    (process.env as any).NODE_ENV = 'production';
    delete process.env.DATABASE_URL;
    const { getDb } = await import('@/db');
    // getDb caches; reset first
    const { resetDb } = await import('@/db');
    await resetDb();
    try {
      await expect(getDb()).rejects.toThrow();
    } finally {
      (process.env as any).NODE_ENV = prevNodeEnv ?? 'test';
      if (prevDb !== undefined) process.env.DATABASE_URL = prevDb;
      await resetDb();
    }
  });

  it('throws in production without a mail driver', async () => {
    const prevNodeEnv = process.env.NODE_ENV;
    const prevBrevo = process.env.BREVO_API_KEY;
    const prevResend = process.env.RESEND_API_KEY;
    const prevMailFrom = process.env.MAIL_FROM;
    (process.env as any).NODE_ENV = 'production';
    delete process.env.BREVO_API_KEY;
    delete process.env.RESEND_API_KEY;
    delete process.env.MAIL_FROM;
    const { mailDriver } = await import('@/lib/email');
    try {
      expect(() => mailDriver()).toThrow();
    } finally {
      (process.env as any).NODE_ENV = prevNodeEnv ?? 'test';
      if (prevBrevo !== undefined) process.env.BREVO_API_KEY = prevBrevo;
      if (prevResend !== undefined) process.env.RESEND_API_KEY = prevResend;
      if (prevMailFrom !== undefined) process.env.MAIL_FROM = prevMailFrom;
    }
  });

  it('development works with defaults', () => {
    (process.env as any).NODE_ENV = 'test';
    expect(() => config.sessionSecret).not.toThrow();
    expect(config.sessionSecret.length).toBeGreaterThan(0);
  });
});

describe('config: e2eTestMode (N4)', () => {
  const saved: Record<string, string | undefined> = {};
  function setEnv(vars: Record<string, string | undefined>) {
    for (const k of ['NODE_ENV', 'VERCEL', 'VERCEL_ENV', 'E2E_TEST_MODE', 'E2E_TEST_MODE_LOCAL_ONLY']) {
      if (!(k in saved)) saved[k] = process.env[k];
    }
    for (const [k, v] of Object.entries(vars)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
  function restore() {
    for (const k of ['NODE_ENV', 'VERCEL', 'VERCEL_ENV', 'E2E_TEST_MODE', 'E2E_TEST_MODE_LOCAL_ONLY']) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
    for (const k in saved) delete saved[k];
  }

  it('off when E2E_TEST_MODE is not true', () => {
    setEnv({ NODE_ENV: 'test', VERCEL: undefined, VERCEL_ENV: undefined, E2E_TEST_MODE: 'false' });
    expect(config.e2eTestMode).toBe(false);
    restore();
  });

  it('on in non-deployed env when E2E_TEST_MODE=true', () => {
    setEnv({ NODE_ENV: 'test', VERCEL: undefined, VERCEL_ENV: undefined, E2E_TEST_MODE: 'true' });
    expect(config.e2eTestMode).toBe(true);
    restore();
  });

  it('off in production even with E2E_TEST_MODE=true', () => {
    setEnv({ NODE_ENV: 'production', VERCEL: undefined, VERCEL_ENV: undefined, E2E_TEST_MODE: 'true' });
    expect(config.e2eTestMode).toBe(false);
    restore();
  });

  it('off on Vercel (VERCEL=1) even with E2E_TEST_MODE=true', () => {
    setEnv({ NODE_ENV: 'test', VERCEL: '1', VERCEL_ENV: undefined, E2E_TEST_MODE: 'true' });
    expect(config.e2eTestMode).toBe(false);
    restore();
  });

  it('off on Vercel with any non-empty VERCEL value', () => {
    setEnv({ NODE_ENV: 'test', VERCEL: 'true', VERCEL_ENV: undefined, E2E_TEST_MODE: 'true' });
    expect(config.e2eTestMode).toBe(false);
    restore();
  });

  it('off when VERCEL_ENV is set, even with E2E_TEST_MODE=true', () => {
    setEnv({ NODE_ENV: 'test', VERCEL: undefined, VERCEL_ENV: 'production', E2E_TEST_MODE: 'true' });
    expect(config.e2eTestMode).toBe(false);
    restore();
  });

  it('requires a second local-only flag to enable in a deployed env', () => {
    setEnv({
      NODE_ENV: 'production',
      VERCEL: '1',
      VERCEL_ENV: undefined,
      E2E_TEST_MODE: 'true',
      E2E_TEST_MODE_LOCAL_ONLY: 'true',
    });
    expect(config.e2eTestMode).toBe(true);
    restore();
  });

  it('a single env var cannot enable in a deployed env', () => {
    setEnv({ NODE_ENV: 'production', VERCEL: '1', E2E_TEST_MODE: 'true' });
    delete process.env.E2E_TEST_MODE_LOCAL_ONLY;
    expect(config.e2eTestMode).toBe(false);
    restore();
  });
});
