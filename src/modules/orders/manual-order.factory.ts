import { getPrismaClient } from "@/infrastructure/db/prisma";
import { createSellerNotificationService } from "@/modules/notifications/notification.factory";
import { systemClock } from "@/shared/clock/clock";
import { ManualOrderService } from "./manual-order.service";
import { createOrderService } from "./order.factory";

export function createManualOrderService(): ManualOrderService {
  return new ManualOrderService(
    getPrismaClient(),
    systemClock,
    createOrderService(),
    createSellerNotificationService(),
  );
}
