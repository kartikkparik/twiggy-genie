import { NextRequest, NextResponse } from 'next/server';
import { sessionUserId } from '@/auth/http';
import { cancelOrder, trackOrder } from '@/core/orders';
import { getDb } from '@/db';
import { errorResponse, unauthorized } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, ctx: Ctx) {
  try {
    const userId = await sessionUserId(req);
    if (!userId) return unauthorized();
    const { id } = await ctx.params;
    const db = await getDb();
    return NextResponse.json({ order: await trackOrder(db, userId, id) });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Cancel the order (only while PLACED or ACCEPTED). */
export async function DELETE(req: NextRequest, ctx: Ctx) {
  try {
    const userId = await sessionUserId(req);
    if (!userId) return unauthorized();
    const { id } = await ctx.params;
    const db = await getDb();
    return NextResponse.json({ order: await cancelOrder(db, userId, id) });
  } catch (err) {
    return errorResponse(err);
  }
}
