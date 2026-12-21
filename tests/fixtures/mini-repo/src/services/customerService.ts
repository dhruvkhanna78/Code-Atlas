import { normalizeCustomerName } from "../core/customer.js";

export function registerCustomer(name: string): string {
  return normalizeCustomerName(name);
}
