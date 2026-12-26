import { NextRequest, NextResponse } from 'next/server';
import { startSignup } from '@/core/verifications';
import { SignupSchema } from '@/core/users';
import { getDb } from '@/db';
import { errorResponse, readJson, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/signup
 * Step one of signup: validate details, create a pending verification row and
 * email a 6-digit code. No user row and no session are created here.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const limited = await rateLimit(`signup:${ip}`, 20, 60_000, { failClosed: true });
    if (!limited.allowed) return tooManyRequests(limited.retryAfterSeconds);
    const otpLimited = await rateLimit(`otp-send:${ip}`, 10, 60_000, { failClosed: true });
    if (!otpLimited.allowed) return tooManyRequests(otpLimited.retryAfterSeconds);

    const input = SignupSchema.parse(await readJson(req));
    const db = await getDb();
    const result = await startSignup(db, {
      name: input.name,
      email: input.email,
      password: input.password,
      profile: input.profile,
    });
    return NextResponse.json(
      {
        verification_required: true,
        email: result.email,
        expires_in_seconds: result.expiresInSeconds,
        message: 'We sent a 6-digit code to your email.',
      },
      { status: 200 },
    );
  } catch (err) {
    return errorResponse(err);
  }
}
