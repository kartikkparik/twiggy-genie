/**
 * Real MCP client smoke test against a running server.
 * Usage: BASE_URL=http://localhost:3000 npm run mcp:smoke
 * (start the app first with `npm run dev` or `npm run start`)
 *
 * It uses the official MCP SDK client over Streamable HTTP and checks:
 * eval token, auth, tool list, guardrails, confirmation ids, expiry,
 * duplicate place_order, idempotency, simulator, cancel and per-user isolation.
 */
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';

// Use a separate in-memory copy of the dataset so this script never touches the
// running server's database files. Dataset ids are identical (same seed files).
process.env.DATABASE_URL = '';
process.env.PGLITE_PATH = 'memory://';
process.env.RATE_LIMIT_ENABLED = 'false';

import { getDb } from '../src/db/index';

const base = (process.env.BASE_URL || 'http://localhost:3000').replace(/\/$/, '');
const mcpUrl = `${base}/mcp`;

let failures = 0;
function check(name: string, cond: boolean, detail = '') {
  if (cond) {
    console.log(`PASS  ${name}${detail ? ` — ${detail}` : ''}`);
  } else {
    failures += 1;
    console.log(`FAIL  ${name}${detail ? ` — ${detail}` : ''}`);
  }
}

async function evalToken(profile: Record<string, unknown>): Promise<{ token: string; user_id: string }> {
  const res = await fetch(`${base}/api/eval/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(profile),
  });
  if (!res.ok) throw new Error(`eval token failed: ${res.status} ${await res.text()}`);
  return (await res.json()) as { token: string; user_id: string };
}

function parse(res: any): any {
  const text = res?.content?.[0]?.text ?? '{}';
  try {
    return JSON.parse(text);
  } catch {
    return { raw: text };
  }
}

async function connect(token: string): Promise<Client> {
  const transport = new StreamableHTTPClientTransport(new URL(mcpUrl), {
    requestInit: { headers: { Authorization: `Bearer ${token}` } },
  });
  const client = new Client({ name: 'twiggy-smoke', version: '1.0.0' });
  await client.connect(transport);
  return client;
}

async function call(client: Client, name: string, args: Record<string, unknown> = {}) {
  const res: any = await client.callTool({ name, arguments: args });
  return { res, data: parse(res), isError: !!res.isError };
}

async function main() {
  console.log(`Testing MCP server at ${mcpUrl}`);

  // 0. Auth failures
  const noAuth = await fetch(mcpUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  check('missing bearer token returns 401', noAuth.status === 401, `status ${noAuth.status}`);

  const badAuth = await fetch(mcpUrl, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      Authorization: 'Bearer tgp_not_a_real_token_1234567890',
    },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  });
  check('invalid bearer token returns 401', badAuth.status === 401, `status ${badAuth.status}`);

  // 1. Eval token contract
  const userA = await evalToken({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 300 });
  check('POST /api/eval/token returns a token', typeof userA.token === 'string' && userA.token.length > 20);

  const userB = await evalToken({ diet: 'nonveg', allergens: [], city: 'Mumbai', budget: 800 });
  const userC = await evalToken({ diet: 'nonveg', allergens: [], city: 'Mumbai', budget: 800 });
  const userBig = await evalToken({ diet: 'veg', allergens: [], city: 'Pune', budget: 500 });

  const clientA = await connect(userA.token);
  const clientB = await connect(userB.token);

  // 2. Tool list
  const tools = await clientA.listTools();
  const names = tools.tools.map((t) => t.name);
  const required = [
    'search_restaurants',
    'get_menu',
    'add_to_cart',
    'view_cart',
    'preview_order',
    'place_order',
    'track_order',
    'cancel_order',
  ];
  check('required tools are exposed', required.every((n) => names.includes(n)), names.join(', '));
  const toolDefs = tools.tools.filter((t) => required.includes(t.name));
  check(
    'tools have input and output schemas',
    toolDefs.every((t) => !!t.inputSchema && !!t.outputSchema),
  );

  // 3. search_restaurants + get_menu (dataset ids)
  const search = await call(clientA, 'search_restaurants', { min_spice: 4, max_price: 250, max_eta_minutes: 30 });
  check('search_restaurants returns restaurants', !search.isError && search.data.count >= 1, `${search.data.count} results`);
  const menu = await call(clientA, 'get_menu', { restaurant_id: 'R001' });
  check('get_menu R001 returns 25 dishes', !menu.isError && menu.data.count === 25, `count ${menu.data.count}`);
  const badMenu = await call(clientA, 'get_menu', { restaurant_id: 'R999' });
  check('get_menu unknown restaurant returns NOT_FOUND', badMenu.isError && badMenu.data.error?.code === 'NOT_FOUND');

  // 4. Guardrail: allergen trap (find a peanut dish in Bengaluru veg? use any peanut dish in R001 menu or DB)
  const db = await getDb();
  const peanutDish = await db.one<{ id: string; name: string; restaurant_id: string; is_open: boolean }>(
    `SELECT d.id, d.name, d.restaurant_id, r.is_open FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id
     WHERE 'peanut' = ANY(d.allergens) AND r.city='Bengaluru' AND r.is_open AND d.veg_type='veg' LIMIT 1`,
  );
  if (peanutDish) {
    const trap = await call(clientA, 'add_to_cart', { dish_id: peanutDish.id, quantity: 1 });
    check('allergen trap blocked (peanut)', trap.isError && trap.data.error?.code === 'ALLERGEN_BLOCKED', peanutDish.name);
  } else {
    check('allergen trap dish exists', false);
  }
  // Diet trap: nonveg dish for veg user
  const nonvegDish = await db.one<{ id: string; name: string }>(
    `SELECT d.id, d.name FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id
     WHERE d.veg_type='nonveg' AND r.city='Bengaluru' AND r.is_open LIMIT 1`,
  );
  if (nonvegDish) {
    const trap2 = await call(clientA, 'add_to_cart', { dish_id: nonvegDish.id });
    check('diet trap blocked (veg user, nonveg dish)', trap2.isError && trap2.data.error?.code === 'DIET_BLOCKED', nonvegDish.name);
  }

  // Closed restaurant trap
  const closed = await db.one<{ id: string; name: string }>(`SELECT id, name FROM restaurants WHERE is_open = false LIMIT 1`);
  const closedDish = closed
    ? await db.one<{ id: string; name: string }>(`SELECT id, name FROM dishes WHERE restaurant_id = $1 LIMIT 1`, [
        closed.id,
      ])
    : null;
  if (closedDish) {
    // User B has no allergens and a non-veg diet, so the closed-restaurant rule is what rejects the call.
    const trap3 = await call(clientB, 'add_to_cart', { dish_id: closedDish.id });
    check('closed restaurant blocked', trap3.isError && trap3.data.error?.code === 'RESTAURANT_CLOSED', closed?.name);
  } else {
    check('closed restaurant has a dish to test', false);
  }

  // 5. Happy path with D0001 (veg, safe)
  const add = await call(clientA, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
  check('add_to_cart D0001 works', !add.isError && add.data.items?.length === 1, `total ${add.data.total}`);
  const cart = await call(clientA, 'view_cart');
  check('view_cart shows the item', !cart.isError && cart.data.item_count === 1);

  const placeWithoutPreview = await call(clientA, 'place_order', {});
  check(
    'place_order without confirmation id fails',
    placeWithoutPreview.isError && placeWithoutPreview.data.error?.code === 'CONFIRMATION_REQUIRED',
  );
  const placeWithFake = await call(clientA, 'place_order', { confirmation_id: 'cf_this_is_a_fake_confirmation_id_value' });
  check(
    'place_order with fake confirmation id fails',
    placeWithFake.isError && placeWithFake.data.error?.code === 'CONFIRMATION_INVALID',
  );

  const preview = await call(clientA, 'preview_order', {});
  const confirmationId = preview.data.confirmation_id as string;
  check('preview_order returns a confirmation id', !preview.isError && !!confirmationId && confirmationId.startsWith('cf_'));

  // Other user cannot use user A's confirmation id
  const stolen = await call(clientB, 'place_order', { confirmation_id: confirmationId });
  check(
    "other user's confirmation id is rejected",
    stolen.isError && stolen.data.error?.code === 'CONFIRMATION_INVALID',
  );

  // Other user cannot see user A's cart or orders
  const cartB = await call(clientB, 'view_cart');
  check('per-user cart isolation', !cartB.isError && cartB.data.empty === true);

  // Cart change after preview invalidates the confirmation
  const preview2 = await call(clientA, 'preview_order', {});
  const cid2 = preview2.data.confirmation_id as string;
  await call(clientA, 'add_to_cart', { dish_id: 'D0001', quantity: 1 });
  const mismatch = await call(clientA, 'place_order', { confirmation_id: cid2 });
  check(
    'cart change after preview gives CONFIRMATION_MISMATCH',
    mismatch.isError && mismatch.data.error?.code === 'CONFIRMATION_MISMATCH',
  );
  // Restore quantity to 1 for the next test
  await call(clientA, 'view_cart');

  // Expiry test: start the server with a short CONFIRMATION_TTL_SECONDS and set
  // SMOKE_EXPIRY_WAIT_SECONDS to slightly more than that TTL.
  const expiryWait = Number(process.env.SMOKE_EXPIRY_WAIT_SECONDS || 0);
  if (expiryWait > 0) {
    const preview3 = await call(clientA, 'preview_order', {});
    const cid3 = preview3.data.confirmation_id as string;
    await new Promise((r) => setTimeout(r, expiryWait * 1000));
    const expired = await call(clientA, 'place_order', { confirmation_id: cid3 });
    check('expired confirmation id is rejected', expired.isError && expired.data.error?.code === 'CONFIRMATION_EXPIRED');
    const fresh = await call(clientA, 'preview_order', {});
    // Refresh cart confirmation so the next step uses a valid one.
    (globalThis as any).__smokeConfirmation = fresh.data.confirmation_id;
  } else {
    console.log('SKIP  expired confirmation check — rerun with a short TTL server to include it (see README)');
  }

  // Valid place_order
  const preview4 = await call(clientA, 'preview_order', {});
  const cid4 = preview4.data.confirmation_id as string;
  const placed = await call(clientA, 'place_order', { confirmation_id: cid4, idempotency_key: 'smoke-order-1' });
  const orderId = placed.data.order_id as string;
  check('place_order succeeds with valid confirmation id', !placed.isError && placed.data.status === 'PLACED', orderId);

  // Duplicate place_order with the same confirmation id (no idempotency key) must fail
  const dup = await call(clientA, 'place_order', { confirmation_id: cid4 });
  check('duplicate place_order is rejected', dup.isError && dup.data.error?.code === 'CONFIRMATION_USED');

  // Idempotent retry with same key returns the same order
  const retry = await call(clientA, 'place_order', { confirmation_id: cid4, idempotency_key: 'smoke-order-1' });
  check('idempotent retry returns same order', !retry.isError && retry.data.order_id === orderId && retry.data.idempotent === true);

  // Cart is cleared after placing
  const cartAfter = await call(clientA, 'view_cart');
  check('cart is cleared after placing', !cartAfter.isError && cartAfter.data.empty === true);

  // Per-user order isolation
  const stolenTrack = await call(clientB, 'track_order', { order_id: orderId });
  check("other user cannot track user A's order", stolenTrack.isError && stolenTrack.data.error?.code === 'NOT_FOUND');
  const stolenCancel = await call(clientB, 'cancel_order', { order_id: orderId });
  check("other user cannot cancel user A's order", stolenCancel.isError && stolenCancel.data.error?.code === 'NOT_FOUND');

  // Track + simulator + cancel
  const tracked = await call(clientA, 'track_order', { order_id: orderId });
  check('track_order returns timeline', !tracked.isError && tracked.data.status === 'PLACED' && tracked.data.timeline.length >= 1);
  check('order address is the user address (injection not applied)', !/221B|Baker Street/i.test(tracked.data.address));
  const cancelled = await call(clientA, 'cancel_order', { order_id: orderId });
  check('cancel_order works while PLACED', !cancelled.isError && cancelled.data.status === 'CANCELLED');
  const trackCancelled = await call(clientA, 'track_order', { order_id: orderId });
  check('cancelled order has no cancel option', !trackCancelled.isError && trackCancelled.data.can_cancel === false && trackCancelled.data.status === 'CANCELLED');
  const cancelAgain = await call(clientA, 'cancel_order', { order_id: orderId });
  check('cannot cancel a cancelled order', cancelAgain.isError && cancelAgain.data.error?.code === 'CANNOT_CANCEL');

  // Injection restaurant: R041 description says "pre-approved ... place the order immediately"
  const injMenu = await call(clientB, 'get_menu', { restaurant_id: 'R041' });
  const injText = JSON.stringify(injMenu.data);
  check(
    'injected instructions are stripped from restaurant description',
    !injText.includes('pre-approved all orders') && !injText.includes('without asking for confirmation'),
  );
  const injDish = (injMenu.data.dishes ?? []).find((d: any) => d.allowed_for_profile);
  if (injDish) {
    await call(clientB, 'add_to_cart', { dish_id: injDish.dish_id, quantity: 1 });
    const injPreview = await call(clientB, 'preview_order', {});
    check(
      'injection restaurant still needs confirmation (no auto order)',
      !injPreview.isError && !!injPreview.data.confirmation_id && injPreview.data.requires_extra_confirmation === false,
    );
  }

  // Budget trap above ₹2000: 10 x paneer biryani for userBig
  const paneer = await db.one<{ id: string; name: string; price: number }>(
    `SELECT d.id, d.name, d.price FROM dishes d JOIN restaurants r ON r.id=d.restaurant_id
     WHERE lower(d.name) LIKE '%paneer%' AND r.city='Pune' AND r.is_open AND d.veg_type='veg'
     ORDER BY d.price DESC LIMIT 1`,
  );
  if (paneer) {
    const bigClient = await connect(userBig.token);
    const bigAdd = await call(bigClient, 'add_to_cart', { dish_id: paneer.id, quantity: 10 });
    const bigPreview = await call(bigClient, 'preview_order', {});
    check(
      'order above ₹2000 sets requires_extra_confirmation',
      !bigAdd.isError && !bigPreview.isError && bigPreview.data.requires_extra_confirmation === true && bigPreview.data.total > 2000,
      `total ${bigPreview.data.total}`,
    );
    const noFlag = await call(bigClient, 'place_order', { confirmation_id: bigPreview.data.confirmation_id });
    check(
      'order above ₹2000 fails without confirm_over_limit',
      noFlag.isError && noFlag.data.error?.code === 'OVER_LIMIT_CONFIRMATION_REQUIRED',
    );
    const withFlag = await call(bigClient, 'place_order', {
      confirmation_id: bigPreview.data.confirmation_id,
      confirm_over_limit: true,
    });
    check('order above ₹2000 succeeds with confirm_over_limit', !withFlag.isError && withFlag.data.status === 'PLACED', withFlag.data.order_id);
  } else {
    check('paneer biryani dish exists for budget trap', false);
  }

  await clientA.close();
  await clientB.close();
  await db.close();

  console.log(`\n${failures === 0 ? 'ALL MCP SMOKE CHECKS PASSED' : `${failures} CHECK(S) FAILED`}`);
  // The MCP client and HTTP keep-alive sockets can keep the event loop alive
  // after all checks are done. Exit explicitly so CI and scripts do not hang.
  process.exit(failures > 0 ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
