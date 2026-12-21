import { createOrder } from "../services/orderService.js";
import { createInvoiceStamp } from "../services/invoiceService.js";
import { notifyOrder } from "../services/notificationService.js";
import type { OrderItem } from "../core/types.js";

export function handleCreateOrder(items: OrderItem[], seq: number) {
  const order = createOrder(items, seq);
  notifyOrder(order.id);
  return { order, stamp: createInvoiceStamp(order.id) };
}
