'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Cart, ChatItem, DishCardData, Order, User } from './dashboard-types';
import { EMPTY_CART } from './dashboard-types';
import CartPanel from './CartPanel';
import ChatWorkspace from './ChatWorkspace';
import DashboardHeader from './DashboardHeader';
import OrdersPanel from './OrdersPanel';
import ProfileModal from './ProfileModal';
import { IconCart, IconChat, IconReceipt } from './Icons';

type MobileTab = 'genie' | 'cart' | 'orders';

/** Events streamed by POST /api/chat. */
type ChatEvent =
  | { type: 'text'; text: string }
  | { type: 'error'; message: string }
  | { type: 'tool_call'; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; name: string; ok: boolean; summary: string }
  | { type: 'cart'; cart: Cart }
  | { type: 'preview'; confirmation_id: string | null; address: string; cart: Cart }
  | { type: 'order'; order: Order }
  | { type: 'done'; conversation_id?: string };

function uid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export default function Dashboard({
  user,
  origin,
  onUserChange,
  onLogout,
}: {
  user: User;
  origin: string;
  onUserChange: (user: User) => void;
  onLogout: () => void;
}) {
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [orders, setOrders] = useState<Order[]>([]);
  const [profileOpen, setProfileOpen] = useState(false);
  const [sideOpen, setSideOpen] = useState(false);
  const [mobileTab, setMobileTab] = useState<MobileTab>('genie');
  const [loggingOut, setLoggingOut] = useState(false);
  const [citySaving, setCitySaving] = useState(false);
  const [toast, setToast] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  /* --------------------------- Data loading ----------------------------- */

  const fetchOrders = useCallback(async () => {
    try {
      const res = await fetch('/api/orders', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (data.cart) setCart(data.cart);
      if (Array.isArray(data.orders)) setOrders(data.orders);
    } catch {
      // ignore temporary network errors
    }
  }, []);

  useEffect(() => {
    void fetchOrders();
    const timer = setInterval(fetchOrders, 4000);
    return () => clearInterval(timer);
  }, [fetchOrders]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(''), 4000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  }, [input]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') setSideOpen(false);
    }
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  /* ------------------------------ Chat ---------------------------------- */

  const applyEvent = useCallback(
    (assistantId: string, event: ChatEvent) => {
      if (event.type === 'cart') setCart(event.cart);
      if (event.type === 'order') void fetchOrders();
      if (event.type === 'done') {
        if (event.conversation_id) setConversationId(event.conversation_id);
        setBusy(false);
        void fetchOrders();
      }

      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== assistantId) return m;
          switch (event.type) {
            case 'text':
              return { ...m, text: m.text ? `${m.text}\n\n${event.text}` : event.text };
            case 'error':
              return { ...m, text: m.text ? `${m.text}\n\n${event.message}` : event.message };
            case 'tool_call':
              return {
                ...m,
                trace: [
                  ...m.trace,
                  { id: uid(), name: event.name, input: event.input, pending: true },
                ],
              };
            case 'tool_result': {
              const trace = [...m.trace];
              for (let i = trace.length - 1; i >= 0; i--) {
                if (trace[i].name === event.name && trace[i].pending) {
                  trace[i] = { ...trace[i], summary: event.summary, ok: event.ok, pending: false };
                  break;
                }
              }
              return { ...m, trace };
            }
            case 'cart': {
              const nextCart = event.cart;
              // Real dish card: built from the cart view after a successful add_to_cart.
              let trace = m.trace;
              let dishes = m.dishes ?? [];
              const preview = m.preview;
              const addTrace = [...trace]
                .reverse()
                .find((t) => t.name === 'add_to_cart' && t.ok === true && !t.shown);
              const dishId =
                addTrace?.input && typeof (addTrace.input as { dish_id?: unknown }).dish_id === 'string'
                  ? (addTrace.input as { dish_id: string }).dish_id
                  : null;
              const cartItem = dishId ? nextCart.items.find((i) => i.dish_id === dishId) : undefined;
              if (addTrace && cartItem && nextCart.restaurant) {
                trace = trace.map((t) => (t.id === addTrace.id ? { ...t, shown: true } : t));
                const card: DishCardData = {
                  key: addTrace.id,
                  dish_id: cartItem.dish_id,
                  name: cartItem.name,
                  restaurant_name: nextCart.restaurant.name,
                  cuisine: nextCart.restaurant.cuisine,
                  is_open: nextCart.restaurant.is_open,
                  unit_price: cartItem.unit_price,
                  quantity: cartItem.quantity,
                  veg_type: cartItem.veg_type,
                  spice_level: cartItem.spice_level,
                  allergens: cartItem.allergens,
                  eta_minutes: nextCart.eta_minutes,
                };
                if (!dishes.some((d) => d.key === card.key)) dishes = [...dishes, card];
              }

              return { ...m, trace, dishes, preview };
            }
            case 'preview': {
              // Preview card keeps the delivery address captured when preview_order ran,
              // so a later city switch does not rewrite an old preview.
              const previewTrace = [...m.trace]
                .reverse()
                .find((t) => t.name === 'preview_order' && t.ok === true && !t.shown);
              const trace = previewTrace
                ? m.trace.map((t) => (t.id === previewTrace.id ? { ...t, shown: true } : t))
                : m.trace;
              return {
                ...m,
                trace,
                preview: {
                  confirmation_id: event.confirmation_id,
                  address: event.address,
                  cart: event.cart,
                },
              };
            }
            case 'order': {
              const order = event.order;
              const orderTrace = [...m.trace]
                .reverse()
                .find(
                  (t) =>
                    ['place_order', 'track_order', 'cancel_order'].includes(t.name) &&
                    t.ok === true &&
                    !t.shown,
                );
              const trace = orderTrace
                ? m.trace.map((t) => (t.id === orderTrace.id ? { ...t, shown: true } : t))
                : m.trace;
              const existing = m.orders ?? [];
              const nextOrders = existing.some((o) => o.order_id === order.order_id)
                ? existing.map((o) => (o.order_id === order.order_id ? order : o))
                : [...existing, order];
              return { ...m, trace, orders: nextOrders };
            }
            default:
              return m;
          }
        }),
      );
    },
    [fetchOrders],
  );

  const sendMessage = useCallback(
    async (raw: string) => {
      const text = raw.trim();
      if (!text || busy) return;
      setInput('');
      setBusy(true);
      const userId = uid();
      const assistantId = uid();
      setMessages((prev) => [
        ...prev,
        { id: userId, role: 'user', text, trace: [] },
        { id: assistantId, role: 'assistant', text: '', trace: [] },
      ]);

      try {
        const res = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message: text, conversation_id: conversationId }),
        });
        if (!res.ok || !res.body) {
          const body = await res.json().catch(() => null);
          applyEvent(assistantId, {
            type: 'error',
            message: body?.error?.message || 'Genie could not reply. Please try again.',
          });
          setBusy(false);
          return;
        }
        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          let idx = buffer.indexOf('\n\n');
          while (idx >= 0) {
            const chunk = buffer.slice(0, idx);
            buffer = buffer.slice(idx + 2);
            for (const line of chunk.split('\n')) {
              if (!line.startsWith('data:')) continue;
              const payload = line.slice(5).trim();
              if (!payload || payload === '[DONE]') continue;
              try {
                applyEvent(assistantId, JSON.parse(payload));
              } catch {
                // ignore malformed chunk
              }
            }
            idx = buffer.indexOf('\n\n');
          }
        }
      } catch {
        applyEvent(assistantId, {
          type: 'error',
          message: 'Network error. Check your connection and try again.',
        });
      } finally {
        setBusy(false);
      }
    },
    [busy, conversationId, applyEvent],
  );

  const cancelOrder = useCallback(
    async (orderId: string): Promise<string | null> => {
      try {
        const res = await fetch(`/api/orders/${orderId}`, { method: 'DELETE' });
        const data = await res.json().catch(() => null);
        if (!res.ok) {
          return data?.error?.message || 'Could not cancel this order.';
        }
        await fetchOrders();
        return null;
      } catch {
        return 'Network error. Please try again.';
      }
    },
    [fetchOrders],
  );

  /* ---------------------------- Top bar actions -------------------------- */

  async function changeCity(city: string) {
    if (city === user.profile.city || citySaving) return;
    setCitySaving(true);
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ city }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error?.message || 'Could not change city.');
      }
      onUserChange(data.user);
      // The server clears a cart from another city when the city changes.
      void fetchOrders();
    } catch (err) {
      setToast(err instanceof Error ? err.message : 'Could not change city.');
    } finally {
      setCitySaving(false);
    }
  }

  async function logout() {
    setLoggingOut(true);
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // clear local state even if the request fails
    } finally {
      setMessages([]);
      setOrders([]);
      setCart(EMPTY_CART);
      setConversationId(null);
      setInput('');
      setBusy(false);
      setProfileOpen(false);
      setSideOpen(false);
      setMobileTab('genie');
      setLoggingOut(false);
      onLogout();
    }
  }

  function openCart() {
    setMobileTab('cart');
    if (typeof window !== 'undefined' && window.matchMedia('(max-width: 1180px)').matches) {
      setSideOpen(true);
    }
  }

  function clearCart() {
    setMobileTab('genie');
    void sendMessage('clear cart');
  }

  const activeOrders = orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length;

  return (
    <div className="dash-shell">
      <DashboardHeader
        user={user}
        cartCount={cart.item_count}
        sideOpen={sideOpen}
        onToggleSide={() => setSideOpen((v) => !v)}
        onOpenProfile={() => setProfileOpen(true)}
        onLogout={logout}
        loggingOut={loggingOut}
        onChangeCity={changeCity}
        citySaving={citySaving}
      />

      {toast && (
        <div className="dash-toast" role="alert">
          {toast}
        </div>
      )}

      <div className={`dash-main ${sideOpen ? 'is-side-open' : ''}`} data-mobile-tab={mobileTab}>
        <section className="dash-chat-area" aria-label="Genie chat workspace">
          <ChatWorkspace
            user={user}
            messages={messages}
            busy={busy}
            input={input}
            onInputChange={setInput}
            onSend={() => void sendMessage(input)}
            onSuggestion={(text) => {
              if (text === 'Yes, place the order' || text === 'No, keep the cart') {
                void sendMessage(text);
                return;
              }
              void sendMessage(text);
            }}
            onOpenCart={openCart}
            onOpenProfile={() => setProfileOpen(true)}
            bottomRef={bottomRef}
            textareaRef={textareaRef}
            overLimitThreshold={cart.over_limit_threshold}
          />
        </section>

        <aside
          id="dash-side-panel"
          className={`dash-side ${sideOpen ? 'is-open' : ''}`}
          aria-label="Live cart and orders"
        >
          <div className="dash-side-inner">
            <div className="dash-side-head">
              <h2 className="dash-side-title">Cart &amp; orders</h2>
              <button
                type="button"
                className="d-icon-btn"
                onClick={() => setSideOpen(false)}
                aria-label="Close cart and orders"
              >
                <span aria-hidden="true">✕</span>
              </button>
            </div>
            <div className="dash-side-scroll">
              <div className="dash-pane dash-pane-cart">
                <CartPanel cart={cart} busy={busy} onClear={clearCart} onViewMenu={() => setMobileTab('genie')} />
              </div>
              <div className="dash-pane dash-pane-orders">
                <OrdersPanel
                  orders={orders}
                  onCancel={cancelOrder}
                  onReorder={(o) => {
                    const first = o.items[0];
                    if (!first) return;
                    setMobileTab('genie');
                    void sendMessage(`Reorder from ${o.restaurant.name}: ${first.quantity} x ${first.name}`);
                  }}
                />
              </div>
            </div>
          </div>
        </aside>

        {sideOpen && <div className="dash-backdrop" onClick={() => setSideOpen(false)} />}
      </div>

      <nav className="dash-mobile-tabs" aria-label="Workspace tabs">
        <button
          type="button"
          className={`dash-tab ${mobileTab === 'genie' ? 'is-active' : ''}`}
          onClick={() => setMobileTab('genie')}
          aria-current={mobileTab === 'genie' ? 'page' : undefined}
        >
          <IconChat size={20} />
          <span>Genie</span>
        </button>
        <button
          type="button"
          className={`dash-tab ${mobileTab === 'cart' ? 'is-active' : ''}`}
          onClick={() => setMobileTab('cart')}
          aria-current={mobileTab === 'cart' ? 'page' : undefined}
        >
          <span className="dash-tab-ico">
            <IconCart size={20} />
            {cart.item_count > 0 && <i className="dash-tab-badge">{cart.item_count}</i>}
          </span>
          <span>Cart</span>
        </button>
        <button
          type="button"
          className={`dash-tab ${mobileTab === 'orders' ? 'is-active' : ''}`}
          onClick={() => setMobileTab('orders')}
          aria-current={mobileTab === 'orders' ? 'page' : undefined}
        >
          <span className="dash-tab-ico">
            <IconReceipt size={20} />
            {activeOrders > 0 && <i className="dash-tab-badge">{activeOrders}</i>}
          </span>
          <span>Orders</span>
        </button>
      </nav>

      {profileOpen && (
        <ProfileModal
          user={user}
          origin={origin}
          overLimitThreshold={cart.over_limit_threshold}
          onClose={() => setProfileOpen(false)}
          onSaved={(u) => {
            onUserChange(u);
            setProfileOpen(false);
            void fetchOrders();
          }}
        />
      )}
    </div>
  );
}
