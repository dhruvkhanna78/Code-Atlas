import { isPositive } from "../utils/validate.js";

export function hasStock(available: number, needed: number): boolean {
  return isPositive(available) && available >= needed;
}
