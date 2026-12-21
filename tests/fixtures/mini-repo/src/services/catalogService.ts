import { slugify } from "../utils/strings.js";

export function buildSku(name: string): string {
  return slugify(name);
}
