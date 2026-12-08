import { z } from "zod";
import type {
  PaymentReviewReason,
  SalesChannel,
  SellerNotificationType,
} from "@/generated/prisma/client";
import { formatCurrencyAmount } from "@/modules/catalog/catalog.schemas";
import type { GameServer } from "@/shared/domain/game-server";
import type { DiscordAlertPayload } from "@/shared/ports/discord.port";

export const listNotificationsQuerySchema = z.object({
  unreadOnly: z
    .union([z.boolean(), z.string()])
    .optional()
    .transform((val) => {
      if (typeof val === "boolean") {
        return val;
      }
      if (typeof val === "string") {
        return val.trim().toLowerCase() === "true";
      }
      return false;
    }),
  limit: z
    .union([z.number(), z.string()])
    .optional()
    .transform((val) => {
      if (val === undefined || val === "") {
        return 100;
      }
      const parsed = typeof val === "number" ? val : Number.parseInt(val, 10);
      return Number.isNaN(parsed) ? Number.NaN : parsed;
    })
    .pipe(z.number().int().min(1).max(200)),
});

export type ListNotificationsQueryInput = z.input<
  typeof listNotificationsQuerySchema
>;

export interface OrderPaidNotificationInput {
  orderId: string;
  orderCode: string;
  salesChannel: SalesChannel;
  totalAmount: number;
  currency: string;
  itemCount: number;
  sourceLabel?: string;
}

export interface PaymentReviewNotificationInput {
  orderId: string;
  orderCode: string;
  reason: PaymentReviewReason;
  expectedAmountVnd: number;
  receivedAmountVnd: number;
  uniqueTransactionId: string;
}

export interface BuyerIgnUpdatedNotificationInput {
  orderId: string;
  orderCode: string;
  cardTitle: string;
  gameServer: GameServer;
  previousIgn: string;
  newIgn: string;
}

export interface BuiltSellerNotification {
  type: SellerNotificationType;
  orderId: string;
  orderCode: string;
  title: string;
  message: string;
  discordPayload: DiscordAlertPayload;
}

function buildSellerOrderLink(
  publicBaseUrl: string,
  tab: "orders" | "paymentReview",
  orderCode: string,
): string {
  const base = publicBaseUrl.replace(/\/+$/, "");
  return `${base}/seller?tab=${tab}&order=${encodeURIComponent(orderCode)}`;
}

const PAYMENT_REVIEW_REASON_LABELS: Record<PaymentReviewReason, string> = {
  LATE_TRANSFER: "Late Transfer",
  AMOUNT_MISMATCH: "Amount Mismatch",
  STOCK_CONFLICT: "Stock Conflict",
  ORDER_CANCELLED: "Order Cancelled",
};

export function buildOrderPaidNotification(
  input: OrderPaidNotificationInput,
  publicBaseUrl: string,
): BuiltSellerNotification {
  const formattedTotal = formatCurrencyAmount(input.totalAmount, input.currency);
  const copyLabel = input.itemCount === 1 ? "1 copy" : `${input.itemCount} copies`;
  const sourceSuffix = input.sourceLabel ? ` via ${input.sourceLabel}` : "";
  const title = `Order Paid: ${input.orderCode}`;
  const message = `${input.salesChannel} Order ${input.orderCode} (${formattedTotal}, ${copyLabel}) is now Paid${sourceSuffix} and ready for In-Game Gift fulfillment.`;
  const link = buildSellerOrderLink(publicBaseUrl, "orders", input.orderCode);

  return {
    type: "ORDER_PAID",
    orderId: input.orderId,
    orderCode: input.orderCode,
    title,
    message,
    discordPayload: {
      title,
      description: message,
      fields: [
        { name: "Order Code", value: input.orderCode, inline: true },
        { name: "Sales Channel", value: input.salesChannel, inline: true },
        { name: "Total", value: formattedTotal, inline: true },
        { name: "Copies", value: String(input.itemCount), inline: true },
        { name: "Seller Link", value: link, inline: false },
      ],
    },
  };
}

export function buildPaymentReviewNotification(
  input: PaymentReviewNotificationInput,
  publicBaseUrl: string,
): BuiltSellerNotification {
  const reasonLabel = PAYMENT_REVIEW_REASON_LABELS[input.reason];
  const expectedFormatted = formatCurrencyAmount(input.expectedAmountVnd, "VND");
  const receivedFormatted = formatCurrencyAmount(input.receivedAmountVnd, "VND");
  const title = `Payment Review Required: ${input.orderCode}`;
  const message = `Order ${input.orderCode} entered Payment Review (${reasonLabel}). Expected ${expectedFormatted}, received ${receivedFormatted} (TX: ${input.uniqueTransactionId}).`;
  const link = buildSellerOrderLink(
    publicBaseUrl,
    "paymentReview",
    input.orderCode,
  );

  return {
    type: "ORDER_PAYMENT_REVIEW",
    orderId: input.orderId,
    orderCode: input.orderCode,
    title,
    message,
    discordPayload: {
      title,
      description: message,
      fields: [
        { name: "Order Code", value: input.orderCode, inline: true },
        { name: "Reason", value: reasonLabel, inline: true },
        { name: "Expected", value: expectedFormatted, inline: true },
        { name: "Received", value: receivedFormatted, inline: true },
        {
          name: "Transaction ID",
          value: input.uniqueTransactionId,
          inline: true,
        },
        { name: "Seller Link", value: link, inline: false },
      ],
    },
  };
}

export function buildBuyerIgnUpdatedNotification(
  input: BuyerIgnUpdatedNotificationInput,
  publicBaseUrl: string,
): BuiltSellerNotification {
  const title = `Buyer IGN Updated: ${input.orderCode}`;
  const message = `Buyer updated IGN on ${input.orderCode} (${input.cardTitle} · ${input.gameServer}): ${input.previousIgn} → ${input.newIgn}.`;
  const link = buildSellerOrderLink(publicBaseUrl, "orders", input.orderCode);

  return {
    type: "BUYER_IGN_UPDATED",
    orderId: input.orderId,
    orderCode: input.orderCode,
    title,
    message,
    discordPayload: {
      title,
      description: message,
      fields: [
        { name: "Order Code", value: input.orderCode, inline: true },
        { name: "Profile Card", value: input.cardTitle, inline: true },
        { name: "Game Server", value: input.gameServer, inline: true },
        { name: "Previous IGN", value: input.previousIgn, inline: true },
        { name: "New IGN", value: input.newIgn, inline: true },
        { name: "Seller Link", value: link, inline: false },
      ],
    },
  };
}
