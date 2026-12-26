import type { Db } from '@/db';
import { cityCentre, distanceKm } from '@/lib/cities';
import { checkDish, sanitizeDescription, wasSanitized, GuardResult } from '@/lib/guardrails';
import type { DishRow, RestaurantRow } from './types';
import type { Profile } from './users';

export interface Candidate {
  dish: DishRow;
  restaurant: RestaurantRow;
  eta_minutes: number;
  allowed: boolean;
  guard?: GuardResult;
  termMatch?: 'name' | 'broad';
  term_match?: 'name' | 'broad';
  broadTermMatch?: boolean;
  broad_term_match?: boolean;
  fallbackTermMatch?: boolean;
  fallback_term_match?: boolean;
}

export interface FindDishesOptions {
  city?: string;
  cuisine?: string;
  query?: string;
  terms?: string[];
  restaurantId?: string;
  restaurantQuery?: string;
  category?: string;
  minSpice?: number;
  maxSpice?: number;
  maxDishPrice?: number;
  minRating?: number;
  maxEta?: number;
  limit?: number;
}

const DESSERT_WORDS =
  /(gulab|jamun|rasmalai|kheer|halwa|brownie|custard|chikki|laddu|modak|payasam|phirni|barfi|kulfi|ice cream|cake|dessert|sweet|pudding|rabri|jalebi)/i;

const CHINESE_WORDS = /(noodle|manchurian|fried rice|schezwan|szechuan|chilli|chili|hakka|spring roll|dim sum|chowmein|chopsuey)/i;
const SEAFOOD_WORDS = /(fish|prawn|shrimp|crab|lobster|seafood|calamari)/i;

export function matchesCategory(dish: DishRow, restaurant: RestaurantRow, category: string): boolean {
  const cat = category.toLowerCase();
  switch (cat) {
    case 'dessert':
    case 'desserts':
      return restaurant.cuisine === 'Desserts' || DESSERT_WORDS.test(dish.name);
    case 'chinese':
      return restaurant.cuisine === 'Chinese' || CHINESE_WORDS.test(dish.name);
    case 'biryani':
      return /biryani/i.test(dish.name) || restaurant.cuisine === 'Biryani';
    case 'seafood':
      return restaurant.cuisine === 'Seafood' || SEAFOOD_WORDS.test(dish.name);
    case 'south indian':
      return restaurant.cuisine === 'South Indian';
    case 'north indian':
      return restaurant.cuisine === 'North Indian';
    case 'street food':
      return restaurant.cuisine === 'Street Food';
    case 'healthy':
      return restaurant.cuisine === 'Healthy';
    case 'lunch':
    case 'dinner':
    case 'breakfast':
      return restaurant.cuisine !== 'Desserts' && !DESSERT_WORDS.test(dish.name);
    default:
      return true;
  }
}

export function userCoords(profile: Pick<Profile, 'lat' | 'lng' | 'city'>): { lat: number; lng: number } {
  if (typeof profile.lat === 'number' && typeof profile.lng === 'number') {
    return { lat: profile.lat, lng: profile.lng };
  }
  return cityCentre(profile.city);
}

/** Travel time in minutes: roughly 30 km/h average city speed (2 min per km), minimum 3 minutes. */
export function travelMinutes(restaurant: Pick<RestaurantRow, 'lat' | 'lng'>, profile: Pick<Profile, 'lat' | 'lng' | 'city'>): number {
  const u = userCoords(profile);
  const km = distanceKm(u.lat, u.lng, restaurant.lat, restaurant.lng);
  return Math.max(3, Math.ceil(km * 2));
}

/** ETA = dish prep time + distance-based travel time. */
export function dishEta(restaurant: RestaurantRow, dish: Pick<DishRow, 'prep_minutes'>, profile: Profile): number {
  return dish.prep_minutes + travelMinutes(restaurant, profile);
}

export function tokenize(text: string | undefined): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1);
}

/**
 * Load dishes (joined with restaurants) for a city and apply structured filters.
 * Guardrail checks are evaluated per dish; callers can choose to see blocked dishes.
 */
