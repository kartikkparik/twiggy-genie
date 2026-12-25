import { NextRequest, NextResponse } from 'next/server';
import { signSessionToken } from '@/auth/jwt';
import { setSessionCookie } from '@/auth/http';
import { createUser, getUser, SignupSchema } from '@/core/users';
import { getDb } from '@/db';
import { errorResponse, readJson, tooManyRequests } from '@/lib/http';
import { rateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  try {
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
    const limited = rateLimit(`signup:${ip}`, 20);
    if (!limited.allowed) return tooManyRequests(limited.retryAfterSeconds);

    const input = SignupSchema.parse(await readJson(req));
    const db = await getDb();
    const user = await createUser(db, input);
    const full = await getUser(db, user.id);
    const token = await signSessionToken(user.id);
    const res = NextResponse.json({ user: full }, { status: 201 });
    setSessionCookie(res, token);
    return res;
  } catch (err) {
    return errorResponse(err);
  }
}
