import { NextRequest, NextResponse } from 'next/server';
import { sessionUserId } from '@/auth/http';
import { clearCart, getCartView } from '@/core/cart';
import { createApiToken, getUser, ProfileInputSchema, updateProfile } from '@/core/users';
import { getDb } from '@/db';
import { errorResponse, readJson, unauthorized } from '@/lib/http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  try {
    const userId = await sessionUserId(req);
    if (!userId) return unauthorized();
    const db = await getDb();
    const user = await getUser(db, userId);
    if (!user) return unauthorized('Session user no longer exists.');
    return NextResponse.json({ user });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const userId = await sessionUserId(req);
    if (!userId) return unauthorized();
    const input = ProfileInputSchema.parse(await readJson(req));
    const db = await getDb();
    const before = await getUser(db, userId);
    const updated = await updateProfile(db, userId, input);
    // A cart holds dishes from one restaurant. If the delivery city changes to
    // another city, drop a cart whose restaurant is not in the new city.
    if (before && before.profile.city !== updated.city) {
      const cart = await getCartView(db, userId);
      if (cart.restaurant && cart.restaurant.city !== updated.city) await clearCart(db, userId);
    }
    const user = await getUser(db, userId);
    return NextResponse.json({ user });
  } catch (err) {
    return errorResponse(err);
  }
}

/** Optional helper for the web app: create an MCP token for the logged-in user. */
export async function POST(req: NextRequest) {
  try {
    const userId = await sessionUserId(req);
    if (!userId) return unauthorized();
    const db = await getDb();
    const token = await createApiToken(db, userId, 'web');
    return NextResponse.json({ token }, { status: 201 });
  } catch (err) {
    return errorResponse(err);
  }
}
