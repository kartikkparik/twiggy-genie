import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '@/auth/password';
import { signSessionToken, verifySessionToken } from '@/auth/jwt';
import { rateLimit, resetRateLimits } from '@/lib/rate-limit';
import { createApiToken, createEvalUser, hashToken, userIdFromApiToken } from '@/core/users';
import { getDb } from '@/db';

describe('passwords', () => {
  it('hashes with a random salt and verifies', async () => {
    const h1 = await hashPassword('correct horse battery staple');
    const h2 = await hashPassword('correct horse battery staple');
    expect(h1).not.toBe(h2);
    expect(h1).not.toContain('correct horse');
    expect(h1.startsWith('scrypt:')).toBe(true);
    expect(await verifyPassword('correct horse battery staple', h1)).toBe(true);
    expect(await verifyPassword('wrong password', h1)).toBe(false);
    expect(await verifyPassword('x', 'not-a-hash')).toBe(false);
  });
});

describe('session JWTs', () => {
  it('signs and verifies a session token', async () => {
    const token = await signSessionToken('u_123');
    expect(await verifySessionToken(token)).toBe('u_123');
  });

  it('rejects tampered tokens', async () => {
    const token = await signSessionToken('u_123');
    expect(await verifySessionToken(token + 'x')).toBeNull();
    expect(await verifySessionToken('garbage')).toBeNull();
  });
});

describe('MCP API tokens', () => {
  it('stores only a hash and resolves the user', async () => {
    const db = await getDb();
    const user = await createEvalUser(db, { diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    expect(user.token.startsWith('tgp_')).toBe(true);
    const row = await db.one<{ token_hash: string }>('SELECT token_hash FROM api_tokens WHERE user_id = $1', [
      user.user_id,
    ]);
    expect(row?.token_hash).toBe(hashToken(user.token));
    expect(row?.token_hash).not.toBe(user.token);
    expect(await userIdFromApiToken(db, user.token)).toBe(user.user_id);
    expect(await userIdFromApiToken(db, 'tgp_wrong_token_12345678901234567890')).toBeNull();
    const second = await createApiToken(db, user.user_id, 'second');
    expect(second).not.toBe(user.token);
    expect(await userIdFromApiToken(db, second)).toBe(user.user_id);
  });
});

describe('rate limiter', () => {
  it('blocks requests over the limit in a window', () => {
    process.env.RATE_LIMIT_ENABLED = 'true';
    resetRateLimits();
    expect(rateLimit('test-key', 2, 60000).allowed).toBe(true);
    expect(rateLimit('test-key', 2, 60000).allowed).toBe(true);
    const third = rateLimit('test-key', 2, 60000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
    expect(rateLimit('other-key', 2, 60000).allowed).toBe(true);
    process.env.RATE_LIMIT_ENABLED = 'false';
    resetRateLimits();
  });
});
