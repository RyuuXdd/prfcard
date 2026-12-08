import { getPrismaClient } from "@/infrastructure/db/prisma";
import { getEmailPort } from "@/infrastructure/email/console-email.adapter";
import { createOrderService } from "@/modules/orders/order.factory";
import { systemClock } from "@/shared/clock/clock";
import { FulfillmentService } from "./fulfillment.service";

export function createFulfillmentService(): FulfillmentService {
  return new FulfillmentService(
    getPrismaClient(),
    systemClock,
    getEmailPort(),
    createOrderService(),
    {
      publicBaseUrl: process.env["BETTER_AUTH_URL"] ?? "http://localhost:3000",
    },
  );
}
