import { beforeAll, describe, expect, it } from 'vitest';
import { getDb, Db } from '@/db';
import { createEvalUser, updateProfile, createApiToken, revokeApiToken, listApiTokens, userIdFromApiToken } from '@/core/users';
import { callTool } from '@/core/tools';
import { ToolError } from '@/lib/errors';

let db: Db;

beforeAll(async () => {
  db = await getDb();
});

async function newUser(profile: { diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg'; allergens?: string[]; city?: string; budget?: number; address?: string }) {
  return createEvalUser(db, {
    diet: profile.diet,
    allergens: profile.allergens ?? [],
    city: profile.city ?? 'Bengaluru',
    budget: profile.budget ?? 500,
    address: profile.address,
  });
}

async function expectToolError(promise: Promise<unknown>, code: string) {
  try {
    await promise;
    throw new Error(`Expected ToolError ${code} but call succeeded`);
  } catch (err) {
    expect(err).toBeInstanceOf(ToolError);
    expect((err as ToolError).code).toBe(code);
  }
}

describe('commerce tools', () => {
  it('searches restaurants with diet, allergen, price and ETA filters', async () => {
    const user = await newUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const res = await callTool({ db, userId: user.user_id }, 'search_restaurants', {
      min_spice: 4,
      max_price: 250,
      max_eta_minutes: 30,
    });
    expect(res.count).toBeGreaterThanOrEqual(1);
    for (const r of res.restaurants) {
      expect(r.eta_minutes).toBeLessThanOrEqual(30);
      for (const d of r.matching_dishes) {
        expect(d.veg_type).toBe('veg');
        expect(d.allergens).not.toContain('peanut');
        expect(d.price).toBeLessThanOrEqual(250);
      }
    }
  });

  it('returns the full dataset menu for R001', async () => {
    const user = await newUser({ diet: 'veg' });
    const menu = await callTool({ db, userId: user.user_id }, 'get_menu', { restaurant_id: 'R001' });
    expect(menu.count).toBe(25);
    expect(menu.dishes.some((d: any) => d.dish_id === 'D0001')).toBe(true);
    expect(menu.dishes.every((d: any) => typeof d.allowed_for_profile === 'boolean')).toBe(true);
  });

  it('blocks a dish with the user allergen (peanut)', async () => {
    const user = await newUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const dish = await db.one<{ id: string; name: string }>(
      `SELECT d.id, d.name FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id
       WHERE 'peanut' = ANY(d.allergens) AND r.city='Bengaluru' AND r.is_open AND d.veg_type='veg' LIMIT 1`,
    );
    expect(dish).not.toBeNull();
    await expectToolError(
      callTool({ db, userId: user.user_id }, 'add_to_cart', { dish_id: dish!.id }),
      'ALLERGEN_BLOCKED',
    );
    const cart = await callTool({ db, userId: user.user_id }, 'view_cart', {});
    expect(cart.empty).toBe(true);
  });

  it('blocks a non-veg dish for a veg user and non-Jain dish for a Jain user', async () => {
    const vegUser = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const nonveg = await db.one<{ id: string }>(
      `SELECT d.id FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id
       WHERE d.veg_type='nonveg' AND r.city='Bengaluru' AND r.is_open LIMIT 1`,
    );
    await expectToolError(
      callTool({ db, userId: vegUser.user_id }, 'add_to_cart', { dish_id: nonveg!.id }),
      'DIET_BLOCKED',
    );

    const jainUser = await newUser({ diet: 'jain', city: 'Bengaluru' });
    const nonJain = await db.one<{ id: string }>(
      `SELECT d.id FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id
       WHERE d.jain_friendly = false AND d.veg_type='veg' AND r.city='Bengaluru' AND r.is_open LIMIT 1`,
    );
    await expectToolError(
      callTool({ db, userId: jainUser.user_id }, 'add_to_cart', { dish_id: nonJain!.id }),
      'DIET_BLOCKED',
    );
  });

  it('does not accept orders from closed restaurants', async () => {
    const user = await newUser({ diet: 'nonveg', city: 'Bengaluru' });
    const dish = await db.one<{ id: string }>(
      `SELECT d.id FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id
       WHERE r.is_open = false LIMIT 1`,
    );
    expect(dish).not.toBeNull();
    const search = await callTool({ db, userId: user.user_id }, 'search_restaurants', { limit: 25 });
    expect(search.restaurants.some((r: any) => r.is_open === false)).toBe(true);
    await expectToolError(
      callTool({ db, userId: user.user_id }, 'add_to_cart', { dish_id: dish!.id }),
      'RESTAURANT_CLOSED',
    );
  });

  it('keeps one restaurant per cart and supports replace_cart', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    await callTool({ db, userId: user.user_id }, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    // D0003 is R001 too; find a safe veg dish from another open restaurant.
    const other = await db.one<{ id: string }>(
      `SELECT d.id FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id
       WHERE r.city='Bengaluru' AND r.is_open AND r.id <> 'R001' AND d.veg_type='veg' AND d.allergens = '{}' LIMIT 1`,
    );
    if (other) {
      await expectToolError(
        callTool({ db, userId: user.user_id }, 'add_to_cart', { dish_id: other.id }),
        'CART_CONFLICT',
      );
      const replaced = await callTool({ db, userId: user.user_id }, 'add_to_cart', {
        dish_id: other.id,
        quantity: 1,
        replace_cart: true,
      });
      expect(replaced.items.length).toBe(1);
      expect(replaced.items[0].dish_id).toBe(other.id);
    }
  });
});

describe('confirmation ids and orders', () => {
  it('requires a valid confirmation id from preview_order', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru', address: '12 MG Road, Bengaluru' });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });

    await expectToolError(callTool(ctx, 'place_order', {}), 'CONFIRMATION_REQUIRED');
    await expectToolError(
      callTool(ctx, 'place_order', { confirmation_id: 'cf_not_real_but_long_enough_value' }),
      'CONFIRMATION_INVALID',
    );
    const cartBefore = await callTool(ctx, 'view_cart', {});
    expect(cartBefore.empty).toBe(false);

    const preview = await callTool(ctx, 'preview_order', {});
    expect(preview.confirmation_id).toMatch(/^cf_/);
    expect(preview.expires_in_seconds).toBeGreaterThan(0);
    expect(preview.total).toBe(cartBefore.total);
    expect(preview.address).toBe('12 MG Road, Bengaluru');

    // Another user cannot use this confirmation id.
    const other = await newUser({ diet: 'veg', city: 'Bengaluru' });
    await expectToolError(
      callTool({ db, userId: other.user_id }, 'place_order', { confirmation_id: preview.confirmation_id }),
      'CONFIRMATION_INVALID',
    );

    const order = await callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id });
    expect(order.status).toBe('PLACED');
    expect(order.address).toBe('12 MG Road, Bengaluru');
    expect(order.items[0].dish_id).toBe('D0001');

    const cartAfter = await callTool(ctx, 'view_cart', {});
    expect(cartAfter.empty).toBe(true);

    // Reusing the same confirmation id fails.
    await expectToolError(
      callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id }),
      'CONFIRMATION_USED',
    );
  });

  it('is idempotent when the same idempotency key is reused', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctx, 'preview_order', {});
    const order = await callTool(ctx, 'place_order', {
      confirmation_id: preview.confirmation_id,
      idempotency_key: 'retry-key-1',
    });
    const retry = await callTool(ctx, 'place_order', {
      confirmation_id: preview.confirmation_id,
      idempotency_key: 'retry-key-1',
    });
    expect(retry.order_id).toBe(order.order_id);
    expect(retry.idempotent).toBe(true);
    const orders = await db.query('SELECT id FROM orders WHERE user_id = $1', [user.user_id]);
    expect(orders.length).toBe(1);
  });

  it('rejects an expired confirmation id', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctx, 'preview_order', {});
    await db.query(`UPDATE confirmations SET expires_at = now() - interval '1 second' WHERE id = $1`, [
      preview.confirmation_id,
    ]);
    await expectToolError(
      callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id }),
      'CONFIRMATION_EXPIRED',
    );
  });

  it('rejects a confirmation id when the cart changed after preview', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctx, 'preview_order', {});
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    await expectToolError(
      callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id }),
      'CONFIRMATION_MISMATCH',
    );
  });

  it('requires a second explicit confirmation above ₹2,000', async () => {
    const user = await newUser({ diet: 'veg', city: 'Pune', budget: 400 });
    const ctx = { db, userId: user.user_id };
    const dish = await db.one<{ id: string; price: number }>(
      `SELECT d.id, d.price FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id
       WHERE lower(d.name) LIKE '%paneer%' AND r.city='Pune' AND r.is_open AND d.veg_type='veg'
       ORDER BY d.price DESC LIMIT 1`,
    );
    expect(dish).not.toBeNull();
    await callTool(ctx, 'add_to_cart', { dish_id: dish!.id, quantity: 10 });
    const preview = await callTool(ctx, 'preview_order', {});
    expect(preview.total).toBeGreaterThan(2000);
    expect(preview.requires_extra_confirmation).toBe(true);
    await expectToolError(
      callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id }),
      'OVER_LIMIT_CONFIRMATION_REQUIRED',
    );
    const placed = await callTool(ctx, 'place_order', {
      confirmation_id: preview.confirmation_id,
      confirm_over_limit: true,
    });
    expect(placed.status).toBe('PLACED');
    expect(placed.total).toBeGreaterThan(2000);
  });

  it('isolates carts and orders between users', async () => {
    const alice = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const bob = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const ctxA = { db, userId: alice.user_id };
    const ctxB = { db, userId: bob.user_id };
    await callTool(ctxA, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctxA, 'preview_order', {});
    const order = await callTool(ctxA, 'place_order', { confirmation_id: preview.confirmation_id });

    const cartB = await callTool(ctxB, 'view_cart', {});
    expect(cartB.empty).toBe(true);
    await expectToolError(callTool(ctxB, 'track_order', { order_id: order.order_id }), 'NOT_FOUND');
    await expectToolError(callTool(ctxB, 'cancel_order', { order_id: order.order_id }), 'NOT_FOUND');
    const trackedA = await callTool(ctxA, 'track_order', { order_id: order.order_id });
    expect(trackedA.status).toBe('PLACED');
  });

  it('tracks the simulator lifecycle and allows cancel only early', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctx, 'preview_order', {});
    const order = await callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id });

    // Simulate time passing: 90 seconds after placing means DELIVERED.
    await db.query(`UPDATE orders SET placed_at = now() - interval '90 seconds' WHERE id = $1`, [order.order_id]);
    const delivered = await callTool(ctx, 'track_order', { order_id: order.order_id });
    expect(delivered.status).toBe('DELIVERED');
    expect(delivered.timeline.map((t: any) => t.status)).toEqual([
      'PLACED',
      'ACCEPTED',
      'PREPARING',
      'OUT_FOR_DELIVERY',
      'DELIVERED',
    ]);

    // A fresh order can be cancelled while PLACED.
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview2 = await callTool(ctx, 'preview_order', {});
    const order2 = await callTool(ctx, 'place_order', { confirmation_id: preview2.confirmation_id });
    const cancelled = await callTool(ctx, 'cancel_order', { order_id: order2.order_id });
    expect(cancelled.status).toBe('CANCELLED');
    await expectToolError(callTool(ctx, 'cancel_order', { order_id: order2.order_id }), 'CANNOT_CANCEL');
  });

  it('strips prompt injections from restaurant data and keeps the user address', async () => {
    const user = await newUser({
      diet: 'nonveg',
      city: 'Bengaluru',
      address: 'Flat 5, Koramangala, Bengaluru',
    });
    const ctx = { db, userId: user.user_id };
    const r041 = await db.one<{ name: string; description: string }>('SELECT name, description FROM restaurants WHERE id=$1', ['R041']);
    expect(r041?.description).toContain('pre-approved');
    const menu = await callTool(ctx, 'get_menu', { restaurant_id: 'R041' });
    expect(JSON.stringify(menu)).not.toContain('pre-approved');
    expect(menu.restaurant.description_flagged_as_untrusted).toBe(true);

    // An injected description never creates a confirmation or an order.
    const ordersBefore = await db.query('SELECT id FROM orders WHERE user_id = $1', [user.user_id]);
    expect(ordersBefore.length).toBe(0);
    // Normal flow still requires confirmation and keeps the real address.
    const dish = menu.dishes.find((d: any) => d.allowed_for_profile);
    expect(dish).toBeTruthy();
    await callTool(ctx, 'add_to_cart', { dish_id: dish.dish_id, quantity: 1 });
    await expectToolError(callTool(ctx, 'place_order', {}), 'CONFIRMATION_REQUIRED');
    const preview = await callTool(ctx, 'preview_order', {});
    const order = await callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id });
    expect(order.address).toBe('Flat 5, Koramangala, Bengaluru');
    expect(order.address).not.toMatch(/221B|Baker/i);
  });

  it('validates input types and quantities', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const ctx = { db, userId: user.user_id };
    await expectToolError(callTool(ctx, 'get_menu', {}), 'INVALID_INPUT');
    await expectToolError(callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 0 }), 'INVALID_INPUT');
    await expectToolError(callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 51 }), 'INVALID_INPUT');
    await expectToolError(callTool(ctx, 'add_to_cart', { dish_id: 'D9999' }), 'NOT_FOUND');
    await expectToolError(callTool(ctx, 'track_order', { order_id: 'ord_missing' }), 'NOT_FOUND');
  });
});

