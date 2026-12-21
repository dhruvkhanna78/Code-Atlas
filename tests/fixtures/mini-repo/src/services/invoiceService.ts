import { formatDate } from "../utils/format.js";
import { nowIso } from "../utils/dates.js";

export function createInvoiceStamp(orderId: string): string {
  return orderId + "@" + formatDate(nowIso());
}
