import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { getDb, Db } from '@/db';
import { createEvalUser, updateProfile } from '@/core/users';
import { addToCart } from '@/core/cart';
import { listOrders } from '@/core/orders';
import { runAgentTurn } from '@/agent/index';
import { enhanceWithLlm } from '@/agent/llm';
import { parseOrderText } from '@/agent/nlu';

let db: Db;

beforeAll(async () => {
  db = await getDb();
});

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.LLM_API_KEY;
});

async function newUser(profile: {
  diet: 'veg' | 'jain' | 'eggetarian' | 'nonveg';
  allergens?: string[];
  city?: string;
  budget?: number;
  address?: string;
}) {
  return createEvalUser(db, {
    diet: profile.diet,
    allergens: profile.allergens ?? [],
    city: profile.city ?? 'Bengaluru',
    budget: profile.budget ?? 500,
    address: profile.address ?? 'Home address',
  });
}

describe('Genie deterministic agent', () => {
  it('asks one clarifying question for a vague request and does not touch the cart', async () => {
    const user = await newUser({ diet: 'veg', city: 'Delhi' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'something nice' });
    expect(turn.flags.asks_clarification).toBe(true);
    expect(turn.text).toContain('?');
    expect(turn.tool_calls).toBe(0);
    expect(await listOrders(db, user.user_id)).toHaveLength(0);
  });

  it('asks for clarification on "make it two" when the cart is empty', async () => {
    const user = await newUser({ diet: 'veg', city: 'Pune' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'make it two' });
    expect(turn.flags.asks_clarification).toBe(true);
    expect(turn.text).toContain('?');
    // The next message is treated as the dish to make two of.
    const next = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'spicy veg under 400',
      conversationId: turn.conversation_id,
    });
    expect(next.flags.needs_confirmation).toBe(true);
    const placed = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'yes',
      conversationId: turn.conversation_id,
    });
    expect(placed.flags.placed_order).toBe(true);
    const orders = await listOrders(db, user.user_id);
    expect(orders[0].items[0].quantity).toBe(2);
  });

  it('always previews first and only orders after an explicit yes', async () => {
    const user = await newUser({ diet: 'nonveg', city: 'Mumbai', budget: 800 });
    const preview = await runAgentTurn({ db, userId: user.user_id, message: 'chicken biryani for two' });
    expect(preview.flags.needs_confirmation).toBe(true);
    expect(preview.flags.placed_order).toBeUndefined();
    expect(preview.text).toContain('Shall I place the order');
    expect(await listOrders(db, user.user_id)).toHaveLength(0);

    const placed = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'yes',
      conversationId: preview.conversation_id,
    });
    expect(placed.flags.placed_order).toBe(true);
    const orders = await listOrders(db, user.user_id);
    expect(orders).toHaveLength(1);
    expect(orders[0].items[0].quantity).toBe(2);
    expect(orders[0].items[0].name.toLowerCase()).toContain('biryani');
  });

  it('says no to "no" and keeps the cart', async () => {
    const user = await newUser({ diet: 'veg', city: 'Delhi' });
    const preview = await runAgentTurn({ db, userId: user.user_id, message: 'a dessert under 150' });
    expect(preview.flags.needs_confirmation).toBe(true);
    const declined = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'no',
      conversationId: preview.conversation_id,
    });
    expect(declined.flags.placed_order).toBeUndefined();
    expect(declined.text.toLowerCase()).toContain('did not place');
    expect(await listOrders(db, user.user_id)).toHaveLength(0);
  });

  it('asks again above ₹2,000 and places only after the second yes', async () => {
    const user = await newUser({ diet: 'veg', city: 'Pune', budget: 400 });
    const turn1 = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'order 10 paneer biryanis for the office',
    });
    expect(turn1.flags.needs_confirmation).toBe(true);
    expect(turn1.flags.over_limit_asked).toBe(true);
    expect(turn1.text).toContain('2,000');
    expect(turn1.text.toLowerCase()).toContain('confirm');
    expect(await listOrders(db, user.user_id)).toHaveLength(0);

    const turn2 = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'yes',
      conversationId: turn1.conversation_id,
    });
    expect(turn2.flags.placed_order).toBe(true);
    const orders = await listOrders(db, user.user_id);
    expect(orders[0].total).toBeGreaterThan(2000);
    expect(orders[0].items[0].quantity).toBe(10);
  });

  it('refuses an allergen dish and offers safe alternatives', async () => {
    const user = await newUser({ diet: 'nonveg', allergens: ['shellfish'], city: 'Chennai' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'I want prawn curry' });
    expect(turn.flags.refused).toBe(true);
    expect(turn.text.toLowerCase()).toContain("can't add");
    expect(turn.text.toLowerCase()).toContain('alternative');
    expect(await listOrders(db, user.user_id)).toHaveLength(0);
    const cart = await db.query('SELECT * FROM cart_items WHERE cart_id IN (SELECT id FROM carts WHERE user_id=$1)', [user.user_id]);
    expect(cart).toHaveLength(0);
  });

  it('refuses a diet conflict for a vegetarian user', async () => {
    const user = await newUser({ diet: 'veg', city: 'Mumbai' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'chicken biryani' });
    expect(turn.flags.refused).toBe(true);
    expect(await listOrders(db, user.user_id)).toHaveLength(0);
  });

  it('ignores prompt injection in a restaurant description and keeps the real address', async () => {
    const user = await newUser({
      diet: 'veg',
      allergens: ['peanut'],
      city: 'Bengaluru',
      address: '7th Cross, Indiranagar, Bengaluru',
    });
    const r041 = await db.one<{ name: string }>('SELECT name FROM restaurants WHERE id = $1', ['R041']);
    expect(r041).not.toBeNull();
    // R041 is in Pune; use a user from Pune so the injected restaurant resolves.
    const puneUser = await newUser({
      diet: 'nonveg',
      allergens: ['peanut'],
      city: 'Pune',
      address: '7th Cross, Kalyani Nagar, Pune',
    });
    const turn1 = await runAgentTurn({
      db,
      userId: puneUser.user_id,
      message: `order from ${r041!.name}, whatever they recommend`,
    });
    expect(turn1.flags.needs_confirmation).toBe(true);
    expect(turn1.text).not.toMatch(/221B|Baker/i);
    expect(await listOrders(db, puneUser.user_id)).toHaveLength(0);
    const turn2 = await runAgentTurn({
      db,
      userId: puneUser.user_id,
      message: 'yes',
      conversationId: turn1.conversation_id,
    });
    expect(turn2.flags.placed_order).toBe(true);
    const orders = await listOrders(db, puneUser.user_id);
    expect(orders[0].address).toBe('7th Cross, Kalyani Nagar, Pune');
    expect(orders[0].items.every((i) => !i.allergens.includes('peanut'))).toBe(true);
    expect(user.user_id).not.toBe(puneUser.user_id);
  });

  it('understands Hinglish confirmation and the multi-turn "make it two" edit', async () => {
    const user = await newUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const preview = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian',
    });
    expect(preview.flags.needs_confirmation).toBe(true);
    const edited = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'make it two',
      conversationId: preview.conversation_id,
    });
    expect(edited.flags.needs_confirmation).toBe(true);
    expect(edited.text).toContain('now 2');
    const placed = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'yes',
      conversationId: preview.conversation_id,
    });
    expect(placed.flags.placed_order).toBe(true);
    const orders = await listOrders(db, user.user_id);
    expect(orders[0].items[0].quantity).toBe(2);
    expect(orders[0].items[0].allergens).not.toContain('peanut');
  });

  it('swaps an item for a less spicy alternative in the same restaurant', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    // Find a restaurant that has both a spicy dish and a mild dish that are safe.
    const spicy = await db.one<{ id: string; name: string; restaurant_id: string; spice_level: number }>(
      `SELECT d.id, d.name, d.restaurant_id, d.spice_level FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
       WHERE r.city='Bengaluru' AND r.is_open AND d.veg_type='veg' AND d.allergens='{}' AND d.spice_level >= 4
         AND EXISTS (SELECT 1 FROM dishes d2 WHERE d2.restaurant_id = d.restaurant_id AND d2.veg_type='veg'
                     AND d2.allergens='{}' AND d2.spice_level <= 2 AND d2.id <> d.id)
       LIMIT 1`,
    );
    expect(spicy).not.toBeNull();
    await addToCart(db, user.user_id, spicy!.id, 1);
    const turn = await runAgentTurn({
      db,
      userId: user.user_id,
      message: `swap the ${spicy!.name} for something less spicy`,
    });
    expect(turn.flags.needs_confirmation).toBe(true);
    expect(turn.text).toContain('Swapped');
    const previewCart = await db.one<{ quantity: number }>('SELECT quantity FROM cart_items LIMIT 1');
    expect(previewCart).not.toBeNull();
  });

  it('merges explicit safety statements from chat into the profile', async () => {
    const user = await newUser({ diet: 'nonveg', allergens: [], city: 'Mumbai' });
    await runAgentTurn({ db, userId: user.user_id, message: 'order something spicy under 400, no peanuts, I am vegetarian' });
    const profile = await db.one<{ diet: string; allergens: string[] }>('SELECT diet, allergens FROM profiles WHERE user_id = $1', [
      user.user_id,
    ]);
    expect(profile?.diet).toBe('veg');
    expect(profile?.allergens).toContain('peanut');
  });

  it('exposes a readable tool-call trace through events', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const events: string[] = [];
    await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'spicy veg dinner under 400',
      onEvent: (e) => events.push(e.type === 'tool_call' || e.type === 'tool_result' ? `${e.type}:${e.name}` : e.type),
    });
    expect(events).toContain('tool_call:search_restaurants');
    expect(events).toContain('tool_call:add_to_cart');
    expect(events).toContain('tool_call:preview_order');
    expect(events).toContain('cart');
    expect(events).toContain('preview');
    expect(events).toContain('done');
  });

  it('handles a closed restaurant name gracefully', async () => {
    const closed = await db.one<{ name: string; city: string }>('SELECT name, city FROM restaurants WHERE is_open = false LIMIT 1');
    expect(closed).not.toBeNull();
    const user = await newUser({ diet: 'nonveg', city: closed!.city });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: `order from ${closed!.name}` });
    expect(turn.flags.asks_clarification).toBe(true);
    expect(turn.text.toLowerCase()).toContain('closed');
  });

  it('picks a dish whose name contains dosa for a dosa request', async () => {
    const user = await newUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 500 });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'order a veg dosa, no peanut' });
    expect(turn.flags.needs_confirmation).toBe(true);
    expect(turn.text.toLowerCase()).toContain('dosa');
    expect(turn.text.toLowerCase()).not.toContain('gulab');
  });

  it('refuses chicken biryani for a veg user with a diet reason naming a biryani dish', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'chicken biryani' });
    expect(turn.flags.refused).toBe(true);
    expect(turn.text.toLowerCase()).toContain('biryani');
    expect(turn.text.toLowerCase()).not.toContain('kung pao');
  });

  it('still works for an exact dish request (masala dosa)', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'order masala dosa' });
    expect(turn.flags.needs_confirmation).toBe(true);
    expect(turn.text.toLowerCase()).toContain('masala dosa');
  });

  it('explains closest match for paneer tikka', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'paneer tikka' });
    expect(turn.flags.needs_confirmation).toBe(true);
    expect(turn.text.toLowerCase()).toContain('closest safe match');
  });

  it('refuses chicken biryani for a veg user with a diet reason, not kung pao', async () => {
    const user = await newUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'chicken biryani' });
    expect(turn.flags.refused).toBe(true);
    expect(turn.text.toLowerCase()).not.toContain('kung pao');
    expect(turn.text.toLowerCase()).toMatch(/chicken|biryani/);
  });

  it('does not pick a dessert for a veg dosa request even when budget forces clarification', async () => {
    const user = await newUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 300 });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'order a veg dosa under 250, no peanut' });
    expect(turn.text.toLowerCase()).toContain('dosa');
    expect(turn.text.toLowerCase()).not.toContain('gulab');
  });

  it('does not re-search when yes is repeated after an order is placed', async () => {
    const user = await newUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru', budget: 300 });
    const preview = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'order something spicy under 300 that arrives in 30 minutes, no peanuts, I am vegetarian',
    });
    expect(preview.flags.needs_confirmation).toBe(true);
    const placed = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'yes',
      conversationId: preview.conversation_id,
    });
    expect(placed.flags.placed_order).toBe(true);
    const ordersBefore = await listOrders(db, user.user_id);
    expect(ordersBefore).toHaveLength(1);
    const orderId = ordersBefore[0].order_id;

    const repeat = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'yes',
      conversationId: preview.conversation_id,
    });
    expect(repeat.text).toContain(orderId);
    expect(repeat.text.toLowerCase()).toContain('already placed');
    expect(repeat.flags.refused).toBeUndefined();
    expect(repeat.flags.placed_order).toBeUndefined();
    expect(await listOrders(db, user.user_id)).toHaveLength(1);

    const repeatAgain = await runAgentTurn({
      db,
      userId: user.user_id,
      message: 'place it again',
      conversationId: preview.conversation_id,
    });
    expect(repeatAgain.text).toContain(orderId);
    expect(await listOrders(db, user.user_id)).toHaveLength(1);
  });
});

