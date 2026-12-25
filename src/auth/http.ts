import type { NextRequest } from 'next/server';
import type { NextResponse } from 'next/server';
import { config } from '@/lib/config';
import { getDb } from '@/db';
import { SESSION_COOKIE, verifySessionToken, sessionTokenVersion } from './jwt';

/** Read and verify the session cookie from a request. Returns user id or null. */
export async function sessionUserId(req: NextRequest): Promise<string | null> {
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const userId = await verifySessionToken(token);
  if (!userId) return null;
  const version = await sessionTokenVersion(token);
  try {
    const db = await getDb();
    const row = await db.one<{ session_version: number }>(
      'SELECT session_version FROM users WHERE id = $1',
      [userId],
    );
    if (!row) return null;
    if (Number(row.session_version ?? 0) !== Number(version ?? 0)) return null;
  } catch {
    return null;
  }
  return userId;
}

export function setSessionCookie(res: NextResponse, token: string): void {
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: config.sessionTtlSeconds,
  });
}

export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, '', {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge: 0,
  });
}
