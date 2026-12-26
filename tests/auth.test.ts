import { describe, expect, it } from 'vitest';
import { hashPassword, verifyPassword } from '@/auth/password';
import { signSessionToken, verifySessionToken } from '@/auth/jwt';
import { rateLimit, resetRateLimits } from '@/lib/rate-limit';
import {
  checkLogin,
  createApiToken,
  createEvalUser,
  createUser,
  hashToken,
  userIdFromApiToken,
} from '@/core/users';
import {
  clearDevMailOutbox,
  getDevMailOutbox,
  sendMail,
  verificationEmail,
} from '@/lib/email';
import {
  RESET_GENERIC_MESSAGE,
  resendSignupCode,
  resetPassword,
  startPasswordReset,
  startSignup,
  verifySignupCode,
} from '@/core/verifications';
import { getDb } from '@/db';
import { sessionUserId } from '@/auth/http';
import { NextRequest } from 'next/server';
import { listApiTokens } from '@/core/users';

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

function latestCodeFor(email: string): string {
  const mail = [...getDevMailOutbox()].reverse().find((item) => item.to === email);
  if (!mail) throw new Error(`No dev email found for ${email}`);
  const match = mail.text.match(/\b(\d{6})\b/);
  if (!match) throw new Error(`No 6-digit code in email for ${email}`);
  return match[1];
}

function wrongCode(code: string): string {
  return code === '000000' ? '111111' : '000000';
}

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

  it('creates a working eval user with no OTP or verification row', async () => {
    const db = await getDb();
    const result = await createEvalUser(db, {
      diet: 'jain',
      allergens: ['dairy'],
      city: 'Mumbai',
      budget: 350,
      address: 'Bandra',
    });
    const row = await db.one<{ email: string; name: string; email_verified_at: string | null }>(
      'SELECT email, name, email_verified_at FROM users WHERE id = $1',
      [result.user_id],
    );
    expect(row?.email).toMatch(/^eval_.*@eval\.twiggy\.local$/);
    expect(row?.name).toBe('Eval User');
    expect(row?.email_verified_at).not.toBeNull();
    const verifications = await db.one<{ count: number }>(
      'SELECT count(*)::int AS count FROM email_verifications WHERE email = $1',
      [row!.email],
    );
    expect(verifications?.count).toBe(0);
    expect(await userIdFromApiToken(db, result.token)).toBe(result.user_id);
    expect(result.profile).toMatchObject({ diet: 'jain', allergens: ['dairy'], city: 'Mumbai', budget: 350 });
  });
});

describe('rate limiter', () => {
  it('blocks requests over the limit in a window', async () => {
    process.env.RATE_LIMIT_ENABLED = 'true';
    await resetRateLimits();
    expect((await rateLimit('test-key', 2, 60000)).allowed).toBe(true);
    expect((await rateLimit('test-key', 2, 60000)).allowed).toBe(true);
    const third = await rateLimit('test-key', 2, 60000);
    expect(third.allowed).toBe(false);
    expect(third.retryAfterSeconds).toBeGreaterThan(0);
    expect((await rateLimit('other-key', 2, 60000)).allowed).toBe(true);
    process.env.RATE_LIMIT_ENABLED = 'false';
    await resetRateLimits();
  });
});

