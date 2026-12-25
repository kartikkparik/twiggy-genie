import type { Db } from '@/db';
import { config } from '@/lib/config';
import { ORDER_FLOW, OrderStatus } from './types';

export interface OrderRow {
  id: string;
  user_id: string;
  restaurant_id: string;
  restaurant_name: string;
  status: OrderStatus;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  address: string;
  eta_minutes: number;
  items: unknown;
  idempotency_key: string | null;
  confirmation_id: string | null;
  placed_at: Date;
  cancelled_at: Date | null;
  created_at: Date;
}

/** Work out what the status should be from the time since the order was placed. */
export function simulatedStatus(order: Pick<OrderRow, 'status' | 'placed_at'>, now = Date.now()): OrderStatus {
  if (order.status === 'CANCELLED' || order.status === 'DELIVERED') return order.status;
  const elapsed = (now - new Date(order.placed_at).getTime()) / 1000;
  const sim = config.simulator;
  if (elapsed >= sim.delivered) return 'DELIVERED';
  if (elapsed >= sim.outForDelivery) return 'OUT_FOR_DELIVERY';
  if (elapsed >= sim.preparing) return 'PREPARING';
  if (elapsed >= sim.accept) return 'ACCEPTED';
  return 'PLACED';
}

/**
 * Persist any simulator-driven status changes for this order and return the
 * latest row. Called whenever an order is read.
 */
export async function syncOrderStatus(db: Db, order: OrderRow, now = Date.now()): Promise<OrderRow> {
  if (order.status === 'CANCELLED' || order.status === 'DELIVERED') return order;
  const target = simulatedStatus(order, now);
  if (target === order.status) return order;

  const fromIdx = ORDER_FLOW.indexOf(order.status);
  const toIdx = ORDER_FLOW.indexOf(target);
  if (toIdx <= fromIdx) return order;
  const steps = ORDER_FLOW.slice(fromIdx + 1, toIdx + 1);
  // Record each intermediate step only if it is not already present (idempotent).
  for (const step of steps) {
    const existing = await db.one<{ id: number }>(
      'SELECT id FROM order_events WHERE order_id = $1 AND status = $2 LIMIT 1',
      [order.id, step],
    );
    if (!existing) {
      await db.query('INSERT INTO order_events (order_id, status, note) VALUES ($1,$2,$3)', [
        order.id,
        step,
        stepNote(step),
      ]);
    }
  }
  // Conditional update: only advance from the current status.
  const updated = await db.one<OrderRow>(
    'UPDATE orders SET status = $2 WHERE id = $1 AND status = $3 RETURNING *',
    [order.id, target, order.status],
  );
  if (!updated) {
    // Concurrent update happened; reload.
    const reloaded = await db.one<OrderRow>('SELECT * FROM orders WHERE id = $1', [order.id]);
    return reloaded ?? order;
  }
  return updated;
}

function stepNote(status: OrderStatus): string {
  switch (status) {
    case 'ACCEPTED':
      return 'Restaurant accepted your order.';
    case 'PREPARING':
      return 'Your food is being prepared.';
    case 'OUT_FOR_DELIVERY':
      return 'Rider picked up your order.';
    case 'DELIVERED':
      return 'Order delivered. Enjoy!';
    default:
      return 'Order placed.';
  }
}