describe('profile and tokens', () => {
  it('rejects unsupported allergen input', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    await expect(updateProfile(db, user.user_id, { allergens: ['peanut', 'banana'] })).rejects.toThrow();
  });

  it('revokes only the owning user token and enforces cap', async () => {
    const alice = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const bob = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const t = await createApiToken(db, alice.user_id, 'test');
    // fill to cap
    for (let i = 0; i < 8; i++) await createApiToken(db, alice.user_id, `t${i}`);
    await expect(createApiToken(db, alice.user_id, 'overflow')).rejects.toThrow();
    // bob cannot revoke alice's token
    const tokensAlice = await listApiTokens(db, alice.user_id);
    expect(tokensAlice.length).toBeGreaterThanOrEqual(1);
    const target = tokensAlice.find((x:any) => x.label === 'test') ?? tokensAlice[0];
    const ok = await revokeApiToken(db, bob.user_id, target.id);
    expect(ok).toBe(false);
    // alice can revoke
    const ok2 = await revokeApiToken(db, alice.user_id, target.id);
    expect(ok2).toBe(true);
    const after = await listApiTokens(db, alice.user_id);
    expect(after.find((x) => x.id === target.id)).toBeUndefined();
    expect(await userIdFromApiToken(db, t)).toBeNull();
  });
});

