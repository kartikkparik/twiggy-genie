// Shared types for the authenticated dashboard. Shapes match the existing
// API responses from /api/auth/me, /api/orders and the /api/chat SSE stream.

export interface Profile {
  address: string;
  city: string;
  lat: number | null;
  lng: number | null;
  diet: string;
  allergens: string[];
  budget: number;
}

export interface User {
  id: string;
  email: string;
  name: string;
  profile: Profile;
}

export interface CartItem {
  dish_id: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total: number;
  veg_type: string;
  jain_friendly?: boolean;
  spice_level: number;
  allergens: string[];
  prep_minutes?: number;
}

export interface Cart {
  empty: boolean;
  cart_id?: string | null;
  restaurant: {
    restaurant_id: string;
    name: string;
    city?: string;
    cuisine?: string;
    is_open: boolean;
  } | null;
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

export interface OrderItem {
  dish_id?: string;
  name: string;
  quantity: number;
  unit_price: number;
  line_total?: number;
  veg_type?: string;
  spice_level?: number;
  allergens?: string[];
}

export interface OrderTimelineEvent {
  status: string;
  at: string;
  note: string | null;
}

export interface Order {
  order_id: string;
  status: string;
  restaurant: { restaurant_id: string; name: string };
  items: OrderItem[];
  subtotal?: number;
  delivery_fee?: number;
  tax?: number;
  total: number;
  address: string;
  eta_minutes: number;
  placed_at: string;
  cancelled_at?: string | null;
  can_cancel: boolean;
  timeline: OrderTimelineEvent[];
  message: string;
}

export interface TraceEntry {
  id: string;
  name: string;
  input?: unknown;
  summary?: string;
  ok?: boolean;
  pending?: boolean;
  /** True once a rich card has been built from the matching backend event. */
  shown?: boolean;
}

/** Real dish data taken from the cart view after a successful add_to_cart. */
export interface DishCardData {
  key: string;
  dish_id: string;
  name: string;
  restaurant_name: string;
  cuisine?: string;
  is_open: boolean;
  unit_price: number;
  quantity: number;
  veg_type: string;
  spice_level: number;
  allergens: string[];
  eta_minutes: number;
}

/** Preview built from the real preview_order cart event and confirmation id. */
export interface PreviewCardData {
  confirmation_id: string | null;
  address?: string;
  cart: Cart;
}

export interface ChatItem {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  trace: TraceEntry[];
  dishes?: DishCardData[];
  preview?: PreviewCardData;
  orders?: Order[];
}

export const EMPTY_CART: Cart = {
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
  over_limit_threshold: 2000,
  warnings: [],
};

export const CITIES = ['Bengaluru', 'Mumbai', 'Delhi', 'Hyderabad', 'Chennai', 'Pune'];

export const DIETS = [
  { value: 'veg', label: 'Vegetarian' },
  { value: 'jain', label: 'Jain' },
  { value: 'eggetarian', label: 'Eggetarian' },
  { value: 'nonveg', label: 'Non-veg' },
];

export const ALLERGENS = ['peanut', 'tree_nut', 'dairy', 'gluten', 'soy', 'egg', 'shellfish'];

export function inr(n: number): string {
  return `₹${Number(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function statusLabel(status: string): string {
  return status.replace(/_/g, ' ').toLowerCase().replace(/^\w/, (c) => c.toUpperCase());
}

export function shortOrderId(id: string): string {
  return id.length > 16 ? `${id.slice(0, 16)}…` : id;
}

export function dietLabel(value: string): string {
  return DIETS.find((d) => d.value === value)?.label ?? value;
}

export function timeLabel(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });
}
