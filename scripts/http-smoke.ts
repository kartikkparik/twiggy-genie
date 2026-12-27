/**
 * HTTP smoke test for the web app API against a running server.
 *
 * Usage (local): BASE_URL=http://localhost:3000 SMOKE_LOG_FILE=/tmp/twiggy.log npm run http:smoke
 * Usage (live):  BASE_URL=https://your-app.vercel.app VERCEL_TOKEN=... VERCEL_DEPLOYMENT_ID=... npm run http:smoke
 *
 * With no email keys the server uses the console driver and logs the 6-digit
 * code. This script reads that code from the server log file (local) or from
 * Vercel runtime logs (live) to finish signup. Checks signup validation, OTP
 * flow, login/session, profile update, per-user isolation, chat SSE, tool
 * trace, preview-before-order and placement after "yes".
 */
import fs from 'node:fs';
import path from 'node:path';

const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`);
  if (!cond) failures += 1;
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function findCode(text: string, email: string): string | null {
  const re = new RegExp(`To: ${escapeRegExp(email)}[\\s\\S]{0,1200}?code is (\\d{6})`, 'g');
  let match: RegExpExecArray | null;
  let code: string | null = null;
  while ((match = re.exec(text)) !== null) code = match[1];
  return code;
}

function readLogFile(file: string, email: string): string | null {
  try {
    return findCode(fs.readFileSync(file, 'utf8'), email);
  } catch {
    return null;
  }
}

function readVercelProject(): { projectId?: string; teamId?: string } {
  try {
    const raw = fs.readFileSync(path.join(process.cwd(), '.vercel', 'project.json'), 'utf8');
    const parsed = JSON.parse(raw) as { projectId?: string; orgId?: string };
    return { projectId: parsed.projectId, teamId: parsed.orgId };
  } catch {
    return {};
  }
}

function flattenStrings(value: unknown, out: string[]): void {
  if (typeof value === 'string') {
    out.push(value);
  } else if (Array.isArray(value)) {
    for (const item of value) flattenStrings(item, out);
  } else if (value && typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>)) flattenStrings(item, out);
  }
}

async function latestDeploymentId(projectId: string, teamId: string, token: string): Promise<string> {
  const url = `https://api.vercel.com/v6/deployments?projectId=${projectId}&teamId=${teamId}&target=production&limit=5`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Vercel deployments API ${res.status}`);
  const data = (await res.json()) as { deployments?: { uid?: string; state?: string }[] };
  const ready = data.deployments?.find((d) => d.state === 'READY') ?? data.deployments?.[0];
  if (!ready?.uid) throw new Error('No Vercel deployment found');
  return ready.uid;
}

