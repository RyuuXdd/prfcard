import { z } from "zod";
import type { OrderItemStatus, OrderStatus } from "@/generated/prisma/client";
import { sanitizePlainText } from "@/modules/orders/order.schemas";
import { entityIdSchema } from "@/shared/validation/id.schema";

export const MAX_CARD_INSTANCE_GIFTS = 3;

export const fulfillmentTargetStatusSchema = z.enum([
  "FRIEND_REQUEST_SENT",
  "GIFTED",
]);

export type FulfillmentTargetStatus = z.infer<
  typeof fulfillmentTargetStatusSchema
>;

export const fulfillOrderItemSchema = z.object({
  status: fulfillmentTargetStatusSchema,
});

export type FulfillOrderItemInput = z.input<typeof fulfillOrderItemSchema>;

export const refundOrderSchema = z.object({
  orderItemId: entityIdSchema.optional(),
  refundTransactionRef: z
    .string()
    .trim()
    .min(1, "Refund transaction reference/code is required")
    .max(120, "Refund transaction reference must be 120 characters or fewer")
    .transform((val) => sanitizePlainText(val))
    .refine((val) => val.length > 0, {
      message: "Refund transaction reference/code is required",
    }),
  reason: z
    .string()
    .max(300, "Refund reason must be 300 characters or fewer")
    .optional()
    .default("")
    .transform((val) => sanitizePlainText(val)),
  amount: z
    .number()
    .int("Refund amount must be an integer")
    .positive("Refund amount must be greater than 0")
    .optional(),
});

export type RefundOrderInput = z.input<typeof refundOrderSchema>;

export function isValidFulfillmentTransition(
  current: OrderItemStatus,
  next: FulfillmentTargetStatus,
): boolean {
  if (current === "WAITING_FOR_GIFT") {
    return next === "FRIEND_REQUEST_SENT" || next === "GIFTED";
  }
  if (current === "FRIEND_REQUEST_SENT") {
    return next === "GIFTED";
  }
  return false;
}

export function computeRolledUpOrderStatus(
  itemStatuses: OrderItemStatus[],
): OrderStatus {
  if (itemStatuses.length === 0) {
    return "PAID";
  }

  const giftedCount = itemStatuses.filter((s) => s === "GIFTED").length;
  const refundedCount = itemStatuses.filter((s) => s === "REFUNDED").length;

  if (giftedCount === itemStatuses.length) {
    return "COMPLETED";
  }
  if (refundedCount === itemStatuses.length) {
    return "REFUNDED";
  }
  if (refundedCount > 0) {
    return "PARTIALLY_REFUNDED";
  }
  if (giftedCount > 0) {
    return "PARTIALLY_FULFILLED";
  }
  return "PAID";
}

export function computeRestoredRemainingGifts(
  currentRemaining: number,
  copiesToRestore: number,
): { nextRemaining: number; restoredCopies: number } {
  const safeCurrent = Math.max(0, Math.min(MAX_CARD_INSTANCE_GIFTS, currentRemaining));
  const safeRestore = Math.max(0, copiesToRestore);
  const nextRemaining = Math.min(
    MAX_CARD_INSTANCE_GIFTS,
    safeCurrent + safeRestore,
  );
  return {
    nextRemaining,
    restoredCopies: nextRemaining - safeCurrent,
  };
}
