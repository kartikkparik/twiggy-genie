'use client';

import type { RefObject } from 'react';
import type {
  ChatItem,
  DishCardData,
  Order,
  PreviewCardData,
  TraceEntry,
  User,
} from './dashboard-types';
import { dietLabel, inr, statusLabel, shortOrderId, timeLabel } from './dashboard-types';
import DishArt from './DishArt';
import GenieAvatar from './GenieAvatar';
import { OrderProgress, statusTone } from './OrdersPanel';
import {
  IconAlert,
  IconArrowRight,
  IconCheck,
  IconClock,
  IconFlame,
  IconLeaf,
  IconPin,
  IconSend,
  IconShield,
  IconSparkle,
  IconX,
} from './Icons';

const SUGGESTIONS: { text: string; icon: 'flame' | 'leaf' | 'pin' | 'clock' }[] = [
  { text: 'Find something spicy under ₹300.', icon: 'flame' },
  { text: 'Healthy vegetarian dinner.', icon: 'leaf' },
  { text: 'Pizza near me.', icon: 'pin' },
  { text: 'Something quick under 30 minutes.', icon: 'clock' },
];

const TOOL_LABELS: Record<string, string> = {
  search_restaurants: 'Searching restaurants',
  get_menu: 'Checking menus',
  add_to_cart: 'Adding item to cart',
  view_cart: 'Checking your cart',
  preview_order: 'Preparing order preview',
  place_order: 'Placing your order',
  track_order: 'Tracking your order',
  cancel_order: 'Cancelling your order',
  list_orders: 'Loading your orders',
};

function toolLabel(t: TraceEntry): string {
  const base = TOOL_LABELS[t.name];
  if (base) return base;
  return t.name.replace(/_/g, ' ');
}

function vegLabel(vegType: string): string {
  if (vegType === 'veg') return 'Veg';
  if (vegType === 'egg' || vegType === 'eggetarian') return 'Egg';
  return 'Non-veg';
}

function SuggestionIcon({ name }: { name: 'flame' | 'leaf' | 'pin' | 'clock' }) {
  if (name === 'flame') return <IconFlame size={17} />;
  if (name === 'leaf') return <IconLeaf size={17} />;
  if (name === 'pin') return <IconPin size={17} />;
  return <IconClock size={17} />;
}

function ActivityTimeline({ trace }: { trace: TraceEntry[] }) {
  return (
    <div className="d-activity" role="status" aria-live="polite" aria-label="Genie activity">
      {trace.map((t) => (
        <div
          key={t.id}
          className={`d-act-step ${t.pending ? 'is-pending' : t.ok ? 'is-ok' : 'is-fail'}`}
          title={t.input ? JSON.stringify(t.input) : undefined}
        >
          <span className="d-act-icon" aria-hidden="true">
            {t.pending ? <span className="d-spinner" /> : t.ok ? <IconCheck size={11} /> : <IconX size={11} />}
          </span>
          <span className="d-act-text">
            <span className="d-act-label">{toolLabel(t)}</span>
            <span className="d-act-summary">
              {t.pending ? 'Working…' : t.summary || (t.ok ? 'Done' : 'Failed')}
            </span>
          </span>
        </div>
      ))}
    </div>
  );
}

