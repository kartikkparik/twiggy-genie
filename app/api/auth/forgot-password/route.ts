import { NextRequest, NextResponse } from 'next/server';
import { EmailOnlySchema, startPasswordReset } from '@/core/verifications';
import { getDb } from '@/db';
import { errorResponse, readJson, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * POST /api/auth/forgot-password
 * Sends a reset code if the account exists. Always returns the same generic
 * response for known and unknown emails.
 */
export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const limited = await rateLimit(`forgot:${ip}`, 10, 60_000, { failClosed: true });
    if (!limited.allowed) return tooManyRequests(limited.retryAfterSeconds);

    const input = EmailOnlySchema.parse(await readJson(req));
    const db = await getDb();
    const result = await startPasswordReset(db, input.email);
    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    return errorResponse(err);
  }
}
