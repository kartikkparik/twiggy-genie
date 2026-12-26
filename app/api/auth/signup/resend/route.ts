import { NextRequest, NextResponse } from 'next/server';
import { EmailOnlySchema, resendSignupCode } from '@/core/verifications';
import { getDb } from '@/db';
import { errorResponse, readJson, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/auth/signup/resend — send a fresh signup code for a pending email. */
export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const limited = await rateLimit(`otp-send:${ip}`, 10, 60_000, { failClosed: true });
    if (!limited.allowed) return tooManyRequests(limited.retryAfterSeconds);

    const input = EmailOnlySchema.parse(await readJson(req));
    const db = await getDb();
    const result = await resendSignupCode(db, input.email);
    return NextResponse.json({
      ok: true,
      verification_required: true,
      expires_in_seconds: result.expiresInSeconds,
      message: 'If a signup is pending for this email, we sent a new code.',
    });
  } catch (err) {
    return errorResponse(err);
  }
}
