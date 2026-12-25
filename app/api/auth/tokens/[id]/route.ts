import { NextRequest, NextResponse } from 'next/server';
import { sessionUserId } from '@/auth/http';
import { getDb } from '@/db';
import { revokeApiToken } from '@/core/users';
import { errorResponse, unauthorized } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    const userId = await sessionUserId(req);
    if (!userId) return unauthorized();
    const { id } = await ctx.params;
    const db = await getDb();
    const ok = await revokeApiToken(db, userId, id);
    if (!ok) return NextResponse.json({ error: { code: 'NOT_FOUND', message: 'Token not found.' } }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (err) {
    return errorResponse(err);
  }
}