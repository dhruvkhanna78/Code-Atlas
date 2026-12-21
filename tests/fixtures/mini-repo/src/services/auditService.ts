import { nowIso } from "../utils/dates.js";
import { logInfo } from "../utils/logger.js";

export function recordAudit(action: string): void {
  logInfo(nowIso() + " " + action);
}
