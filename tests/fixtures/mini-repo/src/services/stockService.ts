import { hasStock } from "../core/index.js";

export function canFulfill(available: number, qty: number): boolean {
  return hasStock(available, qty);
}
