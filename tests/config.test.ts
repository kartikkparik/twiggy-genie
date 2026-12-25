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