async function readVercelRuntimeLog(email: string): Promise<string | null> {
  const token = process.env.VERCEL_TOKEN;
  if (!token) return null;
  const fromFile = readVercelProject();
  const teamId = process.env.VERCEL_TEAM_ID || fromFile.teamId || '';
  const projectId = process.env.VERCEL_PROJECT_ID || fromFile.projectId || '';
  if (!teamId || !projectId) throw new Error('Set VERCEL_TEAM_ID and VERCEL_PROJECT_ID for live OTP lookup.');
  const deploymentId = process.env.VERCEL_DEPLOYMENT_ID || (await latestDeploymentId(projectId, teamId, token));
  const url = `https://api.vercel.com/v1/projects/${projectId}/deployments/${deploymentId}/runtime-logs?teamId=${teamId}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  let text = '';
  try {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/stream+json' },
      signal: controller.signal,
    });
    if (!res.ok || !res.body) return null;
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const strings: string[] = [];
          flattenStrings(JSON.parse(trimmed), strings);
          text += strings.join('\n') + '\n';
        } catch {
          text += trimmed + '\n';
        }
      }
      const code = findCode(text, email);
      if (code) {
        await reader.cancel().catch(() => undefined);
        return code;
      }
    }
    return findCode(text, email);
  } catch {
    return findCode(text, email);
  } finally {
    clearTimeout(timeout);
  }
}

async function getOtpCode(email: string): Promise<string> {
  const timeoutMs = Number(process.env.SMOKE_OTP_TIMEOUT_MS || 25000);
  const started = Date.now();
  const logFile = process.env.SMOKE_LOG_FILE;
  while (Date.now() - started < timeoutMs) {
    let code: string | null = null;
    if (logFile) {
      code = readLogFile(logFile, email);
    } else if (process.env.VERCEL_TOKEN) {
      code = await readVercelRuntimeLog(email);
    } else {
      throw new Error(
        'Cannot read the signup OTP code. Set SMOKE_LOG_FILE (server console log) for local runs, ' +
          'or VERCEL_TOKEN + VERCEL_DEPLOYMENT_ID for a Vercel deployment.',
      );
    }
    if (code) return code;
    await sleep(500);
  }
  throw new Error(`Timed out waiting for the signup OTP email for ${email}`);
}

class Session {
  cookie = '';
  async request(pathname: string, init: RequestInit = {}) {
    const res = await fetch(`${base}${pathname}`, {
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

async function signupAndVerify(
  session: Session,
  input: { name: string; email: string; password: string },
): Promise<{ startStatus: number; startBody: any; verifyStatus: number; verifyBody: any }> {
  const start = await session.request('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({ ...input, confirm_password: input.password }),
  });
  const startBody = await start.json().catch(() => null);
  const code = await getOtpCode(input.email.trim().toLowerCase());
  const verify = await session.request('/api/auth/signup/verify', {
    method: 'POST',
    body: JSON.stringify({ email: input.email, code }),
  });
  const verifyBody = await verify.json().catch(() => null);
  return { startStatus: start.status, startBody, verifyStatus: verify.status, verifyBody };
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
    body: JSON.stringify({ email: 'not-an-email', password: '123', name: 'A' }),
  });
  check('signup rejects invalid input', badSignup.status === 400);

  const signupStart = await alice.request('/api/auth/signup', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Alice',
      email,
      password: 'supersecret1',
      confirm_password: 'supersecret1',
    }),
  });
  const signupStartBody = await signupStart.json();
  check(
    'signup step one needs OTP and sets no session',
    signupStart.status === 200 &&
      signupStartBody.verification_required === true &&
      !alice.cookie.includes('twiggy_session'),
  );
  const preMe = await alice.request('/api/auth/me');
  check('no session before code is verified', preMe.status === 401);

  const emailCode = await getOtpCode(email);
  const wrongCode = emailCode === '000000' ? '111111' : '000000';
  const wrongVerify = await fetch(`${base}/api/auth/signup/verify`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, code: wrongCode }),
  });
  check('wrong signup code is rejected', wrongVerify.status === 400);

  const verify = await alice.request('/api/auth/signup/verify', {
    method: 'POST',
    body: JSON.stringify({ email, code: emailCode }),
  });
  const signupBody = await verify.json();
  check(
    'correct code creates user and session',
    verify.status === 201 && !!signupBody.user?.id && alice.cookie.includes('twiggy_session'),
  );

  const emailAgain = await fetch(`${base}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'Alice', email, password: 'supersecret1', confirm_password: 'supersecret1' }),
  });
  check('duplicate email returns generic signup shape (no enumeration)', emailAgain.status === 200);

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

  // Login blocked until verified
  const pendingEmail = `pending-${Date.now()}@example.com`;
  await fetch(`${base}/api/auth/signup`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: 'Pending',
      email: pendingEmail,
      password: 'pendingpass1',
      confirm_password: 'pendingpass1',
    }),
  });
  const pendingLogin = await fetch(`${base}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: pendingEmail, password: 'pendingpass1' }),
  });
  const pendingBody = await pendingLogin.json();
  check(
    'login refuses an unverified signup with a clear code',
    pendingLogin.status === 403 &&
      pendingBody?.error?.code === 'EMAIL_NOT_VERIFIED' &&
      pendingBody?.verification_required === true &&
      !(pendingLogin.headers.get('set-cookie') || '').includes('twiggy_session'),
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
  check('login works after verification', login.status === 200 && bob.cookie.includes('twiggy_session'));

  // Forgot password returns one generic response for known and unknown emails
  const forgotKnown = await fetch(`${base}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email }),
  });
  const forgotKnownBody = await forgotKnown.json();
  const forgotUnknown = await fetch(`${base}/api/auth/forgot-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: `missing-${Date.now()}@example.com` }),
  });
  const forgotUnknownBody = await forgotUnknown.json();
  check(
    'forgot password gives one generic response',
    forgotKnown.status === 200 &&
      forgotUnknown.status === 200 &&
      forgotKnownBody.message === forgotUnknownBody.message,
  );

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

  // Per-user isolation through HTTP: create a second account for isolation
  const carol = new Session();
  const carolEmail = `carol-${Date.now()}@example.com`;
  const carolSignup = await signupAndVerify(carol, {
    name: 'Carol',
    email: carolEmail,
    password: 'supersecret2',
  });
  check(
    'second signup verifies and gets a session',
    carolSignup.startStatus === 200 &&
      carolSignup.verifyStatus === 201 &&
      carol.cookie.includes('twiggy_session'),
  );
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