function DishCard({ dish }: { dish: DishCardData }) {
  return (
    <article className="d-dish-card">
      <div className="d-dish-thumb">
        <DishArt name={dish.name} size={72} />
      </div>
      <div className="d-dish-body">
        <div className="d-dish-top">
          <h4 className="d-dish-name">{dish.name}</h4>
          <span className="d-dish-price">{inr(dish.unit_price)}</span>
        </div>
        <p className="d-dish-rest">
          {dish.restaurant_name}
          {dish.cuisine ? ` · ${dish.cuisine}` : ''}
        </p>
        <div className="d-dish-meta">
          <span className={`d-veg-badge ${dish.veg_type === 'veg' ? 'is-veg' : 'is-nonveg'}`}>
            <i aria-hidden="true" />
            {vegLabel(dish.veg_type)}
          </span>
          {dish.eta_minutes > 0 && (
            <span className="d-meta-item">
              <IconClock size={13} /> ~{dish.eta_minutes} min
            </span>
          )}
          {dish.spice_level > 0 && (
            <span className="d-meta-item">
              <IconFlame size={13} /> Spice {dish.spice_level}/5
            </span>
          )}
        </div>
        <p className={`d-dish-allergen ${dish.allergens.length ? 'has' : ''}`}>
          {dish.allergens.length
            ? `Contains: ${dish.allergens.join(', ')}`
            : 'No listed allergens in menu data'}
        </p>
        <div className="d-dish-foot">
          <span className="d-added">
            <IconCheck size={13} /> In cart ×{dish.quantity}
          </span>
          <span className="d-dish-note">Checked against your diet and allergens</span>
        </div>
      </div>
    </article>
  );
}

function PreviewCard({
  preview,
  user,
  active,
  overLimitThreshold,
  onConfirm,
  onDecline,
}: {
  preview: PreviewCardData;
  user: User;
  active: boolean;
  overLimitThreshold: number;
  onConfirm: () => void;
  onDecline: () => void;
}) {
  const cart = preview.cart;
  const over = cart.over_limit;
  const shortId = preview.confirmation_id ? `${preview.confirmation_id.slice(0, 14)}…` : null;

  return (
    <section className={`d-preview ${over ? 'is-over' : ''}`} aria-label="Order preview">
      <header className="d-preview-head">
        <div>
          <p className="d-eyebrow">Order preview</p>
          <h4 className="d-preview-rest">{cart.restaurant?.name ?? 'Your order'}</h4>
          {cart.restaurant?.cuisine && <p className="d-preview-cuisine">{cart.restaurant.cuisine}</p>}
        </div>
        <span className={`d-badge d-badge-${over ? 'warn' : 'info'}`}>
          {over ? 'Extra confirmation' : active ? 'Awaiting your yes' : 'Preview'}
        </span>
      </header>

      <ul className="d-preview-items">
        {cart.items.map((i) => (
          <li key={i.dish_id}>
            <span>
              <strong>{i.quantity} ×</strong> {i.name}
            </span>
            <span>{inr(i.line_total)}</span>
          </li>
        ))}
      </ul>

      <dl className="d-preview-totals">
        <div>
          <dt>Subtotal</dt>
          <dd>{inr(cart.subtotal)}</dd>
        </div>
        <div>
          <dt>Delivery fee</dt>
          <dd>{inr(cart.delivery_fee)}</dd>
        </div>
        <div>
          <dt>GST (5%)</dt>
          <dd>{inr(cart.tax)}</dd>
        </div>
        <div className="d-preview-grand">
          <dt>Total</dt>
          <dd>{inr(cart.total)}</dd>
        </div>
      </dl>

      <div className="d-preview-info">
        <span>
          <IconClock size={14} /> Estimated delivery ~{cart.eta_minutes} min
        </span>
        <span>
          <IconPin size={14} /> {user.profile.address || `Home, ${user.profile.city}`}
        </span>
      </div>

      {over && (
        <div className="d-guard-warn">
          <IconAlert size={16} />
          <span>
            Total is above {inr(overLimitThreshold)}. Genie needs one extra confirmation before placing this
            order.
          </span>
        </div>
      )}

      {shortId && (
        <p className="d-preview-conf">
          Confirmation ID <code>{shortId}</code> · single-use · created by preview_order
        </p>
      )}

      {active ? (
        <div className="d-preview-actions">
          <button type="button" className="d-btn d-btn-primary" onClick={onConfirm}>
            <IconCheck size={16} />
            {over ? 'Yes, place it anyway' : 'Confirm & place order'}
          </button>
          <button type="button" className="d-btn d-btn-ghost" onClick={onDecline}>
            Not yet
          </button>
        </div>
      ) : (
        <p className="d-preview-note">
          Nothing is placed from this card now. Send a new message in chat to preview again.
        </p>
      )}
    </section>
  );
}

