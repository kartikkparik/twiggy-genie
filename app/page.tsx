'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

/* ------------------------------- Types ---------------------------------- */

interface Profile {
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  diet: string;
  allergens: string[];
  budget: number;
}

interface User {
  id: string;
  email: string;
  name: string;
  profile: Profile;
}

interface CartItem {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: string;
  spice_level: number;
  allergens: string[];
}

interface Cart {
  empty: boolean;
  restaurant: { restaurant_id: string; name: string; is_open: boolean } | null;
  items: CartItem[];
  item_count: number;
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
  eta_minutes: number;
  over_limit: boolean;
  over_limit_threshold: number;
  warnings: string[];
}

interface Order {
  order_id: string;
  status: string;
  restaurant: { restaurant_id: string; name: string };
  items: { name: string; quantity: number; unit_price: number }[];
  total: number;
  address: string;
  eta_minutes: number;
  placed_at: string;
  can_cancel: boolean;
  timeline: { status: string; at: string; note: string | null }[];
  message: string;
}

interface TraceEntry {
  id: string;
  name: string;
  input?: unknown;
  summary?: string;
  ok?: boolean;
  pending?: boolean;
}

interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  trace: TraceEntry[];
}

const EMPTY_CART: Cart = {
  empty: true,
  restaurant: null,
  items: [],
  item_count: 0,
  subtotal: 0,
  delivery_fee: 0,
  tax: 0,
  total: 0,
  eta_minutes: 0,
  over_limit: false,
  over_limit_threshold: 2000,
  warnings: [],
};

const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];
const DIETS = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-veg' },
];
const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];
const ORDER_STEPS = ['PLACED', 'ACCEPTED', 'PREPARING', 'OUT_FOR_DELIVERY', 'DELIVERED'];

