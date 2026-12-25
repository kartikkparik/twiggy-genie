import { beforeAll, describe, expect, it } from 'vitest';
import { getDb, Db } from '@/db';
import { createEvalUser } from '@/core/users';
import { callTool } from '@/core/tools';
import { ToolError } from '@/lib/errors';

const hasDb = !!process.env.DATABASE_URL;

describe.skipIf(!hasDb)('concurrency (real Postgres)', () => {
  let db: Db;

  beforeAll(async () => {
    db = await getDb();
  });

  it('same-confirmation race: only one order succeeds', async () => {
    const user = await createEvalUser(db, { diet: 'veg', city: 'Bengaluru', address: 'Addr', budget: 500, allergens: [] });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctx, 'preview_order', {});

    const results = await Promise.allSettled([
      callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id }),
      callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id }),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled').length;
    const rejected = results.filter((r) => r.status === 'rejected').length;
    expect(fulfilled).toBe(1);
    expect(rejected).toBe(1);
    const rej = results.find((r) => r.status === 'rejected') as PromiseRejectedResult;
    expect(rej.reason).toBeInstanceOf(ToolError);
  });

  it('failed placement leaves no partial order row', async () => {
    const user = await createEvalUser(db, { diet: 'veg', city: 'Bengaluru', address: 'Addr', budget: 500, allergens: [] });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctx, 'preview_order', {});
    // mutate cart after preview -> placement must fail with mismatch
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    await expect(
      callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id }),
    ).rejects.toBeInstanceOf(ToolError);
    const orders = await db.query('SELECT id FROM orders WHERE user_id = $1', [user.user_id]);
    expect(orders.length).toBe(0);
    // cart still has items (not cleared by failed placement)
    const cart = await callTool(ctx, 'view_cart', {});
    expect(cart.empty).toBe(false);
  });

  it('duplicate-idempotency race: same order returned, one row', async () => {
    const user = await createEvalUser(db, { diet: 'veg', city: 'Bengaluru', address: 'Addr', budget: 500, allergens: [] });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview1 = await callTool(ctx, 'preview_order', {});
    const preview2 = await callTool(ctx, 'preview_order', {});
    const key = 'concurrency-key-' + Date.now();

    const [r1, r2] = await Promise.allSettled([
      callTool(ctx, 'place_order', { confirmation_id: preview1.confirmation_id, idempotency_key: key }),
      callTool(ctx, 'place_order', { confirmation_id: preview2.confirmation_id, idempotency_key: key }),
    ]);
    const ids = [r1, r2]
      .filter((r) => r.status === 'fulfilled')
      .map((r) => (r as PromiseFulfilledResult<any>).value.order_id);
    // At least one succeeded; both fulfilled should agree on order_id
    expect(ids.length).toBeGreaterThanOrEqual(1);
    if (ids.length === 2) expect(ids[0]).toBe(ids[1]);
    const orders = await db.query('SELECT id FROM orders WHERE user_id = $1 AND idempotency_key = $2', [user.user_id, key]);
    expect(orders.length).toBe(1);
  });
});