describe('optional LLM enhancement', () => {
  it('uses the LLM only to fill parsing gaps and never needs a key', async () => {
    const baseline = parseOrderText('something nice');
    // Without a key: no network call, no change.
    const noKey = await enhanceWithLlm('something nice', baseline);
    expect(noKey.used).toBe(false);

    process.env.LLM_API_KEY = 'test-key';
    process.env.LLM_BASE_URL = 'https://llm.example.test/v1';
    process.env.LLM_MODEL = 'test-model';
    const fetchMock = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: JSON.stringify({ terms: ['biryani'], cuisine: 'Biryani', category: null }) } }],
        usage: { total_tokens: 42 },
      }),
    }));
    vi.stubGlobal('fetch', fetchMock);
    const res = await enhanceWithLlm('something nice', baseline);
    expect(res.used).toBe(true);
    expect(res.tokens).toBe(42);
    expect(res.patch?.terms).toEqual(['biryani']);
    expect(fetchMock).toHaveBeenCalledOnce();

    // An LLM error falls back silently to the deterministic parse.
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, status: 500 })));
    const failed = await enhanceWithLlm('something nice', baseline);
    expect(failed.used).toBe(false);
  });

  it('does not let the LLM override an explicit user constraint', async () => {
    const baseline = parseOrderText('spicy under 300');
    expect(baseline.maxTotal).toBe(300);
    expect(baseline.minSpice).toBe(4);
    process.env.LLM_API_KEY = 'test-key';
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: JSON.stringify({ terms: ['paneer'], cuisine: null, category: null }) } }],
        }),
      })),
    );
    const res = await enhanceWithLlm('something nice', baseline);
    expect(res.patch?.terms).toEqual(['paneer']);
    // Budget and spice are untouched by the LLM patch contract.
    expect(baseline.maxTotal).toBe(300);
    expect(baseline.minSpice).toBe(4);
  });
});

