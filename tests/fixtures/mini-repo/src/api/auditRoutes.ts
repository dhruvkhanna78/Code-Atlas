import { recordAudit } from "../services/auditService.js";

export function handleAudit(action: string) {
  recordAudit(action);
  return { recorded: true };
}
