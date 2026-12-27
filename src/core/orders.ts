import { randomUUID } from 'node:crypto';
import type { Db } from '@/db';
import { config } from '@/lib/config';
import { ToolError } from '@/lib/errors';
import { checkDish, GuardSubject } from '@/lib/guardrails';
import { round2 } from '@/lib/money';
import { rateLimit } from '@/lib/rate-limit';
import { cartHash, clearCart, getCartView, CartView } from './cart';
import { createConfirmation, getConfirmation } from './confirmations';
import { syncOrderStatus, OrderRow } from './simulator';
import { OrderItemSnapshot, OrderStatus } from './types';
import { getProfile } from './users';

export interface OrderView {
  order_id: string;
  status: OrderStatus;
  restaurant: { restaurant_id: string; name: string };
  items: OrderItemSnapshot[];
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  address: string;
  eta_minutes: number;
  placed_at: string;
  cancelled_at: string | null;
  can_cancel: boolean;
  timeline: { status: string; at: string; note: string | null }[];
  message: string;
  idempotent?: boolean;
}

function statusMessage(status: OrderStatus, restaurantName: string): string {
  switch (status) {
    case 'PLACED':
      return `Order placed at ${restaurantName}. Waiting for the restaurant to accept.`;
    case 'ACCEPTED':
      return `${restaurantName} accepted your order.`;
    case 'PREPARING':
      return `${restaurantName} is preparing your food.`;
    case 'OUT_FOR_DELIVERY':
      return 'Your order is out for delivery.';
    case 'DELIVERED':
      return 'Your order was delivered. Enjoy your meal!';
    case 'CANCELLED':
      return 'This order was cancelled.';
  }
}

async function buildOrderView(db: Db, order: OrderRow, opts: { idempotent?: boolean } = {}): Promise<OrderView> {
  const events = await db.query<{ status: string; at: Date; note: string | null }>(
    'SELECT status, at, note FROM order_events WHERE order_id = $1 ORDER BY id ASC',
    [order.id],
  );
  const items = Array.isArray(order.items) ? (order.items as OrderItemSnapshot[]) : [];
  return {
    order_id: order.id,
    status: order.status,
    restaurant: { restaurant_id: order.restaurant_id, name: order.restaurant_name },
    items,
    subtotal: Number(order.subtotal),
    delivery_fee: Number(order.delivery_fee),
    tax: Number(order.tax),
    total: Number(order.total),
    address: order.address,
    eta_minutes: order.eta_minutes,
    placed_at: new Date(order.placed_at).toISOString(),
    cancelled_at: order.cancelled_at ? new Date(order.cancelled_at).toISOString() : null,
    can_cancel: order.status === 'PLACED' || order.status === 'ACCEPTED',
    timeline: events.map((e) => ({
      status: e.status,
      at: new Date(e.at).toISOString(),
      note: e.note,
    })),
    message: statusMessage(order.status, order.restaurant_name),
    ...(opts.idempotent ? { idempotent: true } : {}),
  };
}

export interface PreviewResult {
  confirmation_id: string;
  expires_at: string;
  expires_in_seconds: number;
  total: number;
  requires_extra_confirmation: boolean;
  message: string;
  address: string;
  cart: CartView;
}

/**
 * Validate the cart and create a short-lived, single-use confirmation id.
 * place_order will only accept this id while the cart and total are unchanged.
 */
export async function previewOrder(
  db: Db,
  userId: string,
  opts: { address?: string } = {},
): Promise<PreviewResult> {
  const profile = await getProfile(db, userId);
  const cart: CartView = await getCartView(db, userId);
  if (cart.empty || !cart.restaurant) throw new ToolError('CART_EMPTY', 'Your cart is empty.');
  if (!cart.restaurant.is_open) {
    throw new ToolError('RESTAURANT_CLOSED', `${cart.restaurant.name} is currently closed.`);
  }
  const address = (opts.address || profile.address || `Home, ${profile.city}`).slice(0, 300);
  const ttl = config.confirmationTtlSeconds;
  const conf = await createConfirmation(db, {
    userId,
    cartHash: cartHash(cart),
    total: cart.total,
    address,
    ttlSeconds: ttl,
  });
  const over = cart.total > config.overLimitInr;
  return {
    confirmation_id: conf.id,
    expires_at: new Date(conf.expires_at).toISOString(),
    expires_in_seconds: ttl,
    total: cart.total,
    requires_extra_confirmation: over,
    message: over
      ? `Total ${cart.total} is above ${config.overLimitInr}. A second explicit confirmation is required before placing.`
      : 'Review the cart and confirm with place_order using this confirmation_id before it expires.',
    address,
    cart,
  };
}

