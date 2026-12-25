import { randomBytes } from 'node:crypto';
import type { Db } from '@/db';
import { config } from '@/lib/config';

export interface ConfirmationRow {
  id: string;
  user_id: string;
  cart_hash: string;
  total: number;
  address: string | null;
  expires_at: Date;
  used_at: Date | null;
  order_id: string | null;
  created_at: Date;
}

/**
 * Confirmation ids are server-side, random (192 bits) and time-limited.
 * They are created only by preview_order and consumed only by place_order.
 */
export async function createConfirmation(
  db: Db,
  input: { userId: string; cartHash: string; total: number; address?: string; ttlSeconds?: number },
): Promise<ConfirmationRow> {
  const ttl = input.ttlSeconds ?? config.confirmationTtlSeconds;
  const id = `cf_${randomBytes(24).toString('base64url')}`;
  const expiresAt = new Date(Date.now() + ttl * 1000);
  const row = await db.one<ConfirmationRow>(
    `INSERT INTO confirmations (id, user_id, cart_hash, total, address, expires_at)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [id, input.userId, input.cartHash, input.total, input.address ?? null, expiresAt],
  );
  return row!;
}

export async function getConfirmation(db: Db, id: string): Promise<ConfirmationRow | null> {
  return db.one<ConfirmationRow>('SELECT * FROM confirmations WHERE id = $1', [id]);
}
