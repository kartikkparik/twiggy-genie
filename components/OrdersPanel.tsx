'use client';

import { useState } from 'react';
import type { Order } from './dashboard-types';
import { inr, shortOrderId, statusLabel, timeLabel } from './dashboard-types';
import { EmptyOrdersArt } from './EmptyArt';
import { IconCheck, IconClock, IconPin, IconX } from './Icons';

export const ORDER_STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

const STEP_LABELS: Record<string, string> = {
  PLACED: 'Placed',
  ACCEPTED: 'Accepted',
  PREPARING: 'Preparing',
  OUT_FOR_DELIVERY: 'Out for delivery',
  DELIVERED: 'Delivered',
};

export function statusTone(status: string): string {
  if (status === 'DELIVERED') return 'ok';
  if (status === 'CANCELLED') return 'red';
  if (status === 'OUT_FOR_DELIVERY') return 'info';
  return 'warn';
}

/** Real order progress: steps come from the backend ORDER_FLOW and status. */
export function OrderProgress({ order }: { order: Order }) {
  if (order.status === 'CANCELLED') {
    return (
      <div className="d-progress-cancelled">
        <IconX size={13} /> Order cancelled
      </div>
    );
  }
  const idx = ORDER_STEPS.indexOf(order.status);
  const times = new Map((order.timeline ?? []).map((t) => [t.status, t.at]));
  return (
    <ol className="d-progress" aria-label={`Order status: ${statusLabel(order.status)}`}>
      {ORDER_STEPS.map((s, i) => {
        const done = i <= idx;
        const current = i === idx;
        const at = times.get(s);
        return (
          <li
            key={s}
            className={`d-progress-step ${done ? 'is-done' : ''} ${current ? 'is-current' : ''}`}
            title={`${statusLabel(s)}${at ? ` · ${timeLabel(at)}` : ''}`}
          >
            <span className="d-progress-dot" aria-hidden="true">
              {done ? <IconCheck size={9} /> : null}
            </span>
            <span className="d-progress-label">{STEP_LABELS[s]}</span>
          </li>
        );
      })}
    </ol>
  );
}

export default function OrdersPanel({
  orders,
  onCancel,
  onReorder,
}: {
  orders: Order[];
  onCancel: (orderId: string) => Promise<string | null>;
  onReorder?: (order: Order) => void;
}) {
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [error, setError] = useState<{ id: string; message: string } | null>(null);
  const active = orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length;

  async function handleCancel(id: string) {
    setCancelling(id);
    setError(null);
    const message = await onCancel(id);
    if (message) setError({ id, message });
    setCancelling(null);
  }

  return (
    <section className="d-card d-orders" aria-label="Your orders">
      <header className="d-card-head">
        <div className="d-card-title-row">
          <h2 className="d-card-title">Orders</h2>
          {active > 0 && <span className="d-badge d-badge-green">{active} live</span>}
        </div>
      </header>

      {orders.length === 0 ? (
        <div className="d-empty d-empty-orders">
          <EmptyOrdersArt />
          <h3 className="d-empty-title">No orders yet</h3>
          <p className="d-empty-text">
            Place an order and track it here as it moves from placed to delivered.
          </p>
        </div>
      ) : (
        <div className="d-order-list">
          {orders.map((o) => (
            <article className="d-order" key={o.order_id}>
              <div className="d-order-top">
                <div>
                  <h3 className="d-order-rest">{o.restaurant.name}</h3>
                  <p className="d-order-id">
                    {shortOrderId(o.order_id)} · {timeLabel(o.placed_at)}
                  </p>
                </div>
                <span className={`d-badge d-badge-${statusTone(o.status)}`}>{statusLabel(o.status)}</span>
              </div>

              <p className="d-order-items">
                {o.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}
              </p>

              <div className="d-order-facts">
                <span className="d-order-total">{inr(o.total)}</span>
                <span>
                  <IconClock size={13} /> ~{o.eta_minutes} min
                </span>
              </div>
              <p className="d-order-address">
                <IconPin size={13} /> {o.address}
              </p>

              {!['DELIVERED', 'CANCELLED'].includes(o.status) && <OrderProgress order={o} />}

              {onReorder && (
                <button
                  type="button"
                  className="d-btn d-btn-soft d-btn-sm"
                  onClick={() => onReorder(o)}
                  style={{ marginTop: 8 }}
                >
                  Order again
                </button>
              )}

              {error && error.id === o.order_id && (
                <p className="d-inline-error" role="alert">
                  {error.message}
                </p>
              )}

              <div className="d-order-foot">
                <span className="d-order-msg">{o.message}</span>
                {o.can_cancel && (
                  <button
                    type="button"
                    className="d-link-danger"
                    onClick={() => handleCancel(o.order_id)}
                    disabled={cancelling === o.order_id}
                  >
                    {cancelling === o.order_id ? 'Cancelling…' : 'Cancel order'}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