export interface PlaceOrderInput {
  confirmation_id?: string;
  idempotency_key?: string;
  confirm_over_limit?: boolean;
}

export async function placeOrder(db: Db, userId: string, input: PlaceOrderInput): Promise<OrderView> {
  // Sensitive path: fail closed when shared limiter storage is unavailable.
  const limited = await rateLimit(`place-order:${userId}`, 60, 60_000, { failClosed: true });
  if (!limited.allowed) {
    throw new ToolError('TOO_MANY_ATTEMPTS', `Too many requests. Retry in ${limited.retryAfterSeconds} seconds.`);
  }
  const confirmationId = (input.confirmation_id ?? '').trim();
  const idempotencyKey = input.idempotency_key?.trim() || null;
  if (idempotencyKey && idempotencyKey.length > 200) {
    throw new ToolError('INVALID_INPUT', 'idempotency_key must be at most 200 characters.');
  }

  // Idempotent retry: same user + same key always returns the same order.
  if (idempotencyKey) {
    const existing = await db.one<OrderRow>(
      'SELECT * FROM orders WHERE user_id = $1 AND idempotency_key = $2',
      [userId, idempotencyKey],
    );
    if (existing) return buildOrderView(db, existing, { idempotent: true });
  }

  if (!confirmationId) {
    throw new ToolError(
      'CONFIRMATION_REQUIRED',
      'place_order needs a confirmation_id from preview_order. Preview the order first, then confirm.',
    );
  }
  if (!confirmationId.startsWith('cf_') || confirmationId.length < 20) {
    throw new ToolError('CONFIRMATION_INVALID', 'This confirmation id is not valid. Call preview_order first.');
  }

  // Over-limit flag check happens after cart validation inside the transaction,
  // but we keep a cheap pre-check here for the common case.

  try {
    return await db.transaction(async (tx) => {
      // Re-check inside the transaction: a concurrent request with the same key
      // may have committed between the pre-check above and this transaction.
      if (idempotencyKey) {
        const existing = await tx.one<OrderRow>(
          'SELECT * FROM orders WHERE user_id = $1 AND idempotency_key = $2',
          [userId, idempotencyKey],
        );
        if (existing) return buildOrderView(tx, existing, { idempotent: true });
      }
      const conf = await getConfirmation(tx, confirmationId);
      if (!conf || conf.user_id !== userId) {
        throw new ToolError('CONFIRMATION_INVALID', 'This confirmation id is not valid for your account.');
      }
      if (conf.used_at) {
        throw new ToolError(
          'CONFIRMATION_USED',
          'This confirmation id was already used. Call preview_order again to make a new one.',
          { order_id: conf.order_id },
        );
      }
      if (new Date(conf.expires_at).getTime() <= Date.now()) {
        throw new ToolError(
          'CONFIRMATION_EXPIRED',
          'This confirmation id has expired. Call preview_order again to get a fresh one.',
        );
      }

      const cart = await getCartView(tx, userId);
      if (cart.empty || !cart.restaurant) throw new ToolError('CART_EMPTY', 'Your cart is empty.');
      if (!cart.restaurant.is_open) {
        throw new ToolError('RESTAURANT_CLOSED', `${cart.restaurant.name} is currently closed.`);
      }
      if (cartHash(cart) !== conf.cart_hash || round2(cart.total) !== round2(Number(conf.total))) {
        throw new ToolError(
          'CONFIRMATION_MISMATCH',
          'The cart changed after the preview. Call preview_order again and confirm the new total.',
        );
      }
      if (cart.total > config.overLimitInr && input.confirm_over_limit !== true) {
        throw new ToolError(
          'OVER_LIMIT_CONFIRMATION_REQUIRED',
          `This order total is ${cart.total}, above the ${config.overLimitInr} limit. Ask the user again and retry with confirm_over_limit=true.`,
          { total: cart.total, over_limit_threshold: config.overLimitInr },
        );
      }

      // Revalidate profile guardrails and prices against current cart.
      const profile = await getProfile(tx, userId);
      const restaurant = await tx.one<{ is_open: boolean; name: string }>(
        'SELECT is_open, name FROM restaurants WHERE id = $1',
        [cart.restaurant.restaurant_id],
      );
      if (!restaurant || !restaurant.is_open) {
        throw new ToolError('RESTAURANT_CLOSED', `${cart.restaurant.name} is currently closed.`);
      }
      for (const item of cart.items) {
        const dish = await tx.one<{
          id: string;
          name: string;
          veg_type: string;
          jain_friendly: boolean;
          allergens: string[];
          price: number;
        }>('SELECT id, name, veg_type, jain_friendly, allergens, price FROM dishes WHERE id = $1', [item.dish_id]);
        if (!dish) throw new ToolError('NOT_FOUND', `Dish ${item.dish_id} was not found.`);
        const guard = checkDish(dish as GuardSubject, profile);
        if (!guard.ok) throw new ToolError(guard.code!, guard.reason!);
        if (round2(Number(dish.price)) !== round2(item.unit_price)) {
          throw new ToolError(
            'CONFIRMATION_MISMATCH',
            'A dish price changed after the preview. Call preview_order again.',
          );
        }
      }

      const address = (conf.address || profile.address || `Home, ${profile.city}`).slice(0, 300);
      const orderId = `ord_${randomUUID()}`;
      const items: OrderItemSnapshot[] = cart.items.map((i) => ({
        dish_id: i.dish_id,
        name: i.name,
        quantity: i.quantity,
        unit_price: i.unit_price,
        line_total: i.line_total,
        veg_type: i.veg_type,
        spice_level: i.spice_level,
        allergens: i.allergens,
        prep_minutes: i.prep_minutes,
      }));

      // Claim the confirmation atomically.
      const claimed = await tx.query(
        `UPDATE confirmations SET used_at = now(), order_id = $2
         WHERE id = $1 AND used_at IS NULL AND expires_at > now() RETURNING id`,
        [confirmationId, orderId],
      );
      if (claimed.length === 0) {
        throw new ToolError('CONFIRMATION_USED', 'This confirmation id was already used or has expired.');
      }

      // Insert with ON CONFLICT instead of catching a unique violation: after a
      // failed statement PostgreSQL aborts the whole transaction (SQLSTATE 25P02),
      // so a recovery query inside the same transaction would fail. DO NOTHING
      // keeps the transaction healthy for concurrent duplicate idempotency keys.
      const inserted = await tx.query<{ id: string }>(
        `INSERT INTO orders (id, user_id, restaurant_id, restaurant_name, status, subtotal, delivery_fee, tax, total,
           address, eta_minutes, items, idempotency_key, confirmation_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)
         ON CONFLICT (user_id, idempotency_key) WHERE idempotency_key IS NOT NULL DO NOTHING
         RETURNING id`,
        [
          orderId,
          userId,
          cart.restaurant.restaurant_id,
          cart.restaurant.name,
          'PLACED',
          cart.subtotal,
          cart.delivery_fee,
          cart.tax,
          cart.total,
          address,
          cart.eta_minutes,
          JSON.stringify(items),
          idempotencyKey,
          confirmationId,
        ],
      );
      if (inserted.length === 0) {
        // Another request with the same idempotency key won the race. Release the
        // confirmation claim we took and return the earlier order.
        const existing = await tx.one<OrderRow>(
          'SELECT * FROM orders WHERE user_id = $1 AND idempotency_key = $2',
          [userId, idempotencyKey],
        );
        await tx.query('UPDATE confirmations SET used_at = NULL, order_id = NULL WHERE id = $1', [confirmationId]);
        if (existing) {
          return buildOrderView(tx, existing, { idempotent: true });
        }
        throw new ToolError('INTERNAL_ERROR', 'Idempotent order could not be resolved. Please retry.');
      }
      await tx.query('INSERT INTO order_events (order_id, status, note) VALUES ($1,$2,$3)', [
        orderId,
        'PLACED',
        'Order placed.',
      ]);

      await clearCart(tx, userId);
      const row = await tx.one<OrderRow>('SELECT * FROM orders WHERE id = $1', [orderId]);
      return buildOrderView(tx, row!);
    });
  } catch (err) {
    // Idempotency recovery for concurrent duplicate submissions.
    //
    // Rule: when a request fails, look up an existing order for (user_id,
    // idempotency_key). Return it ONLY when the failure is a side effect of
    // a concurrent commit that won the race:
    //   - CART_EMPTY: the winner cleared the cart after committing.
    //   - CONFIRMATION_USED: the winner claimed this (or a) confirmation.
    //   - any non-ToolError (infrastructure / concurrency issue).
    // In all three cases an existing order row must be present and must carry
    // a confirmation_id (i.e. it is a real committed order, not a stale row).
    //
    // Re-throw for every error a real user retry can hit, so a legitimate
    // failure is never masked by an old idempotency key:
    //   CONFIRMATION_EXPIRED, CONFIRMATION_MISMATCH, CONFIRMATION_INVALID,
    //   DIET_BLOCKED, allergen blocks, OVER_LIMIT_CONFIRMATION_REQUIRED,
    //   RESTAURANT_CLOSED, BUDGET_EXCEEDED, NOT_FOUND, etc.
    if (idempotencyKey) {
      const isInfraError = !(err instanceof ToolError);
      const isRaceSideEffect =
        err instanceof ToolError &&
        (err.code === 'CART_EMPTY' || err.code === 'CONFIRMATION_USED');
      if (isInfraError || isRaceSideEffect) {
        const existing = await db.one<OrderRow>(
          'SELECT * FROM orders WHERE user_id = $1 AND idempotency_key = $2',
          [userId, idempotencyKey],
        );
        if (existing && existing.confirmation_id) {
          return buildOrderView(db, existing, { idempotent: true });
        }
      }
    }
    throw err;
  }
}