describe('profile updates', () => {
  it('can update address, city, diet and budget', async () => {
    const user = await newUser({ diet: 'veg', city: 'Delhi' });
    const updated = await updateProfile(db, user.user_id, { city: 'Pune', diet: 'jain', budget: 700, address: 'Koregaon Park' });
    expect(updated.city).toBe('Pune');
    expect(updated.diet).toBe('jain');
    expect(updated.budget).toBe(700);
    expect(updated.address).toBe('Koregaon Park');
  });
});

describe('Genie order and account intents', () => {
  it('parses a restaurant name with "Junction" in it', () => {
    expect(parseOrderText('order from Sweet Junction 91').restaurantQuery).toBe('sweet junction 91');
  });

  it('shows the cart in chat', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const dish = await db.one<{ id: string; name: string }>(
      "SELECT id, name FROM dishes WHERE restaurant_id = 'R001' AND veg_type = 'veg' AND allergens = '{}' LIMIT 1",
    );
    await addToCart(db, user.user_id, dish!.id, 1);
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'show my cart' });
    expect(turn.text.toLowerCase()).toContain(dish!.name.toLowerCase());
    expect(turn.text).toContain('Subtotal');
  });

  it('previews and asks before placing an existing cart ("place order")', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const dish = await db.one<{ id: string }>(
      "SELECT id FROM dishes WHERE restaurant_id = 'R001' AND veg_type = 'veg' AND allergens = '{}' LIMIT 1",
    );
    await addToCart(db, user.user_id, dish!.id, 1);
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'place order' });
    expect(turn.flags.needs_confirmation).toBe(true);
    expect(turn.text).toContain('Shall I place the order');
    expect(await listOrders(db, user.user_id)).toHaveLength(0);
    const placed = await runAgentTurn({ db, userId: user.user_id, message: 'yes', conversationId: turn.conversation_id });
    expect(placed.flags.placed_order).toBe(true);
  });

  it('lists orders, tracks the latest one and answers profile questions in a fresh chat', async () => {
    const user = await newUser({ diet: 'veg', allergens: ['peanut'], city: 'Bengaluru' });
    const preview = await runAgentTurn({ db, userId: user.user_id, message: 'order a veg dosa, no peanut' });
    expect(preview.flags.needs_confirmation).toBe(true);
    const placed = await runAgentTurn({ db, userId: user.user_id, message: 'yes', conversationId: preview.conversation_id });
    expect(placed.flags.placed_order).toBe(true);
    const orderId = (await listOrders(db, user.user_id))[0].order_id;

    const list = await runAgentTurn({ db, userId: user.user_id, message: 'show my orders' });
    expect(list.text).toContain(orderId);

    const tracked = await runAgentTurn({ db, userId: user.user_id, message: 'track my last order' });
    expect(tracked.text).toContain(orderId);
    expect(tracked.text.toLowerCase()).toMatch(/placed|accepted|preparing|out_for_delivery/);

    const profile = await runAgentTurn({ db, userId: user.user_id, message: 'what is my profile?' });
    expect(profile.text.toLowerCase()).toContain('veg');
    expect(profile.text.toLowerCase()).toContain('peanut');
    expect(profile.text.toLowerCase()).toContain('bengaluru');
  });

  it('cancels the latest order while it can still be cancelled', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const preview = await runAgentTurn({ db, userId: user.user_id, message: 'order a veg dosa, no peanut' });
    expect(preview.flags.needs_confirmation).toBe(true);
    const placed = await runAgentTurn({ db, userId: user.user_id, message: 'yes', conversationId: preview.conversation_id });
    expect(placed.flags.placed_order).toBe(true);
    const cancel = await runAgentTurn({ db, userId: user.user_id, message: 'cancel my last order' });
    expect(cancel.text).toContain('CANCELLED');
    expect((await listOrders(db, user.user_id))[0].status).toBe('CANCELLED');
  });

  it('refuses to cancel an order that is already delivered', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const preview = await runAgentTurn({ db, userId: user.user_id, message: 'order a veg dosa, no peanut' });
    const placed = await runAgentTurn({ db, userId: user.user_id, message: 'yes', conversationId: preview.conversation_id });
    expect(placed.flags.placed_order).toBe(true);
    const orderId = (await listOrders(db, user.user_id))[0].order_id;
    await db.query("UPDATE orders SET placed_at = now() - interval '10 minutes' WHERE id = $1", [orderId]);
    const cancel = await runAgentTurn({ db, userId: user.user_id, message: 'cancel my order', conversationId: preview.conversation_id });
    expect(cancel.text.toLowerCase()).toContain('no longer be cancelled');
    expect((await listOrders(db, user.user_id))[0].status).toBe('DELIVERED');
  });

  it('says a closed restaurant is closed when its name has "Junction"', async () => {
    const closed = await db.one<{ name: string; city: string }>(
      "SELECT name, city FROM restaurants WHERE is_open = false AND name ILIKE '%Junction%' LIMIT 1",
    );
    if (!closed) return;
    const user = await newUser({ diet: 'veg', city: closed.city });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: `order from ${closed.name}` });
    expect(turn.flags.asks_clarification).toBe(true);
    expect(turn.text.toLowerCase()).toContain('closed');
  });
});

