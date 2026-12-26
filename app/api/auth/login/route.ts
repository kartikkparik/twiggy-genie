import { NextRequest, NextResponse } from 'next/server';
import { signSessionToken } from '@/auth/jwt';
import { setSessionCookie } from '@/auth/http';
import { checkLogin, getUser, LoginSchema } from '@/core/users';
import { getDb } from '@/db';
import { errorResponse, readJson, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const limited = await rateLimit(`login:${ip}`, 30, 60_000, { failClosed: true });
    if (!limited.allowed) return tooManyRequests(limited.retryAfterSeconds);

    const input = LoginSchema.parse(await readJson(req));
    const acctLimited = await rateLimit(`login:acct:${input.email.trim().toLowerCase()}`, 10, 60_000, { failClosed: true });
    if (!acctLimited.allowed) return tooManyRequests(acctLimited.retryAfterSeconds);
    const db = await getDb();
    const result = await checkLogin(db, input.email, input.password);
    if (result.status === 'unverified') {
      return NextResponse.json(
        {
          error: {
            code: 'EMAIL_NOT_VERIFIED',
            message: 'Please verify your email first. Enter the 6-digit code we sent, or request a new code.',
          },
          verification_required: true,
          email: result.email,
        },
        { status: 403 },
      );
    }
    if (result.status === 'invalid') {
      return NextResponse.json(
        { error: { code: 'INVALID_CREDENTIALS', message: 'Email or password is incorrect.' } },
        { status: 401 },
      );
    }
    const user = await getUser(db, result.userId);
    const verRow = await db.one<{ session_version: number }>('SELECT session_version FROM users WHERE id = $1', [result.userId]);
    const token = await signSessionToken(result.userId, Number(verRow?.session_version ?? 0));
    const res = NextResponse.json({ user });
    setSessionCookie(res, token);
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}