function inr(n: number): string {
  return `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function statusLabel(status: string): string {
  return status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

function uid(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

/* ------------------------------ Page ------------------------------------ */

export default function HomePage() {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);

  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [cart, setCart] = useState<Cart>(EMPTY_CART);
  const [orders, setOrders] = useState<Order[]>([]);
  const [listening, setListening] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [origin, setOrigin] = useState('');

  const bottomRef = useRef<HTMLDivElement | null>(null);
  const recognitionRef = useRef<any>(null);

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
    setOrigin(window.location.origin);
    (async () => {
      try {
        const res = await fetch('/api/auth/me', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          setUser(data.user);
          await fetchOrders();
        }
      } finally {
        setLoading(false);
      }
    })();
  }, [fetchOrders]);

  useEffect(() => {
    if (!user) return;
    const timer = setInterval(fetchOrders, 4000);
    return () => clearInterval(timer);
  }, [user, fetchOrders]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages]);

  /* ------------------------------ Chat ---------------------------------- */

  const applyEvent = useCallback(
    (assistantId: string, event: any) => {
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== assistantId) return m;
          if (event.type === 'text') {
            return { ...m, text: m.text ? `${m.text}\n\n${event.text}` : event.text };
          }
          if (event.type === 'tool_call') {
            return {
              ...m,
              trace: [...m.trace, { id: uid(), name: event.name, input: event.input, pending: true }],
            };
          }
          if (event.type === 'tool_result') {
            const trace = [...m.trace];
            for (let i = trace.length - 1; i >= 0; i--) {
              if (trace[i].name === event.name && trace[i].pending) {
                trace[i] = { ...trace[i], summary: event.summary, ok: event.ok, pending: false };
                break;
              }
            }
            return { ...m, trace };
          }
          if (event.type === 'error') {
            return { ...m, text: m.text ? `${m.text}\n\n${event.message}` : event.message };
          }
          return m;
        }),
      );
      if (event.type === 'cart') setCart(event.cart);
      if (event.type === 'order') fetchOrders();
      if (event.type === 'done') {
        if (event.conversation_id) setConversationId(event.conversation_id);
        setBusy(false);
        fetchOrders();
      }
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
        applyEvent(assistantId, { type: 'error', message: 'Network error. Check your connection and try again.' });
      } finally {
        setBusy(false);
      }
    },
    [busy, conversationId, applyEvent],
  );

  /* ------------------------------ Voice --------------------------------- */

  const startVoice = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      setMessages((prev) => [
        ...prev,
        {
          id: uid(),
          role: 'assistant',
          text: 'Voice input is not supported in this browser. Please type your request instead.',
          trace: [],
        },
      ]);
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const recognition = new SR();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event: any) => {
      const transcript = event.results?.[0]?.[0]?.transcript ?? '';
      if (transcript) setInput((prev) => (prev ? `${prev} ${transcript}` : transcript));
    };
    recognition.onend = () => setListening(false);
    recognition.onerror = () => setListening(false);
    recognitionRef.current = recognition;
    recognition.start();
    setListening(true);
  }, [listening]);

  const cancelOrder = useCallback(
    async (orderId: string) => {
      await fetch(`/api/orders/${orderId}`, { method: 'DELETE' });
      fetchOrders();
    },
    [fetchOrders],
  );

  /* --------------------------- Suggestions ------------------------------ */

  const suggestions = useMemo(() => {
    const hour = new Date().getHours();
    if (hour < 11) {
      return [
        'Masala dosa breakfast under ₹200',
        'Get me a light jain lunch',
        'A dessert under ₹150',
      ];
    }
    if (hour < 17) {
      return [
        'Order something spicy under ₹300, no peanuts, I am vegetarian',
        'Chicken biryani for two',
        'Chinese food, I am allergic to soy',
      ];
    }
    return [
      'A vegetarian dinner without dairy under ₹350',
      'Chicken biryani for two',
      'A dessert under ₹150',
    ];
  }, []);

  /* ------------------------------ Render -------------------------------- */

  if (loading) {
    return (
      <div className="auth-wrap" style={{ display: 'grid', placeItems: 'center' }}>
        <div style={{ textAlign: 'center' }}>
          <div className="brand-mark" style={{ margin: '0 auto 12px' }}>
            🪄
          </div>
          <div style={{ fontWeight: 700 }}>Warming up the Genie…</div>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuth={(u) => { setUser(u); fetchOrders(); }} />;
  }

  const initials = (user.name || user.email || 'U').slice(0, 1).toUpperCase();
  const activeOrders = orders.filter((o) => !['DELIVERED', 'CANCELLED'].includes(o.status)).length;

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand-mark">🪄</div>
          <div>
            <div className="brand-name">
              Twiggy <span>Genie</span>
            </div>
          </div>
          <span className="topbar-tag">MCP-native food ordering</span>
        </div>
        <div className="topbar-right">
          <span className="city-pill">📍 {user.profile.city}</span>
          <button className="ghost-btn" onClick={() => setProfileOpen(true)}>
            Profile
          </button>
          <div className="avatar" title={user.email}>
            {initials}
          </div>
          <button
            className="ghost-btn"
            onClick={async () => {
              await fetch('/api/auth/logout', { method: 'POST' });
              setUser(null);
              setMessages([]);
              setOrders([]);
              setCart(EMPTY_CART);
              setConversationId(null);
            }}
          >
            Log out
          </button>
        </div>
      </header>

      <div className="layout">
        {/* Left column */}
        <aside className="col col-left">
          <div className="sidebar-scroll">
            <div className="card card-pad">
              <div className="profile-name">{user.name}</div>
              <div className="profile-email">{user.email}</div>
              <div className="profile-row">
                <span>Diet</span>
                <span>{DIETS.find((d) => d.value === user.profile.diet)?.label ?? user.profile.diet}</span>
              </div>
              <div className="profile-row">
                <span>Allergens</span>
                <span>{user.profile.allergens.length ? user.profile.allergens.join(', ') : 'None'}</span>
              </div>
              <div className="profile-row">
                <span>Default budget</span>
                <span>{inr(user.profile.budget)}</span>
              </div>
              <div className="profile-row">
                <span>Address</span>
                <span>{user.profile.address || 'Not set'}</span>
              </div>
              <button
                className="ghost-btn"
                style={{ width: '100%', marginTop: 12 }}
                onClick={() => setProfileOpen(true)}
              >
                Edit preferences
              </button>
            </div>

            <div className="card card-pad">
              <h3 className="card-title">Try saying</h3>
              <div className="chips">
                {suggestions.map((s) => (
                  <button key={s} className="chip" onClick={() => sendMessage(s)} disabled={busy}>
                    {s}
                  </button>
                ))}
              </div>
            </div>

            <div className="card card-pad">
              <h3 className="card-title">Connect an AI assistant</h3>
              <div className="mcp-note">
                This same account works over MCP. Point Claude, Cursor or MCP Inspector at:
                <code>{origin}/mcp</code>
                Send your MCP token as <strong>Authorization: Bearer &lt;token&gt;</strong>. Get a token with{' '}
                <code style={{ display: 'inline', padding: '2px 5px' }}>POST /api/eval/token</code>.
              </div>
            </div>
          </div>
        </aside>

        {/* Center column */}
        <main className="col col-center">
          <div className="card chat-card">
            <div className="chat-head">
              <div className="genie-avatar">🧞</div>
              <div>
                <h2>Genie</h2>
                <p>
                  <span className="dot" /> Online · orders with guardrails · asks before placing
                </p>
              </div>
            </div>

            <div className="messages">
              {messages.length === 0 && (
                <div className="msg assistant">
                  <div className="msg-avatar">🧞</div>
                  <div className="bubble">
                    Hi {user.name.split(' ')[0]}! I am Genie. Tell me what you want to eat — budget, cuisine,
                    timing, or a craving. I will check your diet ({user.profile.diet}) and allergens (
                    {user.profile.allergens.length ? user.profile.allergens.join(', ') : 'none'}), show you a
                    preview, and only place the order after you say yes.
                    {'\n\n'}
                    Try: “order something spicy under ₹300 that arrives in 30 minutes, no peanuts”.
                  </div>
                </div>
              )}

              {messages.map((m) => (
                <div key={m.id} className={`msg ${m.role}`}>
                  <div className="msg-avatar">{m.role === 'user' ? '🙂' : '🧞'}</div>
                  <div>
                    {(m.text || m.trace.length > 0 || busy) && (
                      <div className="bubble">
                        {m.text && <span>{m.text}</span>}
                        {!m.text && m.role === 'assistant' && busy && (
                          <span className="typing">
                            <i /> <i /> <i />
                          </span>
                        )}
                        {m.trace.length > 0 && (
                          <div className="trace">
                            {m.trace.map((t) => (
                              <div
                                key={t.id}
                                className={`trace-item ${t.pending ? '' : t.ok ? 'ok' : 'fail'}`}
                                title={t.input ? JSON.stringify(t.input) : ''}
                              >
                                <span>{t.pending ? '⏳' : t.ok ? '✅' : '⛔'}</span>
                                <span className="trace-name">{t.name}</span>
                                <span>{t.summary ?? 'running…'}</span>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              ))}
              <div ref={bottomRef} />
            </div>

            <div className="composer">
              <div className="chips">
                {user.profile.allergens.length === 0 && (
                  <span className="badge ok">Guardrails on: {user.profile.diet}</span>
                )}
                {user.profile.allergens.length > 0 && (
                  <span className="badge ok">Avoiding: {user.profile.allergens.join(', ')}</span>
                )}
                <span className="badge">Asks before ordering</span>
                <span className="badge warn">Extra check above {inr(2000)}</span>
              </div>
              <form
                className="composer-row"
                onSubmit={(e) => {
                  e.preventDefault();
                  sendMessage(input);
                }}
              >
                <button
                  type="button"
                  className={`icon-btn ${listening ? 'listening' : ''}`}
                  onClick={startVoice}
                  title={listening ? 'Stop listening' : 'Order by voice'}
                  aria-label="Voice input"
                >
                  🎙️
                </button>
                <input
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  placeholder="e.g. spicy veg dinner under ₹300, no peanuts"
                  disabled={busy}
                  maxLength={2000}
                  aria-label="Message Genie"
                />
                <button type="submit" className="send-btn" disabled={busy || !input.trim()}>
                  {busy ? '…' : 'Send'}
                </button>
              </form>
            </div>
          </div>
        </main>

        {/* Right column */}
        <aside className="col col-right">
          <div className="card card-pad">
            <h3 className="card-title">
              <span>🛒 Your cart</span>
              {cart.restaurant && <span className="badge">{cart.restaurant.name}</span>}
            </h3>
            {cart.empty ? (
              <div className="empty-cart">
                Your cart is empty. Ask Genie to find something — it will appear here as soon as it is added.
              </div>
            ) : (
              <>
                <div className="cart-list">
                  {cart.items.map((item) => (
                    <div className="cart-item" key={item.dish_id}>
                      <div>
                        <span className={`veg-dot ${item.veg_type !== 'veg' ? 'nonveg' : ''}`} />
                        {item.quantity} × {item.name}
                        <small>
                          spice {item.spice_level}/5
                          {item.allergens.length ? ` · contains ${item.allergens.join(', ')}` : ' · no listed allergens'}
                        </small>
                      </div>
                      <div style={{ fontWeight: 700 }}>{inr(item.line_total)}</div>
                    </div>
                  ))}
                </div>
                <div className="totals">
                  <div>
                    <span>Subtotal</span>
                    <span>{inr(cart.subtotal)}</span>
                  </div>
                  <div>
                    <span>Delivery fee</span>
                    <span>{inr(cart.delivery_fee)}</span>
                  </div>
                  <div>
                    <span>GST (5%)</span>
                    <span>{inr(cart.tax)}</span>
                  </div>
                  <div className="grand">
                    <span>Total</span>
                    <span>{inr(cart.total)}</span>
                  </div>
                  <div>
                    <span>Estimated delivery</span>
                    <span>~{cart.eta_minutes} min</span>
                  </div>
                </div>
                {cart.over_limit && (
                  <div className="warn-box">
                    Above {inr(cart.over_limit_threshold)}: Genie will ask you one more time before placing this
                    order.
                  </div>
                )}
                {cart.warnings.map((w) => (
                  <div className="warn-box" key={w}>
                    {w}
                  </div>
                ))}
                <div style={{ marginTop: 10 }}>
                  <button
                    className="ghost-btn"
                    style={{ width: '100%' }}
                    onClick={() => sendMessage('clear cart')}
                    disabled={busy}
                  >
                    Clear cart
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="card orders-card">
            <div className="card-pad" style={{ paddingBottom: 6 }}>
              <h3 className="card-title" style={{ marginBottom: 0 }}>
                <span>📦 Orders</span>
                {activeOrders > 0 && <span className="badge ok">{activeOrders} live</span>}
              </h3>
            </div>
            <div className="orders-scroll">
              {orders.length === 0 && (
                <div className="empty-cart" style={{ padding: '0 2px 10px' }}>
                  No orders yet. Place one and track it live here — the status simulator moves it through
                  PLACED → ACCEPTED → PREPARING → OUT_FOR_DELIVERY → DELIVERED.
                </div>
              )}
              {orders.map((o) => {
                const stepIdx =
                  o.status === 'CANCELLED' ? -1 : ORDER_STEPS.indexOf(o.status);
                return (
                  <div className="order" key={o.order_id}>
                    <div className="order-top">
                      <span>{o.restaurant.name}</span>
                      <span
                        className={`badge ${
                          o.status === 'DELIVERED'
                            ? 'ok'
                            : o.status === 'CANCELLED'
                              ? 'err'
                              : 'warn'
                        }`}
                      >
                        {statusLabel(o.status)}
                      </span>
                    </div>
                    <div className="order-items">
                      {o.items.map((i) => `${i.quantity} × ${i.name}`).join(', ')}
                      <br />
                      {inr(o.total)} · ETA ~{o.eta_minutes} min · {o.address}
                    </div>
                    {o.status !== 'CANCELLED' && (
                      <div className="steps">
                        {ORDER_STEPS.map((s, i) => (
                          <span key={s} className={`step ${i <= stepIdx ? 'done' : ''}`} title={s} />
                        ))}
                      </div>
                    )}
                    <div className="order-meta">
                      <span>
                        {o.order_id.slice(0, 12)}… · {new Date(o.placed_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
                      </span>
                      {o.can_cancel && (
                        <button className="link-btn" onClick={() => cancelOrder(o.order_id)}>
                          Cancel order
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </aside>
      </div>

      {profileOpen && (
        <ProfileModal
          user={user}
          onClose={() => setProfileOpen(false)}
          onSaved={(u) => {
            setUser(u);
            setProfileOpen(false);
          }}
        />
      )}
    </div>
  );
}

/* --------------------------- Auth screen -------------------------------- */

function AuthScreen({ onAuth }: { onAuth: (user: User) => void }) {
  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      const res = await fetch(`/api/auth/${mode}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(mode === 'signup' ? { name, email, password } : { email, password }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message || 'Something went wrong. Please try again.');
        return;
      }
      onAuth(data.user);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-wrap">
      <div className="auth-hero">
        <div className="brand-row">
          <div className="brand-mark">🪄</div>
          <div className="brand-name">
            Twiggy <span>Genie</span>
          </div>
        </div>
        <h1>Order food from any AI assistant, over MCP.</h1>
        <p>
          Say “order something spicy under ₹300 that arrives in 30 minutes, no peanuts, I am vegetarian” — in
          Twiggy&apos;s chat or in Claude, ChatGPT or Gemini through our MCP server. Genie gets it right, safely,
          every time.
        </p>
        <div className="hero-bullets">
          <div className="hero-bullet">
            <i>🛡️</i> Allergen and diet guardrails enforced in code, not only in the prompt
          </div>
          <div className="hero-bullet">
            <i>🧾</i> Server-side confirmation id before any order is placed
          </div>
          <div className="hero-bullet">
            <i>🛵</i> Live order tracking from PLACED to DELIVERED
          </div>
          <div className="hero-bullet">
            <i>🔌</i> Remote MCP server at <code>/mcp</code> with per-user bearer tokens
          </div>
        </div>
      </div>

      <div className="auth-card-wrap">
        <form className="auth-card" onSubmit={submit}>
          <div className="auth-tabs">
            <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => setMode('login')}>
              Log in
            </button>
            <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => setMode('signup')}>
              Sign up
            </button>
          </div>

          {error && <div className="form-error">{error}</div>}

          {mode === 'signup' && (
            <div className="field">
              <label htmlFor="name">Name</label>
              <input id="name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Kartik" maxLength={100} />
            </div>
          )}
          <div className="field">
            <label htmlFor="email">Email</label>
            <input
              id="email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              autoComplete="email"
            />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              required
              minLength={mode === 'signup' ? 8 : 1}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={mode === 'signup' ? 'At least 8 characters' : 'Your password'}
              autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            />
          </div>
          <button className="btn-primary" type="submit" disabled={submitting}>
            {submitting ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Log in'}
          </button>
          <p className="auth-hint">
            You can set your diet, allergens, budget and address after sign up.
          </p>
        </form>
      </div>
    </div>
  );
}

