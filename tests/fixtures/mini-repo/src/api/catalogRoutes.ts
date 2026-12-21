import { buildSku } from "../services/catalogService.js";

export function handleNewProduct(name: string) {
  return { sku: buildSku(name) };
}
