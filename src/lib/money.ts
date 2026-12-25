import { config } from './config';

export interface Totals {
  subtotal: number;
  delivery_fee: number;
  tax: number;
  total: number;
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100;
}

/** Delivery fee is flat. GST is charged on the food subtotal. */
export function computeTotals(subtotal: number): Totals {
  const sub = round2(subtotal);
  if (sub <= 0) return { subtotal: 0, delivery_fee: 0, tax: 0, total: 0 };
  const delivery_fee = config.deliveryFeeInr;
  const tax = round2(sub * config.gstRate);
  return { subtotal: sub, delivery_fee, tax, total: round2(sub + delivery_fee + tax) };
}

export function formatINR(n: number): string {
  return `₹${Number(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

/** Largest single dish price that keeps a one-quantity order within maxTotal. */
export function maxDishPriceForBudget(maxTotal: number): number {
  const { deliveryFeeInr, gstRate } = config;
  return Math.floor((maxTotal - deliveryFeeInr) / (1 + gstRate));
}

export function totalForDish(price: number, quantity = 1): number {
  return computeTotals(price * quantity).total;
}
