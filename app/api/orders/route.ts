import { NextRequest, NextResponse } from 'next/server';
import { sessionUserId } from '@/auth/http';
import { getCartView } from '@/core/cart';
import { listOrders } from '@/core/orders';
import { getDb } from '@/db';
import { errorResponse, unauthorized } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const userId = await sessionUserId(req);
    if (!userId) return unauthorized();
    const db = await getDb();
    const [cart, orders] = await Promise.all([getCartView(db, userId), listOrders(db, userId, 20)]);
    return NextResponse.json({ cart, orders });
  } catch (err) {
    return errorResponse(err);
  }
}