/* --------------------------- Profile modal ------------------------------ */

function ProfileModal({
  user,
  onClose,
  onSaved,
}: {
  user: User;
  onClose: () => void;
  onSaved: (user: User) => void;
}) {
  const [address, setAddress] = useState(user.profile.address);
  const [city, setCity] = useState(user.profile.city);
  const [diet, setDiet] = useState(user.profile.diet);
  const [budget, setBudget] = useState(String(user.profile.budget));
  const [allergens, setAllergens] = useState<string[]>(user.profile.allergens);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  function toggleAllergen(a: string) {
    setAllergens((prev) => (prev.includes(a) ? prev.filter((x) => x !== a) : [...prev, a]));
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSaving(true);
    try {
      const res = await fetch('/api/auth/me', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          address,
          city,
          diet,
          budget: Number(budget) || 0,
          allergens,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data?.error?.message || 'Could not save profile.');
        return;
      }
      onSaved(data.user);
    } catch {
      setError('Network error. Please try again.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <form className="modal" onClick={(e) => e.stopPropagation()} onSubmit={save}>
        <h3>Your preferences</h3>
        {error && <div className="form-error">{error}</div>}
        <div className="field">
          <label htmlFor="address">Delivery address</label>
          <input
            id="address"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Flat 402, Indiranagar, Bengaluru"
            maxLength={300}
          />
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="city">City</label>
            <select id="city" value={city} onChange={(e) => setCity(e.target.value)}>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="budget">Default budget (₹)</label>
            <input
              id="budget"
              type="number"
              min={0}
              max={100000}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
          </div>
        </div>
        <div className="field">
          <label htmlFor="diet">Diet</label>
          <select id="diet" value={diet} onChange={(e) => setDiet(e.target.value)}>
            {DIETS.map((d) => (
              <option key={d.value} value={d.value}>
                {d.label}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label>Allergens (never ordered for you)</label>
          <div className="allergen-grid">
            {ALLERGENS.map((a) => (
              <label key={a} className={`check-pill ${allergens.includes(a) ? 'on' : ''}`}>
                <input
                  type="checkbox"
                  checked={allergens.includes(a)}
                  onChange={() => toggleAllergen(a)}
                  style={{ display: 'none' }}
                />
                {allergens.includes(a) ? '✓' : '+'} {a.replace('_', ' ')}
              </label>
            ))}
          </div>
        </div>
        <div className="modal-actions">
          <button type="button" className="ghost-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving…' : 'Save preferences'}
          </button>
        </div>
      </form>
    </div>
  );
}
