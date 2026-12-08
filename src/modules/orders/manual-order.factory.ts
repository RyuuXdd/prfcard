import { getPrismaClient } from "@/infrastructure/db/prisma";
import { systemClock } from "@/shared/clock/clock";
import { ManualOrderService } from "./manual-order.service";
import { createOrderService } from "./order.factory";

export function createManualOrderService(): ManualOrderService {
  return new ManualOrderService(
    getPrismaClient(),
    systemClock,
    createOrderService(),
  );
}
