import { clamp, multiply } from "../utils/math.js";

export function applyPercentDiscount(total: number, pct: number): number {
  const safe = clamp(pct, 0, 50);
  return multiply(total, 1 - safe / 100);
}