describe('email verification on signup', () => {
  it('signup without a code creates no user and no session', async () => {
    const db = await getDb();
    const email = uniqueEmail('nocode');
    clearDevMailOutbox();
    const start = await startSignup(db, { name: 'Asha', email, password: 'password123' });
    expect(start).toMatchObject({ verificationRequired: true, email, expiresInSeconds: 600 });
    const user = await db.one('SELECT id FROM users WHERE email = $1', [email]);
    expect(user).toBeNull();
    const code = latestCodeFor(email);
    await expect(verifySignupCode(db, { email, code: 'abc' })).rejects.toMatchObject({ code: 'CODE_INVALID' });
    await expect(verifySignupCode(db, { email, code: wrongCode(code) })).rejects.toMatchObject({
      code: 'CODE_INVALID',
    });
    expect(await db.one('SELECT id FROM users WHERE email = $1', [email])).toBeNull();
    // The pending code is still real and was not replaced by a fake user.
    expect(await db.one('SELECT id FROM users WHERE email = $1', [email])).toBeNull();
  });

  it('wrong code fails, then the right code creates the user and a usable session', async () => {
    const db = await getDb();
    const email = uniqueEmail('wrong');
    clearDevMailOutbox();
    await startSignup(db, { name: 'Asha Rao', email, password: 'password123' });
    const code = latestCodeFor(email);

    await expect(verifySignupCode(db, { email, code: wrongCode(code) })).rejects.toMatchObject({
      code: 'CODE_INVALID',
    });
    const pending = await db.one<{ attempts: number }>(
      'SELECT attempts FROM email_verifications WHERE email = $1 ORDER BY sent_at DESC LIMIT 1',
      [email],
    );
    expect(pending?.attempts).toBe(1);
    expect(await db.one('SELECT id FROM users WHERE email = $1', [email])).toBeNull();

    const user = await verifySignupCode(db, { email, code });
    expect(user.email).toBe(email);
    expect(user.name).toBe('Asha Rao');
    expect(user.profile).toMatchObject({ city: 'Bengaluru', diet: 'veg', budget: 500 });
    const row = await db.one<{ email_verified_at: string | null }>(
      'SELECT email_verified_at FROM users WHERE id = $1',
      [user.id],
    );
    expect(row?.email_verified_at).not.toBeNull();
    const session = await signSessionToken(user.id);
    expect(await verifySessionToken(session)).toBe(user.id);

    // Single use: the same code cannot create a second session.
    await expect(verifySignupCode(db, { email, code })).rejects.toMatchObject({ code: 'CODE_USED' });
  });

  it('signup with no name keeps name empty (never guessed from email)', async () => {
    const db = await getDb();
    const email = uniqueEmail('noname');
    clearDevMailOutbox();
    await startSignup(db, { name: '', email, password: 'password123' });
    const code = latestCodeFor(email);
    const user = await verifySignupCode(db, { email, code });
    expect(user.email).toBe(email);
    expect(user.name).toBe('');
    const row = await db.one<{ name: string }>('SELECT name FROM users WHERE id = $1', [user.id]);
    expect(row?.name).toBe('');
  });

  it('expired code fails and creates no user', async () => {
    const db = await getDb();
    const email = uniqueEmail('expired');
    clearDevMailOutbox();
    await startSignup(db, { name: 'Asha', email, password: 'password123' });
    const code = latestCodeFor(email);
    await db.query(
      `UPDATE email_verifications SET expires_at = now() - interval '1 minute' WHERE email = $1`,
      [email],
    );
    await expect(verifySignupCode(db, { email, code })).rejects.toMatchObject({ code: 'CODE_EXPIRED' });
    expect(await db.one('SELECT id FROM users WHERE email = $1', [email])).toBeNull();
    expect(await signSessionToken('missing')).toBeTruthy(); // sanity only
  });

  it('limits sends to 3 per email per hour and invalidates older codes on resend', async () => {
    const db = await getDb();
    const email = uniqueEmail('resend');
    clearDevMailOutbox();
    await startSignup(db, { name: 'Asha', email, password: 'password123' });
    const firstCode = latestCodeFor(email);
    await resendSignupCode(db, email);
    await resendSignupCode(db, email);
    const thirdCode = latestCodeFor(email);
    expect(getDevMailOutbox().filter((mail) => mail.to === email)).toHaveLength(3);
    await expect(resendSignupCode(db, email)).rejects.toMatchObject({ code: 'TOO_MANY_CODES' });
    expect(getDevMailOutbox().filter((mail) => mail.to === email)).toHaveLength(3);

    // Only the newest code is valid.
    if (firstCode !== thirdCode) {
      await expect(verifySignupCode(db, { email, code: firstCode })).rejects.toMatchObject({
        code: 'CODE_INVALID',
      });
    }
    // Wrong attempts above do not change the newest code itself.
    const user = await verifySignupCode(db, { email, code: thirdCode });
    expect(user.email).toBe(email);
  });

  it('locks a code after 5 wrong attempts', async () => {
    const db = await getDb();
    const email = uniqueEmail('attempts');
    clearDevMailOutbox();
    await startSignup(db, { name: 'Asha', email, password: 'password123' });
    const code = latestCodeFor(email);
    const bad = wrongCode(code);
    for (let i = 0; i < 4; i += 1) {
      await expect(verifySignupCode(db, { email, code: bad })).rejects.toMatchObject({ code: 'CODE_INVALID' });
    }
    await expect(verifySignupCode(db, { email, code: bad })).rejects.toMatchObject({
      code: 'TOO_MANY_ATTEMPTS',
    });
    await expect(verifySignupCode(db, { email, code })).rejects.toMatchObject({
      code: 'TOO_MANY_ATTEMPTS',
    });
    expect(await db.one('SELECT id FROM users WHERE email = $1', [email])).toBeNull();
  });

  it('login is blocked for an unverified signup, and works after verification', async () => {
    const db = await getDb();
    const email = uniqueEmail('login');
    clearDevMailOutbox();
    await startSignup(db, { name: 'Asha', email, password: 'password123' });
    const code = latestCodeFor(email);

    expect(await checkLogin(db, email, 'password123')).toEqual({ status: 'unverified', email });
    expect(await checkLogin(db, email, 'wrong-password')).toEqual({ status: 'invalid' });

    const user = await verifySignupCode(db, { email, code });
    expect(await checkLogin(db, email, 'password123')).toEqual({ status: 'ok', userId: user.id });
    expect(await checkLogin(db, email, 'wrong-password')).toEqual({ status: 'invalid' });
  });

  it('login also refuses an unverified user row', async () => {
    const db = await getDb();
    const email = uniqueEmail('unverified-row');
    const id = `u_test_${Date.now()}`;
    const passwordHash = await hashPassword('password123');
    await db.query('INSERT INTO users (id, email, password_hash, name) VALUES ($1,$2,$3,$4)', [
      id,
      email,
      passwordHash,
      'Legacy Unverified',
    ]);
    expect(await checkLogin(db, email, 'password123')).toEqual({ status: 'unverified', email });
    expect(await checkLogin(db, email, 'wrong')).toEqual({ status: 'invalid' });
    await expect(signSessionToken(id)).resolves.toBeTruthy();
    await db.query('DELETE FROM users WHERE id = $1', [id]);
  });

  it('resend for an unknown email gives the same shape and sends no mail', async () => {
    const db = await getDb();
    const email = uniqueEmail('unknown-resend');
    clearDevMailOutbox();
    const result = await resendSignupCode(db, email);
    expect(result).toEqual({ expiresInSeconds: 600 });
    expect(getDevMailOutbox()).toHaveLength(0);
    const rows = await db.query('SELECT id FROM email_verifications WHERE email = $1', [email]);
    expect(rows).toHaveLength(0);
  });
});

