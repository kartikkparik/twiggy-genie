import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('@/db', () => ({
  getDb: async () => {
    throw new Error('shared storage unavailable');
  },
  resetDb: async () => {},
}));

import { rateLimit, resetRateLimits } from '@/lib/rate-limit';

describe('rate limit fail-closed (N3)', () => {
  beforeEach(async () => {
    process.env.RATE_LIMIT_ENABLED = 'true';
    await resetRateLimits();
  });

  it('failClosed=true denies when storage unavailable', async () => {
    const r = await rateLimit('fc-key', 10, 60_000, { failClosed: true });
    expect(r.allowed).toBe(false);
    expect(r.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('failClosed=false falls back to memory when storage unavailable', async () => {
    const r1 = await rateLimit('fb-key', 2, 60_000, { failClosed: false });
    const r2 = await rateLimit('fb-key', 2, 60_000, { failClosed: false });
    const r3 = await rateLimit('fb-key', 2, 60_000, { failClosed: false });
    expect(r1.allowed).toBe(true);
    expect(r2.allowed).toBe(true);
    expect(r3.allowed).toBe(false);
  });
});