import { handleCreateOrder } from "./api/orderRoutes.js";
import { handleHealth } from "./api/healthRoutes.js";
import { handleNewProduct } from "./api/catalogRoutes.js";
import { handleStockCheck } from "./api/stockRoutes.js";
import { handleRegister } from "./api/customerRoutes.js";
import { handleAudit } from "./api/auditRoutes.js";

export function bootstrap() {
  return { handleCreateOrder, handleHealth, handleNewProduct, handleStockCheck, handleRegister, handleAudit };
}