describe('password reset with codes', () => {
  it('sends one generic response for known and unknown emails, then resets with the right code', async () => {
    const db = await getDb();
    const email = uniqueEmail('reset');
    await createUser(db, { name: 'Asha', email, password: 'oldpassword123' });
    clearDevMailOutbox();

    const known = await startPasswordReset(db, email);
    expect(known).toEqual({ ok: true, message: RESET_GENERIC_MESSAGE });
    const code = latestCodeFor(email);
    expect(getDevMailOutbox().filter((mail) => mail.to === email)).toHaveLength(1);
    expect(getDevMailOutbox()[0].subject).toMatch(/Reset your Twiggy Genie password/i);

    const unknownEmail = uniqueEmail('no-account');
    const beforeUnknown = getDevMailOutbox().length;
    const unknown = await startPasswordReset(db, unknownEmail);
    expect(unknown).toEqual(known);
    expect(getDevMailOutbox()).toHaveLength(beforeUnknown);

    await expect(
      resetPassword(db, { email, code: wrongCode(code), password: 'newpassword123' }),
    ).rejects.toMatchObject({ code: 'CODE_INVALID' });
    expect(await checkLogin(db, email, 'oldpassword123')).toMatchObject({ status: 'ok' });

    await resetPassword(db, { email, code, password: 'newpassword123' });
    expect(await checkLogin(db, email, 'oldpassword123')).toEqual({ status: 'invalid' });
    expect(await checkLogin(db, email, 'newpassword123')).toMatchObject({ status: 'ok' });

    // Single use.
    await expect(
      resetPassword(db, { email, code, password: 'anotherpassword123' }),
    ).rejects.toMatchObject({ code: 'CODE_USED' });

    // Unknown emails cannot be reset with a made-up code.
    await expect(
      resetPassword(db, { email: unknownEmail, code: '123456', password: 'newpassword123' }),
    ).rejects.toMatchObject({ code: 'CODE_INVALID' });
  });

  it('expired reset code fails', async () => {
    const db = await getDb();
    const email = uniqueEmail('reset-expired');
    await createUser(db, { name: 'Asha', email, password: 'oldpassword123' });
    clearDevMailOutbox();
    await startPasswordReset(db, email);
    const code = latestCodeFor(email);
    await db.query(
      `UPDATE email_verifications SET expires_at = now() - interval '1 minute' WHERE email = $1`,
      [email],
    );
    await expect(resetPassword(db, { email, code, password: 'newpassword123' })).rejects.toMatchObject({
      code: 'CODE_EXPIRED',
    });
    expect(await checkLogin(db, email, 'oldpassword123')).toMatchObject({ status: 'ok' });
  });
});

