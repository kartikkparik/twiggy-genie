import { describe, expect, it } from 'vitest';
import { signSessionToken } from '@/auth/jwt';
import { createApiToken, createUser, userIdFromApiToken } from '@/core/users';
import { getDb } from '@/db';
import { sessionUserId } from '@/auth/http';
import { NextRequest } from 'next/server';
import { POST as logoutPost } from '../app/api/auth/logout/route';
import { POST as mePost } from '../app/api/auth/me/route';

function uniqueEmail(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}@example.com`;
}

describe('logout and session revocation', () => {
  it('logout revokes the server-side session: a copied cookie token stops working', async () => {
    const db = await getDb();
    const email = uniqueEmail('logout-revoke');
    const user = await createUser(db, { name: 'Asha', email, password: 'password123' });
    const stolenSession = await signSessionToken(user.id, 0);
    const cookieReq = new NextRequest('http://localhost/api/auth/me', {
      headers: { cookie: `twiggy_session=${stolenSession}` },
    });
    expect(await sessionUserId(cookieReq)).toBe(user.id);

    // Log out using a separate valid session (same session_version) — the
    // server bumps session_version, so the copied JWT is invalid everywhere.
    const logoutRes = await logoutPost(cookieReq);
    expect(logoutRes.status).toBe(200);
    const cleared = logoutRes.headers.get('set-cookie') || '';
    expect(cleared).toContain('twiggy_session=');
    expect(await sessionUserId(cookieReq)).toBeNull();

    // A fresh login (new token with the bumped version) works again.
    const verRow = await db.one<{ session_version: number }>(
      'SELECT session_version FROM users WHERE id = $1',
      [user.id],
    );
    expect(Number(verRow?.session_version)).toBe(1);
    const fresh = await signSessionToken(user.id, Number(verRow?.session_version));
    const freshReq = new NextRequest('http://localhost/api/auth/me', {
      headers: { cookie: `twiggy_session=${fresh}` },
    });
    expect(await sessionUserId(freshReq)).toBe(user.id);
    // The old (pre-bump) token stays invalid.
    expect(await sessionUserId(cookieReq)).toBeNull();
  });

  it('POST /api/auth/me issues an MCP token bound to the signed-in user, not a new eval user', async () => {
    const db = await getDb();
    const email = uniqueEmail('me-token');
    const user = await createUser(db, { name: 'Asha', email, password: 'password123' });
    const session = await signSessionToken(user.id, 0);
    const res = await mePost(
      new NextRequest('http://localhost/api/auth/me', {
        method: 'POST',
        headers: { cookie: `twiggy_session=${session}` },
      }),
    );
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(typeof body.token).toBe('string');
    expect(await userIdFromApiToken(db, body.token)).toBe(user.id);
    // No anonymous eval user was created by this call.
    const evalUsers = await db.query(
      "SELECT id FROM users WHERE email LIKE 'eval_%@eval.twiggy.local' AND email LIKE $1",
      [email],
    );
    expect(evalUsers.length).toBe(0);
  });
});