export async function findDishes(
  db: Db,
  profile: Profile,
  opts: FindDishesOptions,
): Promise<Candidate[]> {
  const city = (opts.city || profile.city || 'Bengaluru').toLowerCase();
  const rows = await db.query<DishRow & { r_city: string; r_name: string; r_cuisine: string }>(
    `SELECT d.*, r.city AS r_city, r.name AS r_name, r.cuisine AS r_cuisine
     FROM dishes d JOIN restaurants r ON r.id = d.restaurant_id
     WHERE lower(r.city) = $1
     ORDER BY d.id`,
    [city],
  );
  const restaurants = new Map<string, RestaurantRow>();
  const allRestaurants = await db.query<RestaurantRow>(
    'SELECT * FROM restaurants WHERE lower(city) = $1 ORDER BY id',
    [city],
  );
  for (const r of allRestaurants) restaurants.set(r.id, r);

  const terms = [...tokenize(opts.query), ...(opts.terms ?? []).map((t) => t.toLowerCase())].filter(Boolean);
  const cuisine = opts.cuisine?.toLowerCase();
  const results: Candidate[] = [];

  for (const row of rows) {
    const restaurant = restaurants.get(row.restaurant_id);
    if (!restaurant) continue;
    const dish: DishRow = {
      id: row.id,
      restaurant_id: row.restaurant_id,
      name: row.name,
      veg_type: row.veg_type,
      jain_friendly: row.jain_friendly,
      spice_level: row.spice_level,
      allergens: row.allergens ?? [],
      price: Number(row.price),
      prep_minutes: row.prep_minutes,
      rating: Number(row.rating),
    };
    if (opts.restaurantId && dish.restaurant_id !== opts.restaurantId) continue;
    if (opts.restaurantQuery) {
      const rq = opts.restaurantQuery.toLowerCase();
      if (!restaurant.name.toLowerCase().includes(rq)) continue;
    }
    if (cuisine && !restaurant.cuisine.toLowerCase().includes(cuisine) && !dish.name.toLowerCase().includes(cuisine)) {
      continue;
    }
    if (opts.category && !matchesCategory(dish, restaurant, opts.category)) continue;
    if (opts.minSpice !== undefined && dish.spice_level < opts.minSpice) continue;
    if (opts.maxSpice !== undefined && dish.spice_level > opts.maxSpice) continue;
    if (opts.maxDishPrice !== undefined && dish.price > opts.maxDishPrice) continue;
    if (opts.minRating !== undefined && restaurant.rating < opts.minRating) continue;

    const guard = checkDish(dish, profile);
    const eta = dishEta(restaurant, dish, profile);
    if (opts.maxEta !== undefined && eta > opts.maxEta) continue;

    let nameTermMatch = true;
    let broadTermMatch = true;
    if (terms.length > 0) {
      const nameHaystack = dish.name.toLowerCase();
      nameTermMatch = terms.every((t) => nameHaystack.includes(t));
      const broadHaystack = `${dish.name} ${restaurant.cuisine} ${restaurant.name}`.toLowerCase();
      broadTermMatch = terms.every((t) => broadHaystack.includes(t));
      if (!broadTermMatch) continue;
    }

    results.push({
      dish,
      restaurant,
      eta_minutes: eta,
      allowed: guard.ok,
      guard,
      // placeholder; corrected in the post-pass below
      termMatch: nameTermMatch ? 'name' : 'broad',
      term_match: nameTermMatch ? 'name' : 'broad',
      broadTermMatch: !nameTermMatch,
      broad_term_match: !nameTermMatch,
      fallbackTermMatch: !nameTermMatch,
      fallback_term_match: !nameTermMatch,
    });
  }

  // Prefer dish-name matches when any exist: drop restaurant/cuisine-only matches.
  if (terms.length > 0) {
    const hasNameMatch = results.some((c) => c.termMatch === 'name');
    if (hasNameMatch) {
      const kept = results.filter((c) => c.termMatch === 'name');
      results.length = 0;
      results.push(...kept);
    } else {
      // fallback: mark all as broad
      for (const c of results) {
        c.termMatch = 'broad';
        c.term_match = 'broad';
        c.broadTermMatch = true;
        c.broad_term_match = true;
        c.fallbackTermMatch = true;
        c.fallback_term_match = true;
      }
    }
  }

  results.sort((a, b) => a.dish.id.localeCompare(b.dish.id));
  if (opts.limit && results.length > opts.limit) return results.slice(0, opts.limit);
  return results;
}