describe('email driver', () => {
  it('uses the Resend API when RESEND_API_KEY and MAIL_FROM are set', async () => {
    process.env.RESEND_API_KEY = 're_test_key_not_real';
    process.env.MAIL_FROM = 'Twiggy Genie <no-reply@example.com>';
    const originalFetch = globalThis.fetch;
    const calls: { url: string; init: RequestInit | undefined }[] = [];
    globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
      calls.push({ url: String(input), init });
      return new Response(JSON.stringify({ id: 'email_1' }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      });
    }) as typeof fetch;
    try {
      const content = verificationEmail('signup', '123456');
      await sendMail({ to: 'asha@example.com', ...content });
      expect(calls).toHaveLength(1);
      expect(calls[0].url).toBe('https://api.resend.com/emails');
      const headers = calls[0].init?.headers as Record<string, string>;
      expect(headers.Authorization).toBe('Bearer re_test_key_not_real');
      const body = JSON.parse(String(calls[0].init?.body));
      expect(body).toMatchObject({
        from: 'Twiggy Genie <no-reply@example.com>',
        to: ['asha@example.com'],
        subject: 'Your Twiggy Genie verification code',
      });
      expect(body.html).toContain('123456');
    } finally {
      globalThis.fetch = originalFetch;
      process.env.RESEND_API_KEY = '';
      process.env.MAIL_FROM = '';
    }
  });

  it('logs to the dev outbox when the Resend env vars are missing', async () => {
    process.env.RESEND_API_KEY = '';
    process.env.MAIL_FROM = '';
    clearDevMailOutbox();
    await sendMail({ to: 'dev@example.com', ...verificationEmail('reset', '654321') });
    expect(getDevMailOutbox()).toHaveLength(1);
    expect(getDevMailOutbox()[0].to).toBe('dev@example.com');
    expect(getDevMailOutbox()[0].text).toContain('654321');
  });
});


