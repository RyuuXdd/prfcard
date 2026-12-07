import { getPrismaClient } from "@/infrastructure/db/prisma";
import { createOrderService } from "@/modules/orders/order.factory";
import { systemClock } from "@/shared/clock/clock";
import { PaymentService } from "./payment.service";

export function createPaymentService(): PaymentService {
  return new PaymentService(
    getPrismaClient(),
    systemClock,
    createOrderService(),
  );
}