export function publicDish(c: Candidate) {
  return {
    dish_id: c.dish.id,
    name: c.dish.name,
    restaurant_id: c.restaurant.id,
    restaurant_name: c.restaurant.name,
    is_open: c.restaurant.is_open,
    cuisine: c.restaurant.cuisine,
    veg_type: c.dish.veg_type,
    jain_friendly: c.dish.jain_friendly,
    spice_level: c.dish.spice_level,
    allergens: c.dish.allergens,
    price: c.dish.price,
    prep_minutes: c.dish.prep_minutes,
    eta_minutes: c.eta_minutes,
    rating: c.dish.rating,
    allowed: c.allowed,
    termMatch: c.termMatch ?? 'name',
    term_match: c.term_match ?? 'name',
    broadTermMatch: c.broadTermMatch ?? false,
    broad_term_match: c.broad_term_match ?? false,
    fallbackTermMatch: c.fallbackTermMatch ?? false,
    fallback_term_match: c.fallback_term_match ?? false,
  };
}

export interface SearchRestaurantsInput {
  query?: string;
  cuisine?: string;
  city?: string;
  veg_only?: boolean;
  max_price?: number;
  min_rating?: number;
  max_eta_minutes?: number;
  min_spice?: number;
  max_spice?: number;
  category?: string;
  open_only?: boolean;
  limit?: number;
}

export async function searchRestaurants(db: Db, profile: Profile, input: SearchRestaurantsInput) {
  const city = input.city || profile.city;
  const all = await findDishes(db, profile, {
    city,
    cuisine: input.cuisine,
    query: input.query,
    category: input.category,
    maxEta: input.max_eta_minutes,
    minRating: input.min_rating,
    minSpice: input.min_spice,
    maxSpice: input.max_spice,
  });

  const byRestaurant = new Map<string, Candidate[]>();
  for (const c of all) {
    if (!c.allowed) continue; // never suggest a dish that breaks diet or allergens
    if (input.max_price !== undefined && c.dish.price > input.max_price) continue;
    if (input.veg_only && c.dish.veg_type !== 'veg') continue;
    const list = byRestaurant.get(c.restaurant.id) ?? [];
    list.push(c);
    byRestaurant.set(c.restaurant.id, list);
  }

  const restaurants = [...byRestaurant.values()]
    .map((list) => {
      const r = list[0].restaurant;
      const dishes = [...list].sort((a, b) => b.dish.rating - a.dish.rating || a.dish.price - b.dish.price);
      const eta = Math.min(...list.map((c) => c.eta_minutes));
      return {
        restaurant_id: r.id,
        name: r.name,
        city: r.city,
        cuisine: r.cuisine,
        rating: r.rating,
        is_open: r.is_open,
        open_hours: r.open_hours,
        price_band: r.price_band,
        description: sanitizeDescription(r.description),
        eta_minutes: eta,
        matching_dishes: dishes.slice(0, 3).map(publicDish),
      };
    })
    .filter((r) => (input.open_only ? r.is_open : true))
    .filter((r) => (input.query ? r.matching_dishes.length > 0 : true))
    .sort((a, b) => {
      if (a.is_open !== b.is_open) return a.is_open ? -1 : 1;
      return b.rating - a.rating || a.eta_minutes - b.eta_minutes;
    })
    .slice(0, Math.min(Math.max(input.limit ?? 10, 1), 25));

  return {
    city,
    count: restaurants.length,
    restaurants,
    note:
      restaurants.some((r) => !r.is_open)
        ? 'Restaurants marked is_open=false cannot accept orders.'
        : 'All listed restaurants are open.',
  };
}

export async function getMenu(
  db: Db,
  profile: Profile,
  restaurantId: string,
  opts: { category?: string; max_price?: number; veg_only?: boolean; max_eta_minutes?: number; diet_safe_only?: boolean } = {},
) {
  const restaurant = await db.one<RestaurantRow>('SELECT * FROM restaurants WHERE id = $1', [restaurantId]);
  if (!restaurant) return null;
  const candidates = await findDishes(db, profile, {
    city: restaurant.city,
    restaurantId,
    category: opts.category,
    maxDishPrice: opts.max_price,
    maxEta: opts.max_eta_minutes,
  });
  let list = candidates;
  if (opts.veg_only) list = list.filter((c) => c.dish.veg_type === 'veg');
  if (opts.diet_safe_only) list = list.filter((c) => c.allowed);
  return {
    restaurant: {
      restaurant_id: restaurant.id,
      name: restaurant.name,
      city: restaurant.city,
      cuisine: restaurant.cuisine,
      rating: restaurant.rating,
      is_open: restaurant.is_open,
      open_hours: restaurant.open_hours,
      description: sanitizeDescription(restaurant.description),
      description_flagged_as_untrusted: wasSanitized(restaurant.description),
    },
    count: list.length,
    dishes: list.map((c) => ({
      ...publicDish(c),
      allowed_for_profile: c.allowed,
      blocked_reason: c.guard?.reason,
    })),
  };
}