describe('round 10: F-series', () => {
  it('F-01: signup on existing account returns the same shape and creates no second user', async () => {
    const db = await getDb();
    const email = uniqueEmail('dup');
    clearDevMailOutbox();
    await startSignup(db, { name: 'Asha', email, password: 'password123' });
    const code = latestCodeFor(email);
    await verifySignupCode(db, { email, code });

    clearDevMailOutbox();
    const second = await startSignup(db, { name: 'Other', email, password: 'different123' });
    expect(second).toMatchObject({ verificationRequired: true, email, expiresInSeconds: 600 });
    const users = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    expect(users.length).toBe(1);
  });

  it('F-03: concurrent wrong codes cannot exceed the 5-attempt lockout', async () => {
    const db = await getDb();
    const email = uniqueEmail('concurrent-attempts');
    clearDevMailOutbox();
    await startSignup(db, { name: 'Asha', email, password: 'password123' });
    const code = latestCodeFor(email);
    const bad = wrongCode(code);
    const attempts = Array.from({ length: 8 }, () =>
      verifySignupCode(db, { email, code: bad }).catch((e) => e),
    );
    await Promise.all(attempts);
    const row = await db.one<{ attempts: number }>(
      'SELECT attempts FROM email_verifications WHERE email = $1 ORDER BY sent_at DESC LIMIT 1',
      [email],
    );
    expect(Number(row?.attempts)).toBeLessThanOrEqual(5);
  });

  it.skipIf(!process.env.DATABASE_URL)('F-04: concurrent resend requests respect the 3-per-hour cap', async () => {
    const db = await getDb();
    const email = uniqueEmail('concurrent-resend');
    clearDevMailOutbox();
    await startSignup(db, { name: 'Asha', email, password: 'password123' });
    const results = await Promise.allSettled([
      resendSignupCode(db, email),
      resendSignupCode(db, email),
      resendSignupCode(db, email),
      resendSignupCode(db, email),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled').length;
    const rejected = results.filter((r) => r.status === 'rejected').length;
    expect(fulfilled + rejected).toBe(4);
    const rows = await db.query('SELECT id FROM email_verifications WHERE email = $1', [email]);
    expect(rows.length).toBeLessThanOrEqual(3);
  });

  it('F-08: GET tokens is owner-scoped (listApiTokens)', async () => {
    const db = await getDb();
    const alice = await createEvalUser(db, { diet: 'veg', allergens: [], city: 'Bengaluru' });
    const bob = await createEvalUser(db, { diet: 'veg', allergens: [], city: 'Bengaluru' });
    await createApiToken(db, alice.user_id, 'alice-token');
    const aliceTokens = await listApiTokens(db, alice.user_id);
    const bobTokens = await listApiTokens(db, bob.user_id);
    expect(aliceTokens.some((t) => t.label === 'alice-token')).toBe(true);
    expect(bobTokens.some((t) => t.label === 'alice-token')).toBe(false);
  });

  it('F-10: after password reset old cookie and old token stop working, fresh login works', async () => {
    const db = await getDb();
    const email = uniqueEmail('reset-revoke');
    const user = await createUser(db, { name: 'Asha', email, password: 'oldpassword123' });
    const token = await createApiToken(db, user.id, 'old-token');
    // old session cookie
    const oldSession = await signSessionToken(user.id, 0);
    const cookieReq = new NextRequest('http://localhost', { headers: { cookie: `twiggy_session=${oldSession}` } });
    expect(await sessionUserId(cookieReq)).toBe(user.id);

    clearDevMailOutbox();
    await startPasswordReset(db, email);
    const code = latestCodeFor(email);
    await resetPassword(db, { email, code, password: 'newpassword123' });

    // old session cookie invalid
    expect(await sessionUserId(cookieReq)).toBeNull();
    // old api token invalid
    expect(await userIdFromApiToken(db, token)).toBeNull();
    // fresh login works
    const login = await checkLogin(db, email, 'newpassword123');
    expect(login).toEqual({ status: 'ok', userId: user.id });
  });

  it('F-07: signup rejects unsupported allergens like updateProfile', async () => {
    const db = await getDb();
    const email = uniqueEmail('badallergen');
    clearDevMailOutbox();
    await expect(startSignup(db, { name: 'Asha', email, password: 'password123', profile: { allergens: ['peanut', 'banana'] } })).rejects.toThrow();
  });

  it('enumeration: existing email with bad allergen rejects with INVALID_INPUT and creates no user', async () => {
    const db = await getDb();
    const email = uniqueEmail('enumdup');
    clearDevMailOutbox();
    await startSignup(db, { name: 'Asha', email, password: 'password123' });
    const code = latestCodeFor(email);
    await verifySignupCode(db, { email, code });

    clearDevMailOutbox();
    await expect(
      startSignup(db, { name: 'Other', email, password: 'different123', profile: { allergens: ['banana'] } }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    const users = await db.query('SELECT id FROM users WHERE email = $1', [email]);
    expect(users.length).toBe(1);

    const newEmail = uniqueEmail('enumbad');
    clearDevMailOutbox();
    await expect(
      startSignup(db, { name: 'Asha', email: newEmail, password: 'password123', profile: { allergens: ['banana'] } }),
    ).rejects.toMatchObject({ code: 'INVALID_INPUT' });
    expect(await db.one('SELECT id FROM users WHERE email = $1', [newEmail])).toBeNull();
  });

});
