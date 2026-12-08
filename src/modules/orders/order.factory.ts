import { getPrismaClient } from "@/infrastructure/db/prisma";
import { getEmailPort } from "@/infrastructure/email/console-email.adapter";
import { createSellerNotificationService } from "@/modules/notifications/notification.factory";
import { systemClock } from "@/shared/clock/clock";
import { OrderService } from "./order.service";

export function createOrderService(): OrderService {
  const publicBaseUrl =
    process.env["BETTER_AUTH_URL"]?.trim() || "http://localhost:3000";

  return new OrderService(
    getPrismaClient(),
    systemClock,
    getEmailPort(),
    {
      publicBaseUrl,
      vietqr: {
        bankId: process.env["VIETQR_BANK_ID"]?.trim() || "MB",
        accountNo: process.env["VIETQR_ACCOUNT_NO"]?.trim() || "0000000000",
        accountName:
          process.env["VIETQR_ACCOUNT_NAME"]?.trim() || "PRFCARD SELLER",
      },
    },
    createSellerNotificationService(),
  );
}
