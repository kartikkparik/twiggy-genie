import { NextRequest, NextResponse } from 'next/server';
import { clearSessionCookie, sessionUserId } from '@/auth/http';
import { getDb } from '@/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/logout
 * Clear the cookie AND revoke the session server-side. The session JWT carries a
 * per-user `session_version`; bumping it makes every JWT issued before this
 * logout invalid, so a copied cookie/token stops working even before it expires.
 * This signs out all of the user's web sessions (one shared profile, small app).
 */
export async function POST(req: NextRequest) {
  try {
    const userId = await sessionUserId(req);
    if (userId) {
      const db = await getDb();
      await db.query('UPDATE users SET session_version = session_version + 1 WHERE id = $1', [userId]);
    }
  } catch {
    // Even if revocation storage fails, still clear the browser cookie.
  }
  const res = NextResponse.json({ ok: true });
  clearSessionCookie(res);
  return res;
}
