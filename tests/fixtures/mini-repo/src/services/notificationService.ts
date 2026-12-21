import { logInfo } from "../utils/logger.js";

export function notifyOrder(orderId: string): void {
  logInfo("notify " + orderId);
}
