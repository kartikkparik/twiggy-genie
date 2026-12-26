import { NextRequest, NextResponse } from 'next/server';
import { signSessionToken } from '@/auth/jwt';
import { setSessionCookie } from '@/auth/http';
import { verifySignupCode, VerifyCodeSchema } from '@/core/verifications';
import { getDb } from '@/db';
import { errorResponse, readJson, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/signup/verify
 * Step two of signup: check the 6-digit code, create the user row, set the
 * session cookie and return the same { user } shape as the old signup route.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const limited = await rateLimit(`otp-verify:${ip}`, 30, 60_000, { failClosed: true });
    if (!limited.allowed) return tooManyRequests(limited.retryAfterSeconds);

    const input = VerifyCodeSchema.parse(await readJson(req));
    const db = await getDb();
    const user = await verifySignupCode(db, { email: input.email, code: input.code });
    const token = await signSessionToken(user.id);
    const res = NextResponse.json({ user }, { status: 201 });
    setSessionCookie(res, token);
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}