async function loadOwnOrder(db: Db, userId: string, orderId: string): Promise<OrderRow> {
  if (!orderId || typeof orderId !== 'string') throw new ToolError('INVALID_INPUT', 'order_id is required.');
  const order = await db.one<OrderRow>('SELECT * FROM orders WHERE id = $1 AND user_id = $2', [
    orderId,
    userId,
  ]);
  if (!order) throw new ToolError('NOT_FOUND', 'Order not found for your account.');
  return order;
}

export async function trackOrder(db: Db, userId: string, orderId: string): Promise<OrderView> {
  const order = await loadOwnOrder(db, userId, orderId);
  const synced = await syncOrderStatus(db, order);
  return buildOrderView(db, synced);
}

export async function cancelOrder(db: Db, userId: string, orderId: string): Promise<OrderView> {
  const order = await loadOwnOrder(db, userId, orderId);
  const synced = await syncOrderStatus(db, order);
  if (synced.status !== 'PLACED' && synced.status !== 'ACCEPTED') {
    throw new ToolError(
      'CANNOT_CANCEL',
      `Order can no longer be cancelled because it is ${synced.status}.`,
      { status: synced.status },
    );
  }
  const updated = await db.one<OrderRow>(
    "UPDATE orders SET status = 'CANCELLED', cancelled_at = now() WHERE id = $1 AND status IN ('PLACED','ACCEPTED') RETURNING *",
    [orderId],
  );
  if (!updated) {
    // Reload to report current status.
    const current = await db.one<OrderRow>('SELECT * FROM orders WHERE id = $1', [orderId]);
    if (current) {
      throw new ToolError('CANNOT_CANCEL', `Order can no longer be cancelled because it is ${current.status}.`, { status: current.status });
    }
    throw new ToolError('NOT_FOUND', 'Order not found for your account.');
  }
  // Idempotent event insert.
  const existingEvent = await db.one<{ id: number }>(
    "SELECT id FROM order_events WHERE order_id = $1 AND status = 'CANCELLED' LIMIT 1",
    [orderId],
  );
  if (!existingEvent) {
    await db.query('INSERT INTO order_events (order_id, status, note) VALUES ($1,$2,$3)', [
      orderId,
      'CANCELLED',
      'Cancelled by user.',
    ]);
  }
  return buildOrderView(db, updated);
}

export async function listOrders(db: Db, userId: string, limit = 20): Promise<OrderView[]> {
  const rows = await db.query<OrderRow>(
    'SELECT * FROM orders WHERE user_id = $1 ORDER BY placed_at DESC LIMIT $2',
    [userId, Math.min(Math.max(limit, 1), 50)],
  );
  const out: OrderView[] = [];
  for (const row of rows) {
    const synced = await syncOrderStatus(db, row);
    out.push(await buildOrderView(db, synced));
  }
  return out;
}
