import { getPrismaClient } from "@/infrastructure/db/prisma";
import { getDiscordNotificationPort } from "@/infrastructure/discord/discord-webhook.adapter";
import { systemClock } from "@/shared/clock/clock";
import { SellerNotificationService } from "./notification.service";

export function createSellerNotificationService(): SellerNotificationService {
  const publicBaseUrl =
    process.env["BETTER_AUTH_URL"]?.trim() || "http://localhost:3000";

  return new SellerNotificationService(
    getPrismaClient(),
    systemClock,
    getDiscordNotificationPort(),
    { publicBaseUrl },
  );
}
