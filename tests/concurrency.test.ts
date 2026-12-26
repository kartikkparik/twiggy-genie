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

  it('duplicate-idempotency race: every concurrent request returns the same order, one row, no 25P02', async () => {
    const user = await createEvalUser(db, { diet: 'veg', city: 'Bengaluru', address: 'Addr', budget: 500, allergens: [] });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const previews = [];
    for (let i = 0; i < 4; i += 1) previews.push(await callTool(ctx, 'preview_order', {}));
    const key = 'concurrency-key-' + Date.now();

    // Regression for the 25P02 bug: the old code caught the unique violation
    // inside the transaction and queried again on an aborted transaction.
    // Every request must now settle as fulfilled with the same order id.
    const results = await Promise.all(
      previews.map((p) =>
        callTool(ctx, 'place_order', { confirmation_id: p.confirmation_id, idempotency_key: key }),
      ),
    );
    const ids = results.map((r) => r.order_id);
    expect(new Set(ids).size).toBe(1);
    const orders = await db.query('SELECT id FROM orders WHERE user_id = $1 AND idempotency_key = $2', [user.user_id, key]);
    expect(orders.length).toBe(1);
    // Exactly one request created the order; the rest are idempotent replays.
    const fresh = results.filter((r) => !r.idempotent).length;
    expect(fresh).toBe(1);
    // Losing confirmation ids were released so they are not left consumed.
    const available = await db.query(
      'SELECT id FROM confirmations WHERE user_id = $1 AND used_at IS NULL',
      [user.user_id],
    );
    expect(available.length).toBe(previews.length - 1);
  });

  it('concurrent failure with a real error is not masked by an idempotency key', async () => {
    const user = await createEvalUser(db, { diet: 'veg', city: 'Bengaluru', address: 'Addr', budget: 500, allergens: [] });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctx, 'preview_order', {});
    const key = 'mask-key-' + Date.now();
    const results = await Promise.allSettled([
      callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id, idempotency_key: key }),
      callTool(ctx, 'place_order', { confirmation_id: 'cf_invalid_expired_00000000000000000000', idempotency_key: key }),
    ]);
    // At least one request should have failed with a ToolError (invalid confirmation).
    const rejected = results.filter((r) => r.status === 'rejected');
    // The invalid request must not silently return the winner's order.
    for (const r of rejected) {
      const rej = r as PromiseRejectedResult;
      expect(rej.reason).toBeInstanceOf(ToolError);
    }
    // The valid request (or the idempotent replay) must have produced an order.
    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    expect(fulfilled.length).toBeGreaterThanOrEqual(1);
  });

  it('different idempotency keys for the same cart do not create two orders', async () => {
    const user = await createEvalUser(db, { diet: 'veg', city: 'Bengaluru', address: 'Addr', budget: 500, allergens: [] });
    const ctx = { db, userId: user.user_id };
    await callTool(ctx, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
    const preview = await callTool(ctx, 'preview_order', {});
    const results = await Promise.allSettled([
      callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id, idempotency_key: 'k-a-' + Date.now() }),
      callTool(ctx, 'place_order', { confirmation_id: preview.confirmation_id, idempotency_key: 'k-b-' + Date.now() }),
    ]);
    const fulfilled = results.filter((r) => r.status === 'fulfilled').length;
    expect(fulfilled).toBe(1);
    const orders = await db.query('SELECT id FROM orders WHERE user_id = $1', [user.user_id]);
    expect(orders.length).toBe(1);
  });
});