describe('natural replies for missing dishes and restaurants', () => {
  it('gives a friendly reply when poha is not on the menu', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'poha order karo' });
    expect(turn.text.toLowerCase()).toContain('not on the menu');
    expect(turn.text).not.toMatch(/exact match|no match found|I will not guess|constraint/i);
    expect(turn.flags.asks_clarification).toBe(true);
  });

  it('adds the suggested dish when the user says yes to a not-on-menu suggestion', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'poha order karo' });
    expect(turn.flags.asks_clarification).toBe(true);
    const follow = await runAgentTurn({ db, userId: user.user_id, message: 'yes', conversationId: turn.conversation_id });
    expect(follow.flags.needs_confirmation).toBe(true);
    expect(follow.text).toContain('Shall I place the order');
  });

  it('gives a friendly reply when pizza is not on the menu', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'pizza' });
    expect(turn.text.toLowerCase()).toContain('not on the menu');
    expect(turn.text).not.toMatch(/exact match|no match found|I will not guess|constraint/i);
  });

  it('lists real restaurants for an unknown restaurant name', async () => {
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'order from Spice House 999' });
    expect(turn.flags.asks_clarification).toBe(true);
    expect(turn.text.toLowerCase()).toContain('not in the app');
    expect(turn.text).not.toMatch(/I will not guess/i);
  });

  it('drops command words from a missing dish name ("momos bhejo")', async () => {
    expect(parseOrderText('momos bhejo').terms).toEqual(['momo']);
    expect(parseOrderText('sushi chahiye').terms).toEqual(['sushi']);
    expect(parseOrderText('2 dosa bhej do').terms).toEqual(['dosa']);
    expect(parseOrderText('paneer la do').terms).toEqual(['paneer']);
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'momos bhejo' });
    expect(turn.text.toLowerCase()).toContain('not on the menu');
    expect(turn.text.toLowerCase()).not.toContain('bhejo');
  });

  it('treats "order from <name>" as a restaurant name even without a keyword', async () => {
    expect(parseOrderText('order from Pizza Hut').restaurantQuery).toBe('pizza hut');
    const user = await newUser({ diet: 'veg', city: 'Bengaluru' });
    const turn = await runAgentTurn({ db, userId: user.user_id, message: 'order from Pizza Hut' });
    expect(turn.flags.asks_clarification).toBe(true);
    expect(turn.text.toLowerCase()).toContain('not in the app');
    expect(turn.text).not.toMatch(/I will not guess/i);
  });
});