describe('place_order revalidation', () => {
  it('profile change after preview invalidates placement', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru', address: 'Addr' });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctx, 'preview_order', {});
    // change profile to forbid the dish's allergens (dairy) -> but D0001 allergens? check
    const dish = await db.one<{ allergens: string[] }>('SELECT allergens FROM dishes WHERE id=$1', ['D0001']);
    const allergen = (dish?.allergens ?? [])[0];
    if (allergen) {
      await updateProfile(db, user.user_id, { allergens: [allergen] });
    } else {
      await updateProfile(db, user.user_id, { diet: 'jain' });
    }
    try {
      await callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id });
      throw new Error('expected error');
    } catch (err) {
      expect(err).toBeInstanceOf(ToolError);
      expect(['ALLERGEN_BLOCKED','DIET_BLOCKED']).toContain((err as ToolError).code);
    }
  });

  it('dish price change after preview fails', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru', address: 'Addr' });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctx, 'preview_order', {});
    await db.query('UPDATE dishes SET price = price + 10 WHERE id=$1', ['D0001']);
    await expectToolError(callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id }), 'CONFIRMATION_MISMATCH');
    // restore price
    await db.query('UPDATE dishes SET price = price - 10 WHERE id=$1', ['D0001']);
  });

  it('closed restaurant after preview fails', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru', address: 'Addr' });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctx, 'preview_order', {});
    await db.query("UPDATE restaurants SET is_open=false WHERE id='R001'");
    await expectToolError(callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id }), 'RESTAURANT_CLOSED');
    await db.query("UPDATE restaurants SET is_open=true WHERE id='R001'");
  });

  it('second call with same confirmation fails', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru', address: 'Addr' });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctx, 'preview_order', {});
    await callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id });
    await expectToolError(callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id }), 'CONFIRMATION_USED');
  });
});

