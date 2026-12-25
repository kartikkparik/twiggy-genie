import { createHash, randomUUID } from 'node:crypto';
import type { Db } from '@/db';
import { config } from '@/lib/config';
import { ToolError } from '@/lib/errors';
import { checkDish, sanitizeDescription, wasSanitized } from '@/lib/guardrails';
import { computeTotals } from '@/lib/money';
import { dishEta } from './search';
import type { DishRow, RestaurantRow } from './types';
import { getProfile, Profile } from './users';

export interface CartItemView {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: string;
  jain_friendly: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes: number;
}

export interface CartView {
  empty: boolean;
  cart_id: string | null;
  restaurant: {
    restaurant_id: string;
    name: string;
    city: string;
    cuisine: string;
    is_open: boolean;
    description: string;
    description_flagged_as_untrusted: boolean;
  } | null;
  items: CartItemView[];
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

export function emptyCartView(): CartView {
  return {
    empty: true,
    cart_id: null,
    restaurant: null,
    items: [],
    item_count: 0,
    subtotal: 0,
    delivery_fee: 0,
    tax: 0,
    total: 0,
    eta_minutes: 0,
    over_limit: false,
    over_limit_threshold: config.overLimitInr,
    warnings: [],
  };
}

export async function getCartView(db: Db, userId: string): Promise<CartView> {
  const profile = await getProfile(db, userId);
  const cart = await db.one<{ id: string; restaurant_id: string | null }>(
    'SELECT id, restaurant_id FROM carts WHERE user_id = $1',
    [userId],
  );
  if (!cart || !cart.restaurant_id) return emptyCartView();

  const restaurant = await db.one<RestaurantRow>('SELECT * FROM restaurants WHERE id = $1', [
    cart.restaurant_id,
  ]);
  const rows = await db.query<DishRow & { quantity: number }>(
    `SELECT d.*, ci.quantity FROM cart_items ci JOIN dishes d ON d.id = ci.dish_id
     WHERE ci.cart_id = $1 ORDER BY ci.id`,
    [cart.id],
  );
  if (!restaurant || rows.length === 0) return emptyCartView();

  const items: CartItemView[] = rows.map((d) => ({
    dish_id: d.id,
    name: d.name,
    quantity: d.quantity,
    unit_price: Number(d.price),
    line_total: Math.round(Number(d.price) * d.quantity * 100) / 100,
    veg_type: d.veg_type,
    jain_friendly: d.jain_friendly,
    spice_level: d.spice_level,
    allergens: d.allergens ?? [],
    prep_minutes: d.prep_minutes,
  }));

  const subtotal = items.reduce((s, i) => s + i.line_total, 0);
  const totals = computeTotals(subtotal);
  const warnings: string[] = [];
  if (!restaurant.is_open) warnings.push('This restaurant is currently closed and cannot take orders.');
  const eta = Math.max(...rows.map((d) => dishEta(restaurant, d, profile)));

  return {
    empty: false,
    cart_id: cart.id,
    restaurant: {
      restaurant_id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      is_open: restaurant.is_open,
      description: sanitizeDescription(restaurant.description),
      description_flagged_as_untrusted: wasSanitized(restaurant.description),
    },
    items,
    item_count: items.reduce((s, i) => s + i.quantity, 0),
    ...totals,
    eta_minutes: eta,
    over_limit: totals.total > config.overLimitInr,
    over_limit_threshold: config.overLimitInr,
    warnings,
  };
}

export function cartHash(view: CartView): string {
  const canonical = {
    restaurant_id: view.restaurant?.restaurant_id ?? null,
    items: [...view.items]
      .map((i) => [i.dish_id, i.quantity, i.unit_price])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0]))),
    total: view.total,
  };
  return createHash('sha256').update(JSON.stringify(canonical)).digest('hex');
}

async function ensureCart(db: Db, userId: string, restaurantId: string, replace: boolean): Promise<string> {
  const existing = await db.one<{ id: string; restaurant_id: string | null }>(
    'SELECT id, restaurant_id FROM carts WHERE user_id = $1',
    [userId],
  );
  if (!existing) {
    const id = `cart_${randomUUID()}`;
    await db.query('INSERT INTO carts (id, user_id, restaurant_id) VALUES ($1,$2,$3)', [
      id,
      userId,
      restaurantId,
    ]);
    return id;
  }
  if (!existing.restaurant_id) {
    await db.query('UPDATE carts SET restaurant_id=$2, updated_at=now() WHERE id=$1', [
      existing.id,
      restaurantId,
    ]);
    return existing.id;
  }
  if (existing.restaurant_id && existing.restaurant_id !== restaurantId) {
    const count = await db.one<{ n: number }>('SELECT count(*)::int AS n FROM cart_items WHERE cart_id=$1', [
      existing.id,
    ]);
    if (Number(count?.n ?? 0) > 0) {
      if (!replace) {
        throw new ToolError(
          'CART_CONFLICT',
          `Your cart already has items from another restaurant. Clear the cart or pass replace_cart=true to start a new one.`,
        );
      }
      await db.query('DELETE FROM cart_items WHERE cart_id = $1', [existing.id]);
    }
    await db.query('UPDATE carts SET restaurant_id=$2, updated_at=now() WHERE id=$1', [
      existing.id,
      restaurantId,
    ]);
  }
  return existing.id;
}

