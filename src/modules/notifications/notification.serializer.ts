import type { SellerNotificationType } from "@/generated/prisma/client";
import type { SellerNotificationRecord } from "./notification.service";

export interface SerializedSellerNotification {
  id: string;
  type: SellerNotificationType;
  orderId: string;
  orderCode: string;
  title: string;
  message: string;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export function serializeSellerNotification(
  record: SellerNotificationRecord,
): SerializedSellerNotification {
  return {
    id: record.id,
    type: record.type,
    orderId: record.orderId,
    orderCode: record.orderCode,
    title: record.title,
    message: record.message,
    isRead: record.isRead,
    readAt: record.readAt ? record.readAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
  };
}
