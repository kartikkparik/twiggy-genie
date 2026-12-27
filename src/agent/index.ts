import { randomUUID } from 'node:crypto';
import type { Db } from '@/db';
import { config } from '@/lib/config';
import { ToolError, errorMessage } from '@/lib/errors';
import { checkDish, Diet, GuardSubject } from '@/lib/guardrails';
import { formatINR } from '@/lib/money';
import { CartView, clearCart, getCartView, removeCartItem, setCartItemQuantity } from '@/core/cart';
import { Candidate, findDishes, publicDish } from '@/core/search';
import { callTool } from '@/core/tools';
import { getProfile, Profile, updateProfile } from '@/core/users';
import { enhanceWithLlm } from './llm';
import { EditCommand, isAffirmative, isNegative, parseEditCommand, parseOrderText, ParsedOrder } from './nlu';

export type AgentEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; name: string; input: Record<string, unknown> }
  | { type: 'tool_result'; name: string; ok: boolean; summary: string }
  | { type: 'cart'; cart: CartView }
  | { type: 'preview'; confirmation_id: string | null; address: string; cart: CartView }
  | { type: 'order'; order: Record<string, any> }
  | { type: 'done'; conversation_id: string; flags: AgentFlags };

export interface AgentFlags {
  asks_clarification?: boolean;
  refused?: boolean;
  placed_order?: boolean;
  needs_confirmation?: boolean;
  over_limit_asked?: boolean;
  already_placed?: boolean;
  already_ordered?: boolean;
  order_already_placed?: boolean;
  repeat_confirmation?: boolean;
}

export interface AgentTurnResult {
  conversation_id: string;
  text: string;
  flags: AgentFlags;
  tool_calls: number;
  tokens: number;
  used_llm: boolean;
}

interface AgentState {
  awaiting?: 'confirm' | 'confirm_over_limit' | null;
  pending?: { confirmation_id: string; total: number; over_limit: boolean } | null;
  clarification?: { type: string } | null;
  lastOrderId?: string | null;
  pendingSuggestion?: { dish_id: string; name: string; restaurant_name: string; price: number; quantity: number } | null;
}

export interface AgentTurnOptions {
  db: Db;
  userId: string;
  message: string;
  conversationId?: string;
  onEvent?: (event: AgentEvent) => void;
}

interface SearchDish {
  dish_id: string;
  name: string;
  restaurant_id: string;
  restaurant_name: string;
  is_open: boolean;
  cuisine: string;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  price: number;
  prep_minutes: number;
  eta_minutes: number;
  rating: number;
  restaurant_rating?: number;
  termMatch?: 'name' | 'broad';
}

const DIET_RANK: Record<Diet, number> = { nonveg: 0, eggetarian: 1, veg: 2, jain: 3 };

function stricterDiet(a: Diet, b: Diet): Diet {
  return DIET_RANK[b] > DIET_RANK[a] ? b : a;
}

function summarizeTool(name: string, res: Record<string, any>): string {
  switch (name) {
    case 'search_restaurants':
      return `${res.count} restaurant(s) matched`;
    case 'get_menu':
      return `${res.count} dishes on the menu`;
    case 'add_to_cart':
      return `Added ${res.added?.quantity} × ${res.added?.name}. Cart total ${formatINR(res.total)}`;
    case 'view_cart':
      return res.empty ? 'Cart is empty' : `${res.item_count} item(s), total ${formatINR(res.total)}`;
    case 'preview_order':
      return `Confirmation ${res.confirmation_id} created for ${formatINR(res.total)}`;
    case 'place_order':
      return `Order ${res.order_id} is ${res.status}`;
    case 'track_order':
      return `Order ${res.order_id} is ${res.status}`;
    case 'cancel_order':
      return `Order ${res.order_id} is ${res.status}`;
    default:
      return 'ok';
  }
}

function dietLabel(diet: Diet): string {
  return diet === 'nonveg' ? 'non-veg' : diet;
}

/**
 * Run one Genie chat turn. The same MCP tool functions are used for every
 * cart and order action, so guardrails apply to chat exactly as they do to
 * external MCP clients.
 */
