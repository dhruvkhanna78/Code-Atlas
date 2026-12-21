import { canFulfill } from "../services/stockService.js";

export function handleStockCheck(available: number, qty: number) {
  return { ok: canFulfill(available, qty) };
}
