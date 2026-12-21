import { registerCustomer } from "../services/customerService.js";

export function handleRegister(name: string) {
  return { customer: registerCustomer(name) };
}
