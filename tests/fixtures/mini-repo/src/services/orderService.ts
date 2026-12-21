import { makeId } from "../utils/ids.js";
import { logInfo } from "../utils/logger.js";
import { quoteOrder } from "./pricingService.js";
import type { Order, OrderItem } from "../core/types.js";

export function createOrder(items: OrderItem[], seq: number): Order {
  const { total } = quoteOrder(items);
  const id = makeId("ord", seq);
  logInfo("created " + id);
  return { id, items, total };
}