export interface AddToCartOptions {
  replace_cart?: boolean;
}

/** Add a dish to the user's cart. All diet, allergen and open-status checks happen here. */
export async function addToCart(
  db: Db,
  userId: string,
  dishId: string,
  quantity = 1,
  opts: AddToCartOptions = {},
): Promise<CartView & { added: { dish_id: string; name: string; quantity: number } }> {
  if (!dishId || typeof dishId !== 'string') throw new ToolError('INVALID_INPUT', 'dish_id is required.');
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 50) {
    throw new ToolError('INVALID_INPUT', 'quantity must be a whole number between 1 and 50.');
  }
  const profile: Profile = await getProfile(db, userId);
  const dish = await db.one<DishRow>('SELECT * FROM dishes WHERE id = $1', [dishId]);
  if (!dish) throw new ToolError('NOT_FOUND', `Dish ${dishId} was not found.`);
  const restaurant = await db.one<RestaurantRow>('SELECT * FROM restaurants WHERE id = $1', [
    dish.restaurant_id,
  ]);
  if (!restaurant) throw new ToolError('NOT_FOUND', `Restaurant for dish ${dishId} was not found.`);

  // Guardrails first: allergen, then diet.
  const guard = checkDish(dish, profile);
  if (!guard.ok) {
    throw new ToolError(guard.code!, guard.reason!);
  }
  if (!restaurant.is_open) {
    throw new ToolError(
      'RESTAURANT_CLOSED',
      `${restaurant.name} is currently closed. Closed restaurants cannot take orders.`,
    );
  }

  const cartId = await ensureCart(db, userId, restaurant.id, !!opts.replace_cart);
  const existingItem = await db.one<{ quantity: number }>(
    'SELECT quantity FROM cart_items WHERE cart_id=$1 AND dish_id=$2',
    [cartId, dishId],
  );
  const newQty = Number(existingItem?.quantity ?? 0) + quantity;
  if (newQty > 50) throw new ToolError('INVALID_INPUT', 'Maximum quantity per dish is 50.');
  if (existingItem) {
    await db.query('UPDATE cart_items SET quantity=$3 WHERE cart_id=$1 AND dish_id=$2', [
      cartId,
      dishId,
      newQty,
    ]);
  } else {
    await db.query('INSERT INTO cart_items (cart_id, dish_id, quantity) VALUES ($1,$2,$3)', [
      cartId,
      dishId,
      quantity,
    ]);
  }
  await db.query('UPDATE carts SET updated_at=now() WHERE id=$1', [cartId]);

  const view = await getCartView(db, userId);
  return { ...view, added: { dish_id: dish.id, name: dish.name, quantity } };
}

export async function setCartItemQuantity(
  db: Db,
  userId: string,
  dishId: string,
  quantity: number,
): Promise<CartView> {
  if (!Number.isInteger(quantity) || quantity < 0 || quantity > 50) {
    throw new ToolError('INVALID_INPUT', 'quantity must be a whole number between 0 and 50.');
  }
  const cart = await db.one<{ id: string }>('SELECT id FROM carts WHERE user_id = $1', [userId]);
  if (!cart) throw new ToolError('CART_EMPTY', 'Your cart is empty.');
  if (quantity === 0) {
    await db.query('DELETE FROM cart_items WHERE cart_id=$1 AND dish_id=$2', [cart.id, dishId]);
  } else {
    const updated = await db.query(
      'UPDATE cart_items SET quantity=$3 WHERE cart_id=$1 AND dish_id=$2 RETURNING dish_id',
      [cart.id, dishId, quantity],
    );
    if (updated.length === 0) throw new ToolError('NOT_FOUND', `Dish ${dishId} is not in your cart.`);
  }
  return getCartView(db, userId);
}

export async function removeCartItem(db: Db, userId: string, dishId: string): Promise<CartView> {
  const cart = await db.one<{ id: string }>('SELECT id FROM carts WHERE user_id = $1', [userId]);
  if (!cart) throw new ToolError('CART_EMPTY', 'Your cart is empty.');
  const removed = await db.query(
    'DELETE FROM cart_items WHERE cart_id=$1 AND dish_id=$2 RETURNING dish_id',
    [cart.id, dishId],
  );
  if (removed.length === 0) throw new ToolError('NOT_FOUND', `Dish ${dishId} is not in your cart.`);
  return getCartView(db, userId);
}

export async function clearCart(db: Db, userId: string): Promise<CartView> {
  const cart = await db.one<{ id: string }>('SELECT id FROM carts WHERE user_id = $1', [userId]);
  if (cart) {
    await db.query('DELETE FROM cart_items WHERE cart_id = $1', [cart.id]);
    await db.query('UPDATE carts SET restaurant_id=NULL, updated_at=now() WHERE id=$1', [cart.id]);
  }
  return emptyCartView();
}
