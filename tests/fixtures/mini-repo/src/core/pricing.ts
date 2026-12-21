import { add, multiply } from "../utils/math.js";
import { TAX_RATE } from "./constants.js";
import type { OrderItem } from "./types.js";

export function calculateSubtotal(items: OrderItem[]): number {
  return items.reduce((sum, item) => add(sum, multiply(item.price, item.qty)), 0);
}

export function applyTax(subtotal: number): number {
  return add(subtotal, multiply(subtotal, TAX_RATE));
}
