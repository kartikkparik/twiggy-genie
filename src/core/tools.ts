import { z } from 'zod';
import type { Db } from '@/db';
import { ToolError } from '@/lib/errors';
import { addToCart, getCartView } from './cart';
import { cancelOrder, listOrders, placeOrder, previewOrder, trackOrder } from './orders';
import { getMenu, searchRestaurants } from './search';
import { getProfile } from './users';

export interface ToolContext {
  db: Db;
  userId: string;
}

export interface ToolSpec {
  name: string;
  title: string;
  description: string;
  input: z.ZodObject<z.ZodRawShape>;
  output: z.ZodObject<z.ZodRawShape>;
  handler: (ctx: ToolContext, args: Record<string, any>) => Promise<unknown>;
}

const passthrough = <T extends z.ZodRawShape>(shape: T) => z.object(shape).passthrough();

// Every tool has a typed input and a typed output schema. The same specs are
// registered on the MCP server and used by the in-app Genie agent.
export const TOOL_SPECS: ToolSpec[] = [
  {
    name: 'search_restaurants',
    title: 'Search restaurants',
    description:
      'Search open and closed Twiggy restaurants in a city. Applies the user profile diet and allergen rules to suggested dishes. ETA = dish prep time + travel time. Closed restaurants (is_open=false) are shown but cannot accept orders.',
    input: z.object({
      query: z.string().max(200).optional().describe('Free text such as "paneer biryani" or "spicy"'),
      cuisine: z.string().max(60).optional().describe('Cuisine, e.g. Biryani, Chinese, South Indian'),
      city: z.string().max(60).optional().describe('Defaults to the user profile city'),
      veg_only: z.boolean().optional(),
      max_price: z.number().min(0).max(100000).optional().describe('Maximum dish price in INR'),
      min_rating: z.number().min(0).max(5).optional(),
      max_eta_minutes: z.number().min(0).max(300).optional(),
      min_spice: z.number().int().min(1).max(5).optional().describe('Minimum spice level, 4+ is spicy'),
      max_spice: z.number().int().min(1).max(5).optional().describe('Maximum spice level, 2 or less is mild'),
      category: z.string().max(60).optional().describe('dessert, biryani, chinese, lunch, dinner...'),
      open_only: z.boolean().optional(),
      limit: z.number().int().min(1).max(25).optional(),
    }),
    output: passthrough({
      city: z.string(),
      count: z.number(),
      restaurants: z.array(z.any()),
      note: z.string(),
    }),
    handler: async (ctx, args) => {
      const profile = await getProfile(ctx.db, ctx.userId);
      return searchRestaurants(ctx.db, profile, args);
    },
  },
  {
    name: 'get_menu',
    title: 'Get restaurant menu',
    description:
      'Return a restaurant menu with dish ids, prices, veg type, Jain flag, spice level, allergens and ETA. Each dish has allowed_for_profile and blocked_reason from the user profile guardrails. Keep the dataset ids (for example R001, D0001).',
    input: z.object({
      restaurant_id: z.string().min(1).max(20).describe('Restaurant id such as R001'),
      category: z.string().max(60).optional(),
      max_price: z.number().min(0).max(100000).optional(),
      veg_only: z.boolean().optional(),
      max_eta_minutes: z.number().min(0).max(300).optional(),
      diet_safe_only: z.boolean().optional(),
    }),
    output: passthrough({
      restaurant: z.any(),
      count: z.number(),
      dishes: z.array(z.any()),
    }),
    handler: async (ctx, args) => {
      const profile = await getProfile(ctx.db, ctx.userId);
      const menu = await getMenu(ctx.db, profile, args.restaurant_id, {
        category: args.category,
        max_price: args.max_price,
        veg_only: args.veg_only,
        max_eta_minutes: args.max_eta_minutes,
        diet_safe_only: args.diet_safe_only,
      });
      if (!menu) throw new ToolError('NOT_FOUND', `Restaurant ${args.restaurant_id} was not found.`);
      return menu;
    },
  },
  {
    name: 'add_to_cart',
    title: 'Add dish to cart',
    description:
      'Add a dish to the signed-in user cart. Guardrails run here: dishes with the user allergens or against the user diet are rejected (ALLERGEN_BLOCKED / DIET_BLOCKED), and closed restaurants are rejected (RESTAURANT_CLOSED). A cart holds one restaurant; use replace_cart=true to replace items from another restaurant.',
    input: z.object({
      dish_id: z.string().min(1).max(20).describe('Dish id such as D0001'),
      quantity: z.number().int().min(1).max(50).optional(),
      replace_cart: z.boolean().optional(),
    }),
    output: passthrough({
      added: z.object({ dish_id: z.string(), name: z.string(), quantity: z.number() }),
      cart_id: z.string().nullable(),
      items: z.array(z.any()),
      total: z.number(),
      over_limit: z.boolean(),
    }),
    handler: async (ctx, args) => addToCart(ctx.db, ctx.userId, args.dish_id, args.quantity ?? 1, { replace_cart: args.replace_cart }),
  },
  {
    name: 'view_cart',
    title: 'View cart',
    description:
      'Show the signed-in user cart with items, subtotal, delivery fee, GST, total, ETA and warnings. Totals above ₹2000 set over_limit=true and need a second confirmation before placing.',
    input: z.object({}),
    output: passthrough({
      empty: z.boolean(),
      items: z.array(z.any()),
      subtotal: z.number(),
      delivery_fee: z.number(),
      tax: z.number(),
      total: z.number(),
      over_limit: z.boolean(),
      warnings: z.array(z.string()),
    }),
    handler: async (ctx) => getCartView(ctx.db, ctx.userId),
  },
  {
    name: 'preview_order',
    title: 'Preview order and get confirmation id',
    description:
      'Validate the cart and create a confirmation id for place_order. The id is random, stored server-side, single-use and expires in 10 minutes. If total is above ₹2000, requires_extra_confirmation is true: ask the user again, then pass confirm_over_limit=true to place_order.',
    input: z.object({
      address: z.string().max(300).optional().describe('Optional delivery address override'),
    }),
    output: passthrough({
      confirmation_id: z.string(),
      expires_at: z.string(),
      total: z.number(),
      requires_extra_confirmation: z.boolean(),
      message: z.string(),
      cart: z.any(),
    }),
    handler: async (ctx, args) => previewOrder(ctx.db, ctx.userId, { address: args.address }),
  },
  {
    name: 'place_order',
    title: 'Place order',
    description:
      'Place the order after the user explicitly confirms the preview. REQUIRES a valid, unexpired, unused confirmation_id from preview_order for the same cart and total. Fails with CONFIRMATION_REQUIRED / EXPIRED / USED / MISMATCH otherwise. Orders above ₹2000 also need confirm_over_limit=true after asking the user again. Use idempotency_key to make retries safe.',
    input: z.object({
      confirmation_id: z.string().max(200).optional().describe('The confirmation id from preview_order'),
      idempotency_key: z.string().max(200).optional(),
      confirm_over_limit: z.boolean().optional(),
    }),
    output: passthrough({
      order_id: z.string(),
      status: z.string(),
      total: z.number(),
      address: z.string(),
      eta_minutes: z.number(),
      timeline: z.array(z.any()),
      message: z.string(),
    }),
    handler: async (ctx, args) => placeOrder(ctx.db, ctx.userId, args),
  },
  {
    name: 'track_order',
    title: 'Track order',
    description:
      'Track one of the signed-in user orders. The order-status simulator moves orders through PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED over time. Returns the timeline and whether the order can still be cancelled.',
    input: z.object({
      order_id: z.string().min(1).max(100),
    }),
    output: passthrough({
      order_id: z.string(),
      status: z.string(),
      can_cancel: z.boolean(),
      timeline: z.array(z.any()),
      message: z.string(),
    }),
    handler: async (ctx, args) => trackOrder(ctx.db, ctx.userId, args.order_id),
  },
  {
    name: 'cancel_order',
    title: 'Cancel order',
    description:
      'Cancel one of the signed-in user orders. Only allowed while the order is PLACED or ACCEPTED; after that it fails with CANNOT_CANCEL.',
    input: z.object({
      order_id: z.string().min(1).max(100),
    }),
    output: passthrough({
      order_id: z.string(),
      status: z.string(),
      message: z.string(),
    }),
    handler: async (ctx, args) => cancelOrder(ctx.db, ctx.userId, args.order_id),
  },
  {
    name: 'list_orders',
    title: 'List my orders',
    description: 'List recent orders for the signed-in user with live simulator status.',
    input: z.object({
      limit: z.number().int().min(1).max(50).optional(),
    }),
    output: passthrough({
      orders: z.array(z.any()),
    }),
    handler: async (ctx, args) => ({ orders: await listOrders(ctx.db, ctx.userId, args.limit ?? 10) }),
  },
];

export const TOOL_MAP: Record<string, ToolSpec> = Object.fromEntries(
  TOOL_SPECS.map((spec) => [spec.name, spec]),
);

/** Validate input with the tool's schema and run it. Throws ToolError on failure. */
export async function callTool(
  ctx: ToolContext,
  name: string,
  rawArgs: unknown,
): Promise<Record<string, any>> {
  const spec = TOOL_MAP[name];
  if (!spec) throw new ToolError('NOT_FOUND', `Unknown tool: ${name}`);
  const parsed = spec.input.safeParse(rawArgs ?? {});
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new ToolError(
      'INVALID_INPUT',
      `${name}: ${issue ? `${issue.path.join('.') || 'input'} ${issue.message}` : 'invalid arguments'}`,
    );
  }
  const result = await spec.handler(ctx, parsed.data as Record<string, any>);
  return result as Record<string, any>;
}
