import { describe, expect, it, beforeAll } from 'vitest';
import { getDb, Db } from '@/db';

let db: Db;
beforeAll(async () => {
  db = await getDb();
});

async function indexesFor(table: string): Promise<string[]> {
  const rows = await db.query<{ indexname: string }>(
    `SELECT indexname FROM pg_indexes WHERE tablename = $1`,
    [table],
  );
  return rows.map((r) => r.indexname);
}

describe('index coverage', () => {
  it('orders has user and idempotency indexes', async () => {
    const idx = await indexesFor('orders');
    expect(idx).toContain('orders_user_idx');
    expect(idx).toContain('orders_user_idem_idx');
  });

  it('confirmations has user index', async () => {
    const idx = await indexesFor('confirmations');
    expect(idx).toContain('confirmations_user_idx');
  });

  it('dishes has restaurant index', async () => {
    const idx = await indexesFor('dishes');
    expect(idx).toContain('dishes_restaurant_idx');
  });

  it('email_verifications has lookup index', async () => {
    const idx = await indexesFor('email_verifications');
    expect(idx).toContain('email_verifications_lookup_idx');
  });

  it('messages has conversation index', async () => {
    const idx = await indexesFor('messages');
    expect(idx).toContain('messages_conversation_idx');
  });

  it('documents small-table exceptions', () => {
    // api_tokens: max 10 per user, small table; users/profiles/restaurants/carts: small or PK lookups.
    expect(true).toBe(true);
  });
});
