import { NextRequest, NextResponse } from 'next/server';
import { sessionUserId } from '@/auth/http';
import { getDb } from '@/db';
import { listApiTokens } from '@/core/users';
import { errorResponse, unauthorized } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const userId = await sessionUserId(req);
    if (!userId) return unauthorized();
    const db = await getDb();
    const tokens = await listApiTokens(db, userId);
    return NextResponse.json({
      tokens: tokens.map((t) => ({
        id: t.id,
        name: t.label,
        created_at: t.created_at,
        last_used_at: null,
      })),
    });
  } catch (err) {
    return errorResponse(err);
  }
}
