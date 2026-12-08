import type {
  PrismaClient,
  SellerNotificationType,
} from "@/generated/prisma/client";
import type { Clock } from "@/shared/clock/clock";
import type { DiscordNotificationPort } from "@/shared/ports/discord.port";
import { entityIdSchema } from "@/shared/validation/id.schema";
import {
  buildBuyerIgnUpdatedNotification,
  buildOrderPaidNotification,
  buildPaymentReviewNotification,
  listNotificationsQuerySchema,
  type BuiltSellerNotification,
  type BuyerIgnUpdatedNotificationInput,
  type ListNotificationsQueryInput,
  type OrderPaidNotificationInput,
  type PaymentReviewNotificationInput,
} from "./notification.schemas";

export type NotificationErrorCode = "NOTIFICATION_NOT_FOUND";

export class NotificationError extends Error {
  public readonly code: NotificationErrorCode;

  constructor(code: NotificationErrorCode, message: string) {
    super(message);
    this.name = "NotificationError";
    this.code = code;
  }
}

export interface SellerNotificationRecord {
  id: string;
  type: SellerNotificationType;
  orderId: string;
  orderCode: string;
  title: string;
  message: string;
  isRead: boolean;
  readAt: Date | null;
  createdAt: Date;
}

export interface SellerNotificationListResult {
  unreadCount: number;
  notifications: SellerNotificationRecord[];
}

export interface SellerNotificationServiceConfig {
  publicBaseUrl: string;
}

function mapNotification(row: {
  id: string;
  type: SellerNotificationType;
  orderId: string;
  orderCode: string;
  title: string;
  message: string;
  isRead: boolean;
  readAt: Date | null;
  createdAt: Date;
}): SellerNotificationRecord {
  return {
    id: row.id,
    type: row.type,
    orderId: row.orderId,
    orderCode: row.orderCode,
    title: row.title,
    message: row.message,
    isRead: row.isRead,
    readAt: row.readAt,
    createdAt: row.createdAt,
  };
}

export class SellerNotificationService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
    private readonly discordPort: DiscordNotificationPort,
    private readonly config: SellerNotificationServiceConfig,
  ) {}

  private async dispatchDualChannel(
    built: BuiltSellerNotification,
  ): Promise<SellerNotificationRecord | null> {
    const now = this.clock.now();
    let persisted: SellerNotificationRecord | null = null;

    try {
      const created = await this.prisma.sellerNotification.create({
        data: {
          type: built.type,
          orderId: built.orderId,
          orderCode: built.orderCode,
          title: built.title,
          message: built.message,
          isRead: false,
          readAt: null,
          createdAt: now,
        },
      });
      persisted = mapNotification(created);
    } catch (error) {
      console.warn(
        "[notifications] Failed to persist Seller notification:",
        error instanceof Error ? error.message : "Unknown error",
      );
    }

    try {
      await this.discordPort.sendAlert(built.discordPayload);
    } catch (error) {
      // Isolate Discord webhook failures so originating order/payment/IGN mutations never fail or roll back.
      console.warn(
        "[notifications] Discord alert delivery failed:",
        error instanceof Error ? error.message : "Unknown error",
      );
    }

    return persisted;
  }

  async notifyOrderPaid(
    input: OrderPaidNotificationInput,
  ): Promise<SellerNotificationRecord | null> {
    const built = buildOrderPaidNotification(input, this.config.publicBaseUrl);
    return this.dispatchDualChannel(built);
  }

  async notifyPaymentReview(
    input: PaymentReviewNotificationInput,
  ): Promise<SellerNotificationRecord | null> {
    const built = buildPaymentReviewNotification(
      input,
      this.config.publicBaseUrl,
    );
    return this.dispatchDualChannel(built);
  }

  async notifyBuyerIgnUpdated(
    input: BuyerIgnUpdatedNotificationInput,
  ): Promise<SellerNotificationRecord | null> {
    const built = buildBuyerIgnUpdatedNotification(
      input,
      this.config.publicBaseUrl,
    );
    return this.dispatchDualChannel(built);
  }

  async listNotifications(
    query?: ListNotificationsQueryInput,
  ): Promise<SellerNotificationListResult> {
    const parsed = listNotificationsQuerySchema.parse(query ?? {});

    const [unreadCount, rows] = await Promise.all([
      this.prisma.sellerNotification.count({
        where: { isRead: false },
      }),
      this.prisma.sellerNotification.findMany({
        where: parsed.unreadOnly ? { isRead: false } : undefined,
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: parsed.limit,
      }),
    ]);

    return {
      unreadCount,
      notifications: rows.map(mapNotification),
    };
  }

  async markAsRead(notificationId: string): Promise<{
    notification: SellerNotificationRecord;
    unreadCount: number;
  }> {
    const validId = entityIdSchema.parse(notificationId);
    const now = this.clock.now();

    const existing = await this.prisma.sellerNotification.findUnique({
      where: { id: validId },
    });

    if (!existing) {
      throw new NotificationError(
        "NOTIFICATION_NOT_FOUND",
        "Notification not found.",
      );
    }

    const updated = existing.isRead
      ? existing
      : await this.prisma.sellerNotification.update({
          where: { id: validId },
          data: {
            isRead: true,
            readAt: now,
          },
        });

    const unreadCount = await this.prisma.sellerNotification.count({
      where: { isRead: false },
    });

    return {
      notification: mapNotification(updated),
      unreadCount,
    };
  }

  async markAllAsRead(): Promise<{ updatedCount: number; unreadCount: number }> {
    const now = this.clock.now();
    const result = await this.prisma.sellerNotification.updateMany({
      where: { isRead: false },
      data: {
        isRead: true,
        readAt: now,
      },
    });

    return {
      updatedCount: result.count,
      unreadCount: 0,
    };
  }
}
