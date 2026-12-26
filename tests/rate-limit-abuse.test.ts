// Ensure the shared limiter is enabled before any module reads config.
process.env.RATE_LIMIT_ENABLED = 'true';

import { describe, expect, it, beforeAll, beforeEach, afterAll } from 'vitest';
import { NextRequest } from 'next/server';
import { getDb, resetDb } from '@/db';
import { resetRateLimits, rateLimit } from '@/lib/rate-limit';
import { signSessionToken } from '@/auth/jwt';
import { createEvalUser } from '@/core/users';

import { POST as loginPost } from '../app/api/auth/login/route';
import { POST as signupPost } from '../app/api/auth/signup/route';
import { POST as resendPost } from '../app/api/auth/signup/resend/route';
import { POST as evalTokenPost } from '../app/api/eval/token/route';
import { POST as chatPost } from '../app/api/chat/route';
import { POST as mcpPost } from '../app/mcp/route';

const BASE = 'http://localhost';
const HAS_DB = !!process.env.DATABASE_URL;

function makeReq(url: string, body: any, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest(url, {
    method: 'POST',
    body: JSON.stringify(body),
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

describe.skipIf(!HAS_DB)('rate-limit abuse (real Postgres)', () => {
  beforeAll(() => {
    process.env.RATE_LIMIT_ENABLED = 'true';
  });

  beforeEach(async () => {
    process.env.RATE_LIMIT_ENABLED = 'true';
    await resetRateLimits();
  });

  it('shared limiter blocks after limit', async () => {
    expect((await rateLimit('abuse-shared', 2, 60_000)).allowed).toBe(true);
    expect((await rateLimit('abuse-shared', 2, 60_000)).allowed).toBe(true);
    const third = await rateLimit('abuse-shared', 2, 60_000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
  });

  it('login per-account limit returns 429', async () => {
    const ip = '203.0.113.10';
    const email = 'abuse-login@example.com';
    for (let i = 0; i < 10; i++) await rateLimit(`login:acct:${email}`, 10, 60_000);
    const res = await loginPost(makeReq(`${BASE}/api/auth/login`, { email, password: 'wrong' }, { 'x-forwarded-for': ip }));
    expect(res.status).toBe(429);
    const loginBody = await res.json();
    expect(loginBody?.error?.code).toBe('RATE_LIMITED');
  });

  it('signup ip limit returns 429', async () => {
    const ip = '203.0.113.11';
    for (let i = 0; i < 20; i++) await rateLimit(`signup:${ip}`, 20, 60_000);
    const res = await signupPost(
      makeReq(`${BASE}/api/auth/signup`, { name: 'A', email: `abuse-signup-${Date.now()}@example.com`, password: 'supersecret1', confirm_password: 'supersecret1' }, { 'x-forwarded-for': ip }),
    );
    expect(res.status).toBe(429);
    const signupBody = await res.json();
    expect(signupBody?.error?.code).toBe('RATE_LIMITED');
  });

  it('resend (otp-send) ip limit returns 429', async () => {
    const ip = '203.0.113.12';
    for (let i = 0; i < 10; i++) await rateLimit(`otp-send:${ip}`, 10, 60_000);
    const res = await resendPost(makeReq(`${BASE}/api/auth/signup/resend`, { email: 'abuse-resend@example.com' }, { 'x-forwarded-for': ip }));
    expect(res.status).toBe(429);
    const resendBody = await res.json();
    expect(resendBody?.error?.code).toBe('RATE_LIMITED');
  });

  it('eval token ip limit returns 429', async () => {
    const ip = '203.0.113.13';
    for (let i = 0; i < 120; i++) await rateLimit(`eval-token:${ip}`, 120, 60_000);
    const res = await evalTokenPost(makeReq(`${BASE}/api/eval/token`, { diet: 'veg', city: 'Bengaluru', budget: 500 }, { 'x-forwarded-for': ip }));
    expect(res.status).toBe(429);
    const evalBody = await res.json();
    expect(evalBody?.error?.code).toBe('RATE_LIMITED');
  });

  it('chat user limit returns 429', async () => {
    const db = await getDb();
    const user = await createEvalUser(db, { diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    const token = await signSessionToken(user.user_id, 0);
    for (let i = 0; i < 60; i++) await rateLimit(`chat:${user.user_id}`, 60, 60_000);
    const res = await chatPost(makeReq(`${BASE}/api/chat`, { message: 'hi' }, { Cookie: `twiggy_session=${token}` }));
    expect(res.status).toBe(429);
    const chatBody = await res.json();
    expect(chatBody?.error?.code).toBe('RATE_LIMITED');
  });

  it('mcp user limit returns 429', async () => {
    const db = await getDb();
    const user = await createEvalUser(db, { diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    for (let i = 0; i < 300; i++) await rateLimit(`mcp:${user.user_id}`, 300, 60_000);
    const res = await mcpPost(makeReq(`${BASE}/mcp`, { jsonrpc: '2.0', id: 1, method: 'tools/list' }, { Authorization: `Bearer ${user.token}` }));
    expect(res.status).toBe(429);
    const mcpBody = await res.json();
    expect(JSON.stringify(mcpBody)).toContain('Rate limit');
  });

  it('place-order user limit returns rate-limited tool error', async () => {
    const db = await getDb();
    const user = await createEvalUser(db, { diet: 'veg', allergens: [], city: 'Bengaluru', budget: 500 });
    for (let i = 0; i < 60; i++) await rateLimit(`place-order:${user.user_id}`, 60, 60_000);
    const { placeOrder } = await import('@/core/orders');
    // Limited path: must throw the limiter's TOO_MANY_ATTEMPTS, not the
    // confirmation validation error that a fake id would otherwise produce.
    let limitedErr: any = null;
    try {
      await placeOrder(db, user.user_id, { confirmation_id: 'cf_fake' });
    } catch (e) {
      limitedErr = e;
    }
    expect(limitedErr).not.toBeNull();
    expect(limitedErr?.code ?? limitedErr?.message).toMatch(/TOO_MANY_ATTEMPTS|Too many requests/);
    // Control: with the limit not hit, the same fake id must NOT be rejected
    // as a rate-limit error (it fails on confirmation validation instead).
    await resetRateLimits();
    let controlErr: any = null;
    try {
      await placeOrder(db, user.user_id, { confirmation_id: 'cf_fake' });
    } catch (e) {
      controlErr = e;
    }
    expect(controlErr).not.toBeNull();
    expect(controlErr?.code ?? controlErr?.message).not.toMatch(/TOO_MANY_ATTEMPTS|Too many requests/);
  });

  it('fail-closed when storage unavailable', async () => {
    const prevUrl = process.env.DATABASE_URL;
    const prevNodeEnv = process.env.NODE_ENV;
    process.env.DATABASE_URL = 'postgres://postgres:postgres@127.0.0.1:1/twiggy_test';
    (process.env as any).NODE_ENV = 'test';
    await resetDb();
    try {
      const r = await rateLimit('fc-unreachable', 10, 60_000, { failClosed: true });
      expect(r.allowed).toBe(false);
      expect(r.retryAfterSeconds).toBeGreaterThan(0);
    } finally {
      if (prevUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevUrl;
      (process.env as any).NODE_ENV = prevNodeEnv ?? 'test';
      await resetDb();
    }
  });
});
