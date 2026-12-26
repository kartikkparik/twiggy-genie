import { NextRequest, NextResponse } from 'next/server';
import { ResetPasswordSchema, resetPassword } from '@/core/verifications';
import { getDb } from '@/db';
import { errorResponse, readJson, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** POST /api/auth/reset-password — check the reset code and set the new password. */
export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const limited = await rateLimit(`reset:${ip}`, 20, 60_000, { failClosed: true });
    if (!limited.allowed) return tooManyRequests(limited.retryAfterSeconds);

    const input = ResetPasswordSchema.parse(await readJson(req));
    const db = await getDb();
    await resetPassword(db, { email: input.email, code: input.code, password: input.password });
    return NextResponse.json({ ok: true, message: 'Password updated. You can log in now.' }, { status: 200 });
  } catch (err) {
    return errorResponse(err);
  }
}
