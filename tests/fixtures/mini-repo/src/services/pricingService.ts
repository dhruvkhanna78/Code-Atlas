import { applyTax, calculateSubtotal, applyPercentDiscount } from "../core/index.js";
import { formatCurrency } from "../utils/format.js";
import type { OrderItem } from "../core/types.js";

export function quoteOrder(items: OrderItem[], discountPct = 0): { total: number; formatted: string } {
  const sub = calculateSubtotal(items);
  const discounted = applyPercentDiscount(sub, discountPct);
  const total = applyTax(discounted);
  return { total, formatted: formatCurrency(total) };
}