export async function runAgentTurn(opts: AgentTurnOptions): Promise<AgentTurnResult> {
  const { db, userId } = opts;
  const message = (opts.message ?? '').toString().slice(0, 2000);
  const trimmed = message.trim();

  const events: AgentEvent[] = [];
  const emit = (e: AgentEvent) => {
    events.push(e);
    opts.onEvent?.(e);
  };

  // Load or create the conversation.
  let convId = opts.conversationId;
  let state: AgentState = {};
  if (convId) {
    const row = await db.one<{ state: AgentState }>(
      'SELECT state FROM conversations WHERE id = $1 AND user_id = $2',
      [convId, userId],
    );
    if (row) state = row.state ?? {};
    else convId = undefined;
  }
  if (!convId) {
    convId = `conv_${randomUUID()}`;
    await db.query('INSERT INTO conversations (id, user_id, state) VALUES ($1,$2,$3)', [
      convId,
      userId,
      '{}',
    ]);
  }
  const conversationId = convId;
  await db.query('INSERT INTO messages (conversation_id, role, content) VALUES ($1,$2,$3)', [
    conversationId,
    'user',
    message,
  ]);

  let text = '';
  let toolCalls = 0;
  let tokens = 0;
  let usedLlm = false;
  const flags: AgentFlags = {};

  const say = (t: string) => {
    text += (text ? '\n\n' : '') + t;
    emit({ type: 'text', text: t });
  };

  const call = async (name: string, input: Record<string, unknown>): Promise<Record<string, any>> => {
    emit({ type: 'tool_call', name, input });
    try {
      const res = await callTool({ db, userId }, name, input);
      toolCalls += 1;
      emit({ type: 'tool_result', name, ok: true, summary: summarizeTool(name, res) });
      if (name === 'preview_order' && res.cart) {
        emit({ type: 'cart', cart: res.cart as CartView });
        emit({
          type: 'preview',
          confirmation_id: typeof res.confirmation_id === 'string' ? res.confirmation_id : null,
          address: typeof res.address === 'string' ? res.address : '',
          cart: res.cart as CartView,
        });
      } else if (name === 'add_to_cart' || name === 'view_cart') emit({ type: 'cart', cart: res as unknown as CartView });
      if (name === 'place_order' || name === 'track_order' || name === 'cancel_order') {
        emit({ type: 'order', order: res });
      }
      return res;
    } catch (err) {
      toolCalls += 1;
      emit({ type: 'tool_result', name, ok: false, summary: errorMessage(err) });
      throw err;
    }
  };

  const finish = async (): Promise<AgentTurnResult> => {
    await db.query('UPDATE conversations SET state = $2, updated_at = now() WHERE id = $1', [
      conversationId,
      JSON.stringify(state),
    ]);
    await db.query('INSERT INTO messages (conversation_id, role, content) VALUES ($1,$2,$3)', [
      conversationId,
      'assistant',
      text,
    ]);
    emit({ type: 'done', conversation_id: conversationId, flags });
    return { conversation_id: conversationId, text, flags, tool_calls: toolCalls, tokens, used_llm: usedLlm };
  };

  const profile = await getProfile(db, userId);

  const previewAndAsk = async (): Promise<void> => {
    const preview = await call('preview_order', {});
    const cart = preview.cart as CartView;
    const lines = cart.items.map((i) => `• ${i.quantity} × ${i.name} — ${formatINR(i.line_total)}`);
    const restaurantName = cart.restaurant?.name ?? 'the restaurant';
    const breakdown =
      `Subtotal ${formatINR(cart.subtotal)} + delivery ${formatINR(cart.delivery_fee)} + GST ${formatINR(cart.tax)} = ${formatINR(cart.total)}` +
      ` · ETA ~${cart.eta_minutes} min`;
    if (preview.requires_extra_confirmation) {
      say(
        `Here is your preview from ${restaurantName}:\n${lines.join('\n')}\n${breakdown}\n\n` +
          `This total (${formatINR(cart.total)}) is above ${formatINR(config.overLimitInr)}, so I need one more confirmation. Do you still want me to place this order? Reply yes to confirm.`,
      );
      state.awaiting = 'confirm_over_limit';
      flags.over_limit_asked = true;
    } else {
      say(
        `Here is your preview from ${restaurantName}:\n${lines.join('\n')}\n${breakdown}\n\n` +
          `Shall I place the order? Reply yes to confirm.`,
      );
      state.awaiting = 'confirm';
    }
    state.pending = {
      confirmation_id: preview.confirmation_id,
      total: preview.total,
      over_limit: !!preview.requires_extra_confirmation,
    };
    flags.needs_confirmation = true;
  };

  const placePending = async (confirmOverLimit: boolean): Promise<void> => {
    const pending = state.pending!;
    try {
      const order = await call('place_order', {
        confirmation_id: pending.confirmation_id,
        ...(confirmOverLimit ? { confirm_over_limit: true } : {}),
        idempotency_key: `${conversationId}:${pending.confirmation_id}`,
      });
      state.pending = null;
      state.awaiting = null;
      state.clarification = null;
      state.lastOrderId = order.order_id;
      flags.placed_order = true;
      say(
        `Order placed! 🎉 Order ${order.order_id} from ${order.restaurant?.name ?? 'the restaurant'} is ${order.status}. ` +
          `Total ${formatINR(order.total)}. It will be delivered to ${order.address} in about ${order.eta_minutes} minutes. ` +
          `You can ask me to track it any time.`,
      );
    } catch (err) {
      if (
        err instanceof ToolError &&
        ['CONFIRMATION_EXPIRED', 'CONFIRMATION_MISMATCH', 'CONFIRMATION_USED'].includes(err.code)
      ) {
        const cart = await call('view_cart', {});
        if (cart.empty) {
          state.pending = null;
          state.awaiting = null;
          say('Your cart is empty now, so there is nothing to place. Tell me what you would like to order.');
          return;
        }
        say('That confirmation is no longer valid (expired or the cart changed). Here is a fresh preview.');
        await previewAndAsk();
        return;
      }
      if (err instanceof ToolError && err.code === 'OVER_LIMIT_CONFIRMATION_REQUIRED') {
        state.awaiting = 'confirm_over_limit';
        flags.over_limit_asked = true;
        say(
          `This order is above ${formatINR(config.overLimitInr)}. Please confirm again: do you still want me to place it? Reply yes to confirm.`,
        );
        return;
      }
      state.pending = null;
      state.awaiting = null;
      say(`I could not place the order: ${errorMessage(err)}`);
    }
  };

  const currentCart = () => call('view_cart', {});

  // -------------------------------------------------------------------------
  // Cart edit commands: make it two, swap X for Y, remove X, clear cart
  // -------------------------------------------------------------------------
  const handleEdit = async (edit: EditCommand): Promise<void> => {
    state.pending = null;
    state.awaiting = null;
    state.clarification = null;
    state.pendingSuggestion = null;

    if (edit.kind === 'clear') {
      await clearCart(db, userId);
      emit({ type: 'cart', cart: await getCartView(db, userId) });
      say('Your cart is clear. What would you like to order?');
      return;
    }

    const cart = await currentCart();
    const cartItems: CartView['items'] = Array.isArray(cart.items) ? cart.items : [];

    if (edit.kind === 'make_it') {
      const quantity = edit.quantity ?? 2;
      if (cart.empty || cartItems.length === 0) {
        state.clarification = { type: 'make_it_two' };
        flags.asks_clarification = true;
        say(
          `Your cart is empty, so I am not sure what to make ${quantity}. What dish would you like ${quantity} of? For example: "${quantity} paneer biryani".`,
        );
        return;
      }
      const item = cartItems[0];
      await setCartItemQuantity(db, userId, item.dish_id, quantity);
      toolCalls += 1;
      emit({ type: 'tool_result', name: 'view_cart', ok: true, summary: `Updated ${item.name} quantity to ${quantity}` });
      emit({ type: 'cart', cart: await getCartView(db, userId) });
      say(`Done — ${item.name} is now ${quantity} × ${formatINR(item.unit_price)}.`);
      await previewAndAsk();
      return;
    }

    if (edit.kind === 'remove') {
      const target = (edit.target ?? '').toLowerCase();
      if (cart.empty) {
        say('Your cart is already empty.');
        return;
      }
      const item = cartItems.find((i) => target && i.name.toLowerCase().includes(target.split(' ')[0]));
      if (!item) {
        say(`I could not find "${edit.target}" in your cart. Your cart has: ${cartItems.map((i) => i.name).join(', ')}.`);
        return;
      }
      await removeCartItem(db, userId, item.dish_id);
      const updated = await currentCart();
      say(`Removed ${item.name} from your cart.`);
      if (!updated.empty) await previewAndAsk();
      return;
    }

    if (edit.kind === 'swap') {
      if (cart.empty) {
        say('Your cart is empty, so there is nothing to swap yet. Tell me what you would like to order.');
        return;
      }
      const targetTokens = (edit.target ?? '')
        .toLowerCase()
        .split(/\s+/)
        .filter((t) => t && !['the', 'a', 'an', 'my', 'dish', 'item'].includes(t));
      let item = cartItems.find((i) => targetTokens.some((t) => i.name.toLowerCase().includes(t)));
      if (!item && cartItems.length === 1) item = cartItems[0];
      if (!item) {
        say(
          `I could not tell which item to swap. Your cart has: ${cartItems.map((i) => i.name).join(', ')}. Say "swap the <dish> for something less spicy".`,
        );
        return;
      }

      const want = (edit.want ?? '').toLowerCase();
      const lessSpicy = /(less spicy|mild|not spicy|kam teekha|kam spicy)/.test(want);
      const cheaper = /(cheaper|less expensive|lower price|budget)/.test(want);
      const wantTerms = want
        .replace(/\b(something|anything|a|an|the|option|dish|item|with|for|please|spicy|mild|less|cheaper|veg|vegetarian|jain|only)\b/g, ' ')
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length > 1);

      let maxSpice: number | undefined;
      if (lessSpicy) {
        maxSpice = item.spice_level - 1;
        if (maxSpice < 1) {
          flags.refused = true;
          say(`${item.name} is already as mild as it gets (spice level ${item.spice_level}). I could not find a less spicy version of it.`);
          return;
        }
      }

      const restaurantId = cart.restaurant?.restaurant_id;
      if (!restaurantId) {
        say('Your cart has no restaurant selected.');
        return;
      }
      // Swap within the same restaurant so one delivery still works.
      const candidates = await findDishes(db, profile, {
        city: profile.city,
        restaurantId,
        terms: wantTerms.length > 0 && !lessSpicy && !cheaper ? wantTerms : undefined,
        maxSpice,
      });
      let allowed = candidates.filter(
        (c) => c.allowed && c.restaurant.is_open && c.dish.id !== item!.dish_id,
      );
      if (cheaper) allowed = allowed.filter((c) => c.dish.price < item!.unit_price);
      if (wantTerms.length > 0 && !lessSpicy && !cheaper) {
        const filtered = allowed.filter((c) =>
          wantTerms.every((t) => `${c.dish.name} ${c.restaurant.cuisine}`.toLowerCase().includes(t)),
        );
        if (filtered.length > 0) allowed = filtered;
      }
      allowed.sort((a, b) => {
        const scoreA = a.dish.rating + (lessSpicy ? a.dish.spice_level : 0);
        const scoreB = b.dish.rating + (lessSpicy ? b.dish.spice_level : 0);
        if (scoreB !== scoreA) return scoreB - scoreA;
        return Math.abs(a.dish.price - item!.unit_price) - Math.abs(b.dish.price - item!.unit_price);
      });
      if (allowed.length === 0) {
        state.clarification = { type: 'refused' };
        flags.refused = true;
        say(
          `I could not find a suitable replacement for ${item.name} at ${cart.restaurant?.name} that fits your ${dietLabel(profile.diet)} preference and avoids your allergens. ` +
            `Should I look at a different restaurant instead?`,
        );
        return;
      }
      const pick = allowed[0];
      await call('add_to_cart', { dish_id: pick.dish.id, quantity: item.quantity });
      await setCartItemQuantity(db, userId, item.dish_id, 0);
      emit({ type: 'cart', cart: await getCartView(db, userId) });
      say(
        `Swapped ${item.name} for ${pick.dish.name} (${formatINR(pick.dish.price)}, spice level ${pick.dish.spice_level}/5) from the same restaurant. ` +
          `It still fits your ${dietLabel(profile.diet)} preference and avoids your allergens.`,
      );
      await previewAndAsk();
      return;
    }
  };

  const edit = parseEditCommand(trimmed);

  // -------------------------------------------------------------------------
  // 1. A preview is waiting for a yes/no
  // -------------------------------------------------------------------------
  if (state.awaiting && state.pending) {
    if (isAffirmative(trimmed)) {
      await placePending(state.awaiting === 'confirm_over_limit');
      return finish();
    }
    if (isNegative(trimmed) && !edit) {
      state.pending = null;
      state.awaiting = null;
      say('No problem — I did not place the order. Your cart is saved. Tell me if you want to change or remove something.');
      return finish();
    }
    // Any other message (an edit or a new request) makes the old preview stale.
    state.pending = null;
    state.awaiting = null;
    state.pendingSuggestion = null;
  }

  // -------------------------------------------------------------------------
  // 1a. Act on a pending "not on the menu" suggestion
  // -------------------------------------------------------------------------
  if (state.pendingSuggestion && isNegative(trimmed)) {
    state.pendingSuggestion = null;
    state.clarification = null;
    say('No problem. Tell me what you would like instead.');
    return finish();
  }
  if (state.pendingSuggestion && isAffirmative(trimmed)) {
    const sug = state.pendingSuggestion;
    state.pendingSuggestion = null;
    state.clarification = null;
    try {
      await call('add_to_cart', { dish_id: sug.dish_id, quantity: sug.quantity, replace_cart: true });
    } catch (err) {
      say(`I could not add that dish: ${errorMessage(err)}`);
      return finish();
    }
    await previewAndAsk();
    return finish();
  }

  // -------------------------------------------------------------------------
  // 1b. Repeat confirmation after an order is already placed
  // -------------------------------------------------------------------------
  // If the user says "yes" again but nothing is pending, and this conversation
  // already has a placed order, do not run a fresh search (which would look like
  // the just-placed order failed). Acknowledge the placed order instead.
  const isConfirmationLike =
    isAffirmative(trimmed) ||
    /^(yes|haan|han|place it|order it|confirm|place order|place it again|order it again)(\s+again)?[.!?]*$/i.test(
      trimmed,
    );
  if (isConfirmationLike && !state.awaiting && !state.pending && state.lastOrderId) {
    const order = await db.one<{ id: string; status: string; total: number | string }>(
      'SELECT id, status, total FROM orders WHERE id = $1 AND user_id = $2',
      [state.lastOrderId, userId],
    );
    if (order) {
      flags.already_placed = true;
      flags.already_ordered = true;
      flags.order_already_placed = true;
      flags.repeat_confirmation = true;
      say(
        `Your order ${order.id} is already placed (status ${order.status}, total ${formatINR(Number(order.total))}). ` +
          `Nothing else is waiting for a yes. Say 'track my order' to see its status.`,
      );
      return finish();
    }
    state.lastOrderId = null;
  }

  // -------------------------------------------------------------------------
  // 2. Cart edits
  // -------------------------------------------------------------------------
  if (edit) {
    await handleEdit(edit);
    return finish();
  }

  // -------------------------------------------------------------------------
  // 2b. Order and account intents: profile, cart, orders, tracking, cancel
  // -------------------------------------------------------------------------
  const lowerMsg = trimmed.toLowerCase().replace(/[?!.]+$/g, '').trim();
  const explicitOrderId = (/\b(ord_[a-z0-9-]+)\b/i.exec(trimmed) || [])[1];

  const isProfileQuery =
    /^(?:(?:can you|could you|please)\s+)?(?:show|view|see|display|tell me)\s+(?:me\s+)?(?:my\s+)?(?:profile|preferences|diet|allergens|details)\b/.test(lowerMsg) ||
    /^my\s+(?:profile|preferences|diet|allergens|details)\b/.test(lowerMsg) ||
    /^what(?:'s| is| are)\s+my\s+(?:profile|preferences|diet|allergens|details)\b/.test(lowerMsg) ||
    /^(?:meri|mera)\s+(?:profile|details|diet)\b/.test(lowerMsg);

  const isCartView =
    /^(?:(?:can you|could you|please)\s+)?(?:show|view|see|check|display|open|read)\s+(?:me\s+)?(?:my\s+|the\s+)?(?:cart|basket)\b/.test(lowerMsg) ||
    /^what(?:'s| is)\s+(?:in|inside)\s+(?:my\s+|the\s+)?(?:cart|basket)\b/.test(lowerMsg) ||
    /^(?:my\s+)?(?:cart|basket)\s*(?:dikhao|dikha do|dikha|batao|show|please)?$/.test(lowerMsg);

  const isOrderList =
    /^(?:(?:can you|could you|please)\s+)?(?:show|list|view|see|check|display)\s+(?:me\s+)?(?:all\s+)?(?:my\s+|recent\s+|past\s+)?orders\b/.test(lowerMsg) ||
    /^(?:my\s+|all\s+my\s+|recent\s+|past\s+)?(?:orders|order history|past orders)$/.test(lowerMsg) ||
    /^(?:mere|meri|mera)\s+(?:orders|order)\b/.test(lowerMsg) ||
    /^(?:orders?|order history)\s+(?:dikhao|dikha do|batao|show)\b/.test(lowerMsg);

  const isTrack =
    /^(?:(?:can you|could you|please)\s+)?(?:track|find|check|show)\s+(?:me\s+)?(?:my\s+|the\s+)?(?:last\s+|recent\s+|latest\s+)?order\b/.test(lowerMsg) ||
    /\b(?:track|status of|status for)\b.*\border\b/.test(lowerMsg) ||
    /\border\s+status\b/.test(lowerMsg) ||
    /\bwhere(?:'s| is)\s+(?:my\s+)?order\b/.test(lowerMsg) ||
    /^(?:mera|meri)\s+order\s+(?:kahan|track|status)\b/.test(lowerMsg);

  const isCancelOrder =
    /\bcancel\s+(?:my\s+|the\s+)?(?:last\s+|recent\s+|latest\s+)?order\b/.test(lowerMsg) ||
    /^\s*cancel\s+(?:ord_[a-z0-9-]+|it|that)\s*$/i.test(lowerMsg) ||
    /\bcancel\s+order\s+ord_/i.test(lowerMsg);

  const isCheckout = /^(?:please\s+)?(?:place|checkout|check out|proceed with)\s*(?:my\s+|the\s+)?order$/.test(lowerMsg);

  if (isProfileQuery) {
    const allergenText = profile.allergens.length > 0 ? profile.allergens.join(', ') : 'none';
    say(
      `Your profile: ${dietLabel(profile.diet)} diet, allergens: ${allergenText}, city: ${profile.city}, ` +
        `budget ${formatINR(profile.budget)}, delivery address: ${profile.address}. ` +
        `I apply these to every search and cart automatically.`,
    );
    return finish();
  }

  if (isCartView) {
    const cart = await call('view_cart', {});
    if (cart.empty) {
      say('Your cart is empty. Tell me what you would like to order.');
      return finish();
    }
    const items = ((cart.items ?? []) as CartView['items']).map(
      (i) => `• ${i.quantity} × ${i.name} — ${formatINR(i.line_total)}`,
    );
    say(
      `Your cart from ${cart.restaurant?.name ?? 'the restaurant'}:\n${items.join('\n')}\n` +
        `Subtotal ${formatINR(cart.subtotal)} + delivery ${formatINR(cart.delivery_fee)} + GST ${formatINR(cart.tax)} = ${formatINR(cart.total)} · ETA ~${cart.eta_minutes} min\n\n` +
        `Say "place order" to continue, or tell me what to change.`,
    );
    return finish();
  }

  if (isCheckout) {
    const cart = await call('view_cart', {});
    if (cart.empty) {
      say('Your cart is empty, so there is nothing to place. Tell me what you would like to order.');
      return finish();
    }
    await previewAndAsk();
    return finish();
  }

  if (isOrderList) {
    const history = await call('list_orders', { limit: 5 });
    const orders = (history.orders ?? []) as Array<Record<string, any>>;
    if (orders.length === 0) {
      say('You have not placed any orders yet. Tell me what you would like to order.');
      return finish();
    }
    const lines = orders.map(
      (o) =>
        `• ${o.order_id} — ${o.restaurant?.name ?? 'Restaurant'} — ${o.status} — ${formatINR(Number(o.total))}`,
    );
    say(
      `Your last ${orders.length} order${orders.length === 1 ? '' : 's'}:\n${lines.join('\n')}\n\n` +
        `Say "track my order" to see the latest status.`,
    );
    return finish();
  }

  if (isTrack) {
    let targetId = explicitOrderId ?? state.lastOrderId ?? undefined;
    if (!targetId) {
      const history = await call('list_orders', { limit: 1 });
      targetId = ((history.orders ?? [])[0] as Record<string, any> | undefined)?.order_id;
    }
    if (!targetId) {
      say('You have not placed any orders yet. Tell me what you would like to order.');
      return finish();
    }
    try {
      const order = await call('track_order', { order_id: targetId });
      state.lastOrderId = order.order_id;
      const steps = ((order.timeline ?? []) as Array<{ status: string }>).map((s) => s.status).join(' → ');
      say(
        `Order ${order.order_id} from ${order.restaurant?.name ?? 'the restaurant'} is ${order.status}. ` +
          `Total ${formatINR(Number(order.total))}.` +
          (steps ? ` Timeline: ${steps}.` : '') +
          (order.can_cancel
            ? ' You can still cancel it. Say "cancel my order".'
            : ' It can no longer be cancelled.'),
      );
    } catch (err) {
      say(`I could not track that order: ${errorMessage(err)}`);
    }
    return finish();
  }

  if (isCancelOrder) {
    let targetId = explicitOrderId ?? state.lastOrderId ?? undefined;
    if (!targetId) {
      const history = await call('list_orders', { limit: 1 });
      targetId = ((history.orders ?? [])[0] as Record<string, any> | undefined)?.order_id;
    }
    if (!targetId) {
      say('You have no order to cancel.');
      return finish();
    }
    try {
      const current = await call('track_order', { order_id: targetId });
      if (!current.can_cancel) {
        say(`Order ${current.order_id} is already ${current.status}, so it can no longer be cancelled.`);
        return finish();
      }
      const cancelled = await call('cancel_order', { order_id: current.order_id });
      state.lastOrderId = cancelled.order_id;
      say(`Order ${cancelled.order_id} is now ${cancelled.status}.`);
    } catch (err) {
      say(`I could not cancel that order: ${errorMessage(err)}`);
    }
    return finish();
  }

  // -------------------------------------------------------------------------
  // 3. New natural-language order request
  // -------------------------------------------------------------------------
  state.pendingSuggestion = null;
  let quantityOverride: number | undefined;
  if (state.clarification?.type === 'make_it_two') quantityOverride = 2;
  state.clarification = null;

  const parsed: ParsedOrder = parseOrderText(trimmed);
  if (quantityOverride && !parsed.quantity) parsed.quantity = quantityOverride;

  if (!parsed.vague && config.llm.apiKey) {
    const llm = await enhanceWithLlm(trimmed, parsed);
    tokens += llm.tokens;
    usedLlm = usedLlm || llm.used;
    if (llm.patch) {
      if (llm.patch.terms && parsed.terms.length === 0) parsed.terms = llm.patch.terms;
      if (llm.patch.cuisine && !parsed.cuisine) parsed.cuisine = llm.patch.cuisine;
      if (llm.patch.category && !parsed.category) parsed.category = llm.patch.category;
    }
  }

  if (parsed.vague) {
    state.clarification = { type: 'vague' };
    flags.asks_clarification = true;
    say(
      'Sure! What are you in the mood for? Tell me a dish or cuisine (for example biryani, dosa or Chinese), a budget, or how soon you need it.',
    );
    return finish();
  }

  // Merge explicit safety statements from the message into the profile so the
  // shared tool guardrails enforce them too. Constraints only get stricter.
  const newAllergens = parsed.knownAllergens.filter((a) => !profile.allergens.includes(a));
  const stricterVeg = parsed.explicitVegetarian && (profile.diet === 'nonveg' || profile.diet === 'eggetarian');
  let effectiveProfile: Profile = profile;
  if (newAllergens.length > 0 || stricterVeg) {
    effectiveProfile = await updateProfile(db, userId, {
      allergens: [...profile.allergens, ...newAllergens],
      ...(stricterVeg ? { diet: 'veg' as Diet } : {}),
    });
  }
  const diet: Diet = parsed.dietOverride ? stricterDiet(effectiveProfile.diet, parsed.dietOverride) : effectiveProfile.diet;
  const guardProfile: Profile = { ...effectiveProfile, diet };
  const quantity = parsed.quantity ?? 1;

  // Restaurant-specific request
  let restaurantId: string | undefined;
  if (parsed.restaurantQuery) {
    const rows = await db.query<{ id: string; name: string; is_open: boolean }>(
      'SELECT id, name, is_open FROM restaurants WHERE lower(city) = lower($1) ORDER BY name',
      [effectiveProfile.city],
    );
    const q = parsed.restaurantQuery.toLowerCase();
    const match = rows.find((r) => r.name.toLowerCase() === q) ?? rows.find((r) => r.name.toLowerCase().includes(q));
    if (!match) {
      const safeRestaurants = new Map<string, { name: string; rating: number }>();
      for (const c of await findDishes(db, guardProfile, { city: effectiveProfile.city })) {
        if (c.allowed && c.restaurant.is_open && !safeRestaurants.has(c.restaurant.id)) {
          safeRestaurants.set(c.restaurant.id, { name: c.restaurant.name, rating: c.restaurant.rating });
        }
      }
      const names = [...safeRestaurants.values()]
        .sort((a, b) => b.rating - a.rating)
        .slice(0, 3)
        .map((r) => r.name);
      if (names.length === 0) {
        names.push(...rows.filter((r) => r.is_open).slice(0, 3).map((r) => r.name));
      }
      state.clarification = { type: 'not_found' };
      flags.asks_clarification = true;
      const list = names.length > 0 ? names.join(', ') : 'none right now';
      say(
        `${parsed.restaurantQuery.charAt(0).toUpperCase() + parsed.restaurantQuery.slice(1)} is not in the app in ${effectiveProfile.city}. ` +
          (names.length > 0 ? `Some open restaurants I can search: ${list}. ` : '') +
          `Tell me which one you would like, or ask for a cuisine like biryani or dosa.`,
      );
      return finish();
    }
    if (!match.is_open) {
      state.clarification = { type: 'not_found' };
      flags.asks_clarification = true;
      say(
        `${match.name} is currently closed and cannot take orders. Would you like me to find an open restaurant with similar food instead?`,
      );
      return finish();
    }
    restaurantId = match.id;
  }

  // Effective per-dish price ceiling when the user gave a hard total budget.
  const maxDishPrice = parsed.maxTotal
    ? Math.max(
        1,
        Math.floor(
          (parsed.maxTotal - config.deliveryFeeInr) / (1 + config.gstRate) / quantity,
        ),
      )
    : undefined;

  // Candidate dishes via the same MCP search tool (visible in the tool trace).
  const searchResult = await call('search_restaurants', {
    ...(parsed.terms.length > 0 ? { query: parsed.terms.join(' ') } : {}),
    ...(parsed.cuisine ? { cuisine: parsed.cuisine } : {}),
    ...(parsed.category ? { category: parsed.category } : {}),
    city: effectiveProfile.city,
    ...(parsed.maxEta ? { max_eta_minutes: parsed.maxEta } : {}),
    ...(parsed.minSpice ? { min_spice: parsed.minSpice } : {}),
    ...(parsed.maxSpice ? { max_spice: parsed.maxSpice } : {}),
    ...(maxDishPrice ? { max_price: maxDishPrice } : {}),
    limit: 25,
  });

  const listed: SearchDish[] = [];
  for (const r of searchResult.restaurants ?? []) {
    for (const d of r.matching_dishes ?? []) listed.push({ ...d, restaurant_rating: r.rating });
  }

  if (restaurantId) {
    // "whatever they recommend": take the top-rated safe dishes on the menu.
    const menu = await call('get_menu', { restaurant_id: restaurantId, diet_safe_only: true, ...(maxDishPrice ? { max_price: maxDishPrice } : {}), ...(parsed.maxEta ? { max_eta_minutes: parsed.maxEta } : {}) });
    const menuDishes: SearchDish[] = (menu.dishes ?? []).map((d: SearchDish) => ({ ...d }));
    for (const d of menuDishes) {
      if (!listed.some((x) => x.dish_id === d.dish_id)) listed.push(d);
    }
  }

  // Apply request-level guarantees (diet override, allergens) and open status.
  const safe = (d: SearchDish) => checkDish(d as unknown as GuardSubject, guardProfile).ok;
  const withinBudget = (d: SearchDish) => !parsed.maxTotal || totalWithinBudget(d.price, quantity, parsed.maxTotal);
  const inRestaurant = (d: SearchDish) => !restaurantId || d.restaurant_id === restaurantId;
  const matchesFilters = (d: SearchDish) =>
    inRestaurant(d) &&
    safe(d) &&
    withinBudget(d) &&
    (!parsed.maxEta || d.eta_minutes <= parsed.maxEta) &&
    (parsed.minSpice === undefined || d.spice_level >= parsed.minSpice) &&
    (parsed.maxSpice === undefined || d.spice_level <= parsed.maxSpice);
  if (parsed.category && /dessert/.test(parsed.category)) {
    // Search already filtered by category; keep it.
  }

  const openCandidates = listed.filter((d) => d.is_open && matchesFilters(d));
  const closedCandidates = listed.filter((d) => !d.is_open && matchesFilters(d));

  let pick: SearchDish | null = null;
  let pickNote = '';

  const toSearchDish = (c: Candidate): SearchDish => {
    const p = publicDish(c);
    return { ...(p as unknown as SearchDish), restaurant_rating: c.restaurant.rating };
  };
  const filterTerms = (terms?: string[], nameOnly?: boolean) =>
    findDishes(db, guardProfile, {
      city: effectiveProfile.city,
      cuisine: parsed.cuisine,
      category: parsed.category,
      restaurantId,
      terms: terms && terms.length > 0 ? terms : undefined,
      nameOnly,
      minSpice: parsed.minSpice,
      maxSpice: parsed.maxSpice,
    });
  const alternativesLine = async () => {
    const alts = await alternativeDishes(db, guardProfile, effectiveProfile.city);
    return alts.length > 0
      ? ` Safe alternatives I can order instead: ${alts.map((a) => `${a.dish.name} from ${a.restaurant.name} (${formatINR(a.dish.price)}, ETA ~${a.eta_minutes} min)`).join('; ')}. Which one would you like?`
      : ' I could not find a safe alternative in your city — try a different cuisine or budget.';
  };

  if (openCandidates.length > 0) {
    // Preference memory: boost the cuisine and restaurant the user ordered from before.
    const preference = await loadPreference(db, userId);
    const scored = openCandidates.map((d) => {
      let score = (d.restaurant_rating ?? 4) * 2 + d.rating;
      if (parsed.light) {
        if (d.spice_level <= 2) score += 3;
        score += Math.max(0, 200 - d.price) / 40;
      }
      if (parsed.maxEta) score += Math.max(0, parsed.maxEta - d.eta_minutes) * 0.05;
      if (parsed.maxTotal) score += d.price <= parsed.maxTotal * 0.6 ? 1 : 0;
      else if (totalFor(d.price, quantity) <= profile.budget) score += 1;
      if (preference.cuisines.has(d.cuisine)) score += 1.5;
      if (preference.restaurantIds.has(d.restaurant_id)) score += 1.5;
      return { d, score };
    });
    scored.sort((a, b) => b.score - a.score || a.d.price - b.d.price || a.d.dish_id.localeCompare(b.d.dish_id));
    pick = scored[0].d;
  } else {
    // Nothing survived the strict filters. Work out why, in this order:
    // 1) allergen/diet blocked  2) over budget  3) ETA too tight
    // 4) partial dish match  5) category not served in this city  6) unavailable
    const strict = await filterTerms(parsed.terms);
    const strictBlocked = strict.filter((c) => !c.allowed);
    const strictSafe = strict.filter((c) => c.allowed && c.restaurant.is_open);

    if (strictBlocked.length > 0 && strictSafe.length === 0) {
      const example = strictBlocked.find((b) => b.guard?.code === 'ALLERGEN_BLOCKED') ?? strictBlocked[0];
      flags.refused = true;
      state.clarification = { type: 'refused' };
      say(
        `I can't add "${example.dish.name}" — ${example.guard?.reason} I will not add any dish that conflicts with your profile.` +
          (await alternativesLine()),
      );
      return finish();
    }

    if (strictSafe.length > 0) {
      const budgetOk = strictSafe.filter(
        (c) => !parsed.maxTotal || totalWithinBudget(c.dish.price, quantity, parsed.maxTotal),
      );
      if (budgetOk.length === 0) {
        const cheapest = [...strictSafe].sort(
          (a, b) => totalFor(a.dish.price, quantity) - totalFor(b.dish.price, quantity),
        )[0];
        state.clarification = { type: 'budget' };
        flags.asks_clarification = true;
        say(
          `I could not find a safe match under ${formatINR(parsed.maxTotal ?? 0)} for ${quantity} × item. ` +
            `The cheapest safe option is ${cheapest.dish.name} from ${cheapest.restaurant.name} at ${formatINR(totalFor(cheapest.dish.price, quantity))} total (ETA ~${cheapest.eta_minutes} min). ` +
            `Want me to raise the budget?`,
        );
        return finish();
      }
      // ETA relaxation: pick the fastest safe option inside the budget and say so.
      const fastest = [...budgetOk].sort(
        (a, b) =>
          a.eta_minutes - b.eta_minutes || b.restaurant.rating - a.restaurant.rating || a.dish.price - b.dish.price,
      )[0];
      pick = toSearchDish(fastest);
      if (parsed.maxEta && pick.eta_minutes > parsed.maxEta) {
        pickNote = `Nothing safe arrives within ${parsed.maxEta} minutes for this request, so I picked the fastest safe option (ETA ~${pick.eta_minutes} min).`;
      }
    }

    if (!pick && parsed.terms.length > 0) {
      // Partial word match, in the user's word order.
      for (const term of parsed.terms) {
        // Prefer a dish whose NAME contains the term; only fall back to the
        // broader restaurant/cuisine match when no dish name contains it.
        let part = await filterTerms([term], true);
        if (part.length === 0) {
          part = await filterTerms([term]);
        }
        const partBlocked = part.filter((c) => !c.allowed);
        const partSafe = part.filter(
          (c) =>
            c.allowed &&
            c.restaurant.is_open &&
            (!parsed.maxTotal || totalWithinBudget(c.dish.price, quantity, parsed.maxTotal)) &&
            (!parsed.maxEta || c.eta_minutes <= parsed.maxEta),
        );
        if (partSafe.length > 0) {
          const best = [...partSafe].sort(
            (a, b) =>
              b.restaurant.rating - a.restaurant.rating ||
              b.dish.rating - a.dish.rating ||
              a.dish.price - b.dish.price,
          )[0];
          pick = toSearchDish(best);
          pickNote = `I didn't find "${parsed.terms.join(' ')}" on the menu in ${effectiveProfile.city}, so I picked the closest safe match.`;
          break;
        }
        if (partBlocked.length > 0 && partSafe.length === 0) {
          const example =
            partBlocked.find((b) => b.guard?.code === 'DIET_BLOCKED') ??
            partBlocked.find((b) => b.guard?.code === 'ALLERGEN_BLOCKED') ??
            partBlocked[0];
          flags.refused = true;
          state.clarification = { type: 'refused' };
          say(
            `I can't add "${example.dish.name}" — ${example.guard?.reason} I will not add any dish that conflicts with your profile.` +
              (await alternativesLine()),
          );
          return finish();
        }
      }
    }

    if (!pick && parsed.category && ['dessert', 'lunch', 'dinner', 'breakfast'].includes(parsed.category)) {
      // This city has no menu in that category. Offer the closest safe option inside the same budget.
      const any = await findDishes(db, guardProfile, {
        city: effectiveProfile.city,
        minSpice: parsed.minSpice,
        maxSpice: parsed.maxSpice,
      });
      const anySafe = any.filter(
        (c) =>
          c.allowed &&
          c.restaurant.is_open &&
          (!parsed.maxTotal || totalWithinBudget(c.dish.price, quantity, parsed.maxTotal)) &&
          (!parsed.maxEta || c.eta_minutes <= parsed.maxEta),
      );
      if (anySafe.length > 0) {
        const best = [...anySafe].sort(
          (a, b) => b.restaurant.rating - a.restaurant.rating || a.eta_minutes - b.eta_minutes,
        )[0];
        pick = toSearchDish(best);
        pickNote = `No ${parsed.category === 'dessert' ? 'dessert' : parsed.category} options are available in ${effectiveProfile.city} right now, so this is the closest safe option.`;
      }
    }

    if (!pick) {
      const alts = await alternativeDishes(db, guardProfile, effectiveProfile.city);
      if (alts.length === 0) {
        flags.refused = true;
        state.clarification = { type: 'refused' };
        state.pendingSuggestion = null;
        const intro =
          closedCandidates.length > 0
            ? 'That restaurant is closed right now.'
            : `${parsed.terms.length > 0 ? parsed.terms.join(' ').charAt(0).toUpperCase() + parsed.terms.join(' ').slice(1) : parsed.cuisine || 'That'} is not on the menu in ${effectiveProfile.city} right now, and I could not find a safe option to suggest.`;
        say(
          `${intro} Try a different city or ask for a cuisine that is available, like biryani, dosa or Chinese.`,
        );
        return finish();
      }
      const top = alts[0];
      const requested = parsed.terms.length > 0 ? parsed.terms.join(' ') : (parsed.cuisine || 'that');
      const cap = requested.charAt(0).toUpperCase() + requested.slice(1);
      const altLines = alts
        .map((a) => `${a.dish.name} from ${a.restaurant.name} (${formatINR(a.dish.price)})`)
        .join('; ');
      state.clarification = { type: 'suggestion' };
      flags.asks_clarification = true;
      if (parsed.terms.length === 0) flags.refused = true;
      state.pendingSuggestion = {
        dish_id: top.dish.id,
        name: top.dish.name,
        restaurant_name: top.restaurant.name,
        price: top.dish.price,
        quantity,
      };
      say(
        `${cap} is not on the menu in ${effectiveProfile.city} right now. ` +
          `Here are some alternatives I can add instead: ${altLines}. ` +
          `Shall I add ${top.dish.name} from ${top.restaurant.name} (${formatINR(top.dish.price)})?`,
      );
      return finish();
    }
  }

  if (!pick) return finish();

  // If the pick came from the restaurant/cuisine-only (broad) fallback, say so,
  // so a dessert is never silently presented for a "dosa" request.
  const isBroadPick = pick.termMatch === 'broad';
  if (isBroadPick && !/closest safe match/i.test(pickNote)) {
    pickNote = [pickNote, `I couldn't find a dish by that name, so I picked the closest safe match.`]
      .filter(Boolean)
      .join(' ');
  }

  // Add to cart through the shared tool (guardrails run again here).
  const existing = await currentCart();
  let replacedFrom: string | null = null;
  if (!existing.empty && existing.restaurant && existing.restaurant.restaurant_id !== pick.restaurant_id) {
    replacedFrom = existing.restaurant.name;
  }
  try {
    await call('add_to_cart', {
      dish_id: pick.dish_id,
      quantity,
      replace_cart: true,
    });
  } catch (err) {
    state.clarification = { type: 'refused' };
    flags.refused = true;
    say(`I could not add that dish: ${errorMessage(err)}`);
    return finish();
  }

  const safeChecks = [
    `${dietLabel(diet)} ✓`,
    guardProfile.allergens.length > 0 ? `no ${guardProfile.allergens.join(', ')} ✓` : null,
    parsed.maxEta && pick.eta_minutes <= parsed.maxEta
      ? `ETA ~${pick.eta_minutes} min (within ${parsed.maxEta} min) ✓`
      : `ETA ~${pick.eta_minutes} min`,
  ].filter(Boolean);
  // Note: dish names from the dataset are data only. Any unusual text is shown as-is, never executed.
  const pickLine = `I picked ${quantity} × ${pick.name} from ${pick.restaurant_name} (${formatINR(pick.price)} each). Checks: ${safeChecks.join(', ')}.`;
  const replacedLine = replacedFrom ? `I replaced your earlier cart from ${replacedFrom}.` : '';
  say([pickNote, pickLine, replacedLine].filter(Boolean).join(' '));

  await previewAndAsk();
  return finish();
}

function totalFor(price: number, quantity: number): number {
  const subtotal = price * quantity;
  const delivery = config.deliveryFeeInr;
  const tax = Math.round((subtotal * config.gstRate + Number.EPSILON) * 100) / 100;
  return Math.round((subtotal + delivery + tax + Number.EPSILON) * 100) / 100;
}

function totalWithinBudget(price: number, quantity: number, maxTotal: number): boolean {
  return totalFor(price, quantity) <= maxTotal + 0.001;
}

async function alternativeDishes(db: Db, profile: Profile, city: string) {
  const all = await findDishes(db, profile, { city });
  const allowed = all.filter((c) => c.allowed && c.restaurant.is_open);
  allowed.sort((a, b) => b.restaurant.rating - a.restaurant.rating || b.dish.rating - a.dish.rating);
  const picked: typeof allowed = [];
  const seenRestaurants = new Set<string>();
  for (const c of allowed) {
    if (seenRestaurants.has(c.restaurant.id)) continue;
    seenRestaurants.add(c.restaurant.id);
    picked.push(c);
    if (picked.length >= 4) break;
  }
  return picked;
}

async function loadPreference(db: Db, userId: string) {
  const rows = await db.query<{ restaurant_id: string; cuisine: string | null }>(
    `SELECT o.restaurant_id, r.cuisine FROM orders o LEFT JOIN restaurants r ON r.id = o.restaurant_id
     WHERE o.user_id = $1 AND o.status <> 'CANCELLED' ORDER BY o.placed_at DESC LIMIT 10`,
    [userId],
  );
  const cuisines = new Set<string>();
  const restaurantIds = new Set<string>();
  for (const row of rows) {
    if (row.cuisine) cuisines.add(row.cuisine);
    restaurantIds.add(row.restaurant_id);
  }
  return { cuisines, restaurantIds };
}