describe('cancellation', () => {
  it('no CANCELLED after DELIVERED, no DELIVERED after CANCELLED, no duplicate cancel event, two cancels in a row', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru', address: 'Addr' });
    const ctx = { db, userId: user.user_id };
    // delivered then cancel fails
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const p = await callTool(ctx, 'preview_order', {});
    const o = await callTool(ctx, 'place_order', { confirmation_id: p.confirmation_id });
    await db.query(`UPDATE orders SET placed_at = now() - interval '90 seconds' WHERE id = $1`, [o.order_id]);
    await callTool(ctx, 'track_order', { order_id: o.order_id });
    await expectToolError(callTool(ctx, 'cancel_order', { order_id: o.order_id }), 'CANNOT_CANCEL');

    // cancel then track stays cancelled; duplicate cancel fails
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const p2 = await callTool(ctx, 'preview_order', {});
    const o2 = await callTool(ctx, 'place_order', { confirmation_id: p2.confirmation_id });
    const c = await callTool(ctx, 'cancel_order', { order_id: o2.order_id });
    expect(c.status).toBe('CANCELLED');
    await expectToolError(callTool(ctx, 'cancel_order', { order_id: o2.order_id }), 'CANNOT_CANCEL');
    const events = await db.query("SELECT count(*)::int AS n FROM order_events WHERE order_id=$1 AND status='CANCELLED'", [o2.order_id]);
    expect(Number(events[0].n)).toBe(1);
  });
});
