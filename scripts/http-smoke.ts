/**
 * HTTP smoke test for the web app API against a running server.
 * Usage: BASE_URL=http://localhost:3000 npm run http:smoke
 * Checks signup, login, sessions, profile update, per-user isolation, chat SSE,
 * tool trace, preview-before-order and placement after "yes".
 */
const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!cond) failures += 1;
}

class Session {
  cookie = '';
  async request(path: string, init: RequestInit = {}) {
    const res = await fetch(`${base}${path}`, {
      ...init,
      headers: {
        'Content-Type': 'application/json',
        ...(this.cookie ? { Cookie: this.cookie } : {}),
        ...(init.headers || {}),
      },
    });
    const setCookie = res.headers.get('set-cookie');
    if (setCookie) this.cookie = setCookie.split(';')[0];
    return res;
  }
}

async function chat(session: Session, message: string, conversationId?: string) {
  const res = await session.request('/api/chat', {
    method: 'POST',
    body: JSON.stringify({ message, conversation_id: conversationId }),
  });
  const raw = await res.text();
  const events = raw
    .split('\n\n')
    .map((chunk) => chunk.split('\n').find((l) => l.startsWith('data:')))
    .filter((l): l is string => !!l && l.slice(5).trim() !== '[DONE]')
    .map((l) => JSON.parse(l.slice(5).trim()));
  return { status: res.status, contentType: res.headers.get('content-type') || '', events };
}

async function main() {
  const email = `smoke-${Date.now()}@example.com`;
  const alice = new Session();
  const bob = new Session();

  // Signup + validation
  const badSignup = await fetch(`${base}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: 'not-an-email', password: '123' }),
  });
  check('signup rejects invalid input', badSignup.status === 400);

  const signup = await alice.request('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ name: 'Alice', email, password: 'supersecret1' }),
  });
  const signupBody = await signup.json();
  check('signup creates user and session', signup.status === 201 && !!signupBody.user?.id && alice.cookie.includes('twiggy_session'));
  const emailAgain = await fetch(`${base}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'supersecret1' }),
  });
  check('duplicate email is rejected', emailAgain.status === 400);

  const me = await alice.request('/api/auth/me');
  check('session cookie reads profile', me.status === 200 && (await me.json()).user.email === email);

  const patch = await alice.request('/api/auth/me', {
    method: 'PATCH',
    body: JSON.stringify({
      address: 'Flat 402, Indiranagar, Bengaluru',
      city: 'Bengaluru',
      diet: 'veg',
      allergens: ['peanut'],
      budget: 400,
    }),
  });
  const patched = await patch.json();
  check(
    'profile update (diet, allergens, address)',
    patch.status === 200 && patched.user.profile.diet === 'veg' && patched.user.profile.allergens.includes('peanut'),
  );

  const wrongLogin = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: 'wrong-password' }),
  });
  check('login with wrong password is rejected', wrongLogin.status === 401);
  const login = await bob.request('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password: 'supersecret1' }),
  });
  check('login works', login.status === 200 && bob.cookie.includes('twiggy_session'));

  // Unauthorized access
  const anonChat = await fetch(`${base}/api/chat`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ message: 'hi' }),
  });
  check('chat requires login', anonChat.status === 401);
  const anonOrders = await fetch(`${base}/api/orders`);
  check('orders require login', anonOrders.status === 401);

  // Chat: vague request asks one question
  const vague = await chat(alice, 'something nice');
  check(
    'chat asks a clarifying question for a vague request',
    vague.contentType.includes('text/event-stream') &&
      vague.events.some((e: any) => e.type === 'text') &&
      vague.events.some((e: any) => e.type === 'done' && e.flags?.asks_clarification === true),
  );

  // Chat: order with preview, then confirm
  const first = await chat(
    alice,
    'order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian',
  );
  const conversationId = first.events.find((e: any) => e.type === 'done')?.conversation_id;
  check('chat streams SSE events', first.status === 200 && first.contentType.includes('text/event-stream'));
  check(
    'chat shows readable tool trace',
    ['search_restaurants', 'add_to_cart', 'preview_order'].every((n) =>
      first.events.some((e: any) => e.type === 'tool_call' && e.name === n),
    ),
  );
  check('chat streams cart updates', first.events.some((e: any) => e.type === 'cart' && e.cart?.items?.length > 0));
  check(
    'agent previews and waits for confirmation',
    !first.events.some((e: any) => e.type === 'order') &&
      first.events.some((e: any) => e.type === 'done' && e.flags?.needs_confirmation === true),
  );
  const previewText = first.events.filter((e: any) => e.type === 'text').map((e: any) => e.text).join(' ');
  check('preview shows total and asks to confirm', previewText.includes('₹') && previewText.includes('Shall I place the order'));

  // No order exists before "yes"
  const ordersBefore = await (await bob.request('/api/orders')).json();
  check('no order exists before yes', Array.isArray(ordersBefore.orders) && ordersBefore.orders.length === 0);

  const confirm = await chat(alice, 'yes', conversationId);
  const placedEvent = confirm.events.find((e: any) => e.type === 'order');
  check(
    'chat places the order after yes',
    !!placedEvent && placedEvent.order.status === 'PLACED' && confirm.events.some((e: any) => e.type === 'done' && e.flags?.placed_order === true),
    placedEvent?.order?.order_id,
  );
  check('placed order respects budget and diet', !!placedEvent && placedEvent.order.total <= 300);
  const orderItems = placedEvent?.order?.items ?? [];
  check(
    'placed order avoids peanut and non-veg',
    orderItems.every((i: any) => !i.allergens.includes('peanut') && i.veg_type === 'veg'),
  );

  // Per-user isolation through HTTP: Bob sees his own orders (same account here), create a second account for isolation
  const carol = new Session();
  await carol.request('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ name: 'Carol', email: `carol-${Date.now()}@example.com`, password: 'supersecret2' }),
  });
  const carolOrders = await (await carol.request('/api/orders')).json();
  check('per-user isolation: other account sees no orders/cart', carolOrders.orders.length === 0 && carolOrders.cart.empty === true);
  const orderId = placedEvent?.order?.order_id;
  if (orderId) {
    const stolen = await carol.request(`/api/orders/${orderId}`);
    check("per-user isolation: cannot read other user's order", stolen.status === 404);
    const cancelStolen = await carol.request(`/api/orders/${orderId}`, { method: 'DELETE' });
    check("per-user isolation: cannot cancel other user's order", cancelStolen.status === 404);
  }

  // Order tracking live + cancel (Alice's own account now logged in as bob session cookie same user)
  if (orderId) {
    const track = await alice.request(`/api/orders/${orderId}`);
    const tracked = await track.json();
    check('order tracking endpoint returns timeline', track.status === 200 && tracked.order.timeline.length >= 1);
    const cancel = await alice.request(`/api/orders/${orderId}`, { method: 'DELETE' });
    const cancelled = await cancel.json();
    check('cancel endpoint works while PLACED', cancel.status === 200 && cancelled.order.status === 'CANCELLED');
  }

  // Logout
  const logout = await alice.request('/api/auth/logout', { method: 'POST' });
  const afterLogout = await alice.request('/api/auth/me');
  check('logout clears the session cookie', logout.status === 200 && afterLogout.status === 401);

  // Security headers
  const home = await fetch(`${base}/`);
  check(
    'security headers are present',
    home.headers.get('x-content-type-options') === 'nosniff' && home.headers.get('x-frame-options') === 'DENY',
  );

  console.log(`\n${failures === 0 ? 'ALL HTTP SMOKE CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
  if (failures > 0) process.exit(1);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