function ChatOrderCard({ order }: { order: Order }) {
  const cancelled = order.status === 'CANCELLED';
  return (
    <section className={`d-order-card ${cancelled ? 'is-cancelled' : ''}`} aria-label="Order status">
      <header className="d-order-card-head">
        <div className="d-order-card-title">
          <span className={`d-success-ico ${cancelled ? 'is-cancelled' : ''}`} aria-hidden="true">
            {cancelled ? <IconX size={15} /> : <IconCheck size={15} />}
          </span>
          <div>
            <p className="d-eyebrow">{cancelled ? 'Order cancelled' : 'Order status'}</p>
            <h4 className="d-order-card-rest">{order.restaurant.name}</h4>
          </div>
        </div>
        <span className={`d-badge d-badge-${statusTone(order.status)}`}>{statusLabel(order.status)}</span>
      </header>

      <div className="d-order-card-meta">
        <span>
          Order <code>{shortOrderId(order.order_id)}</code>
        </span>
        <span>{inr(order.total)}</span>
        <span>ETA ~{order.eta_minutes} min</span>
        <span>{timeLabel(order.placed_at)}</span>
      </div>

      <p className="d-order-card-items">
        {order.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}
      </p>

      <OrderProgress order={order} />
      {order.message && <p className="d-order-card-msg">{order.message}</p>}
    </section>
  );
}

