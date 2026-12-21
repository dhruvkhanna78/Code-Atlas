import { requireNonEmpty } from "../utils/validate.js";

export function normalizeCustomerName(name: string): string {
  return requireNonEmpty(name);
}