export default function ChatWorkspace({
  user,
  messages,
  busy,
  input,
  onInputChange,
  onSend,
  onSuggestion,
  onOpenCart,
  bottomRef,
  textareaRef,
  overLimitThreshold,
}: {
  user: User;
  messages: ChatItem[];
  busy: boolean;
  input: string;
  onInputChange: (value: string) => void;
  onSend: () => void;
  onSuggestion: (text: string) => void;
  onOpenCart: () => void;
  bottomRef: RefObject<HTMLDivElement | null>;
  textareaRef: RefObject<HTMLTextAreaElement | null>;
  overLimitThreshold: number;
}) {
  const firstName = (user.name || 'there').trim().split(/\s+/)[0] || 'there';
  const disabled = busy || !input.trim();

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!disabled) onSend();
    }
  }

  return (
    <div className="d-chat">
      <header className="d-chat-head">
        <GenieAvatar size={42} className="d-chat-avatar" />
        <div className="d-chat-head-text">
          <div className="d-chat-title-row">
            <h1 className="d-chat-title">Genie AI</h1>
            <span className="d-online">
              <i aria-hidden="true" /> Online
            </span>
          </div>
          <p className="d-chat-sub">Orders with guardrails · Asks before placing</p>
        </div>
      </header>

      <div className="d-messages" role="log" aria-label="Conversation with Genie">
        {messages.length === 0 && (
          <div className="d-welcome">
            <div className="d-welcome-art" aria-hidden="true">
              <GenieAvatar size={64} />
              <span className="d-welcome-spark d-welcome-spark-1">
                <IconSparkle size={18} />
              </span>
              <span className="d-welcome-spark d-welcome-spark-2">
                <IconSparkle size={13} />
              </span>
            </div>
            <h2 className="d-welcome-title">
              Hey {firstName}! What are we craving <span>today?</span>
            </h2>
            <p className="d-welcome-sub">
              Tell Genie your budget, cuisine or craving. It checks your diet and allergens, previews the
              order, and only places it after you say yes.
            </p>

            <div className="d-suggestions">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s.text}
                  type="button"
                  className="d-suggestion"
                  onClick={() => onSuggestion(s.text)}
                  disabled={busy}
                >
                  <span className="d-suggestion-ico" aria-hidden="true">
                    <SuggestionIcon name={s.icon} />
                  </span>
                  <span>{s.text}</span>
                  <IconArrowRight size={15} className="d-suggestion-arrow" />
                </button>
              ))}
            </div>

            <div className="d-welcome-prefs">
              <span className="d-pref">
                <IconShield size={14} /> {dietLabel(user.profile.diet)}
              </span>
              <span className={`d-pref ${user.profile.allergens.length ? 'is-warn' : ''}`}>
                <IconAlert size={14} />
                {user.profile.allergens.length
                  ? `Avoiding ${user.profile.allergens.join(', ')}`
                  : 'No allergens set'}
              </span>
              <button type="button" className="d-pref d-pref-link" onClick={onOpenCart}>
                Cart · {messages.length === 0 ? 'live panel' : 'live'}
              </button>
            </div>
          </div>
        )}

        {messages.map((m, idx) => {
          const isLast = idx === messages.length - 1;
          if (m.role === 'user') {
            return (
              <div key={m.id} className="d-msg d-msg-user">
                <div className="d-bubble d-bubble-user">{m.text}</div>
              </div>
            );
          }
          const showTyping = busy && isLast && !m.text && m.trace.length === 0;
          const hasOrders = !!m.orders && m.orders.length > 0;
          return (
            <div key={m.id} className="d-msg d-msg-ai">
              <div className="d-msg-avatar">
                <GenieAvatar size={30} />
              </div>
              <div className="d-msg-body">
                {m.trace.length > 0 && <ActivityTimeline trace={m.trace} />}
                {showTyping && (
                  <div className="d-bubble d-bubble-ai d-typing" aria-label="Genie is thinking">
                    <i />
                    <i />
                    <i />
                  </div>
                )}
                {m.text && <div className="d-bubble d-bubble-ai">{m.text}</div>}
                {m.dishes && m.dishes.length > 0 && (
                  <div className="d-cards">
                    {m.dishes.map((d) => (
                      <DishCard key={d.key} dish={d} />
                    ))}
                  </div>
                )}
                {m.preview && !hasOrders && (
                  <PreviewCard
                    preview={m.preview}
                    user={user}
                    active={!busy && isLast}
                    overLimitThreshold={overLimitThreshold}
                    onConfirm={() => onSuggestion('Yes, place the order')}
                    onDecline={() => onSuggestion('No, keep the cart')}
                  />
                )}
                {hasOrders && (
                  <div className="d-cards">
                    {m.orders!.map((o, i) => (
                      <ChatOrderCard key={`${o.order_id}-${i}-${o.status}`} order={o} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottomRef} />
      </div>

      <div className="d-composer">
        <div className="d-guardrails" aria-label="Active guardrails">
          <span className="d-chip d-chip-green">
            <IconShield size={13} /> Guardrails on: {dietLabel(user.profile.diet)}
          </span>
          {user.profile.allergens.length > 0 ? (
            <span className="d-chip d-chip-amber">
              <IconAlert size={13} /> Avoiding: {user.profile.allergens.join(', ')}
            </span>
          ) : (
            <span className="d-chip">No allergens set</span>
          )}
          <span className="d-chip">Asks before ordering</span>
          <span className="d-chip d-chip-warn">
            Extra check above {inr(overLimitThreshold)}
          </span>
        </div>

        <form
          className="d-composer-box"
          onSubmit={(e) => {
            e.preventDefault();
            if (!disabled) onSend();
          }}
        >
          <label htmlFor="genie-input" className="d-sr">
            Message Genie
          </label>
          <textarea
            id="genie-input"
            ref={textareaRef}
            className="d-composer-input"
            value={input}
            onChange={(e) => onInputChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="e.g. spicy veg dinner under ₹300, no peanuts"
            rows={1}
            maxLength={2000}
            disabled={busy}
            enterKeyHint="send"
            autoComplete="off"
          />
          <button
            type="submit"
            className="d-send-btn"
            disabled={disabled}
            aria-label={busy ? 'Genie is replying' : 'Send message'}
            title="Send (Enter)"
          >
            {busy ? <span className="d-spinner d-spinner-light" /> : <IconSend size={19} />}
          </button>
        </form>
        <p className="d-composer-hint">Enter sends · Shift + Enter adds a new line</p>
      </div>
    </div>
  );
}
