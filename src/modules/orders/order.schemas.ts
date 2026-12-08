import { z } from "zod";
import type { OrderItemStatus, OrderStatus } from "@/generated/prisma/client";
import { gameServerSchema } from "@/shared/domain/game-server";
import { entityIdSchema } from "@/shared/validation/id.schema";

export const RESERVATION_TTL_MINUTES = 15;
export const RESERVATION_TTL_MS = RESERVATION_TTL_MINUTES * 60 * 1000;

export function sanitizePlainText(raw: string): string {
  let cleaned = raw.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "");
  let previous: string;
  do {
    previous = cleaned;
    cleaned = cleaned.replace(/<[^<>]*>/g, "");
  } while (cleaned !== previous);
  // Strip any remaining unclosed angle brackets (e.g. `<img src=x onerror=...`)
  return cleaned.replace(/[<>]/g, "").trim();
}

export const buyerIgnSchema = z
  .string()
  .trim()
  .min(1, "Buyer IGN is required for every copy")
  .max(60, "Buyer IGN must be 60 characters or fewer")
  .transform((val) => sanitizePlainText(val))
  .refine((val) => val.length > 0, {
    message: "Buyer IGN is required for every copy",
  });

export const orderNotesSchema = z
  .string()
  .max(300, "Order note must be 300 characters or fewer")
  .optional()
  .default("")
  .transform((val) => sanitizePlainText(val));

export const checkoutItemSchema = z.object({
  profileCardId: entityIdSchema,
  gameServer: gameServerSchema,
  buyerIgn: buyerIgnSchema,
});

export const emailAddressSchema = z
  .string()
  .trim()
  .pipe(z.email("A valid email address is required"))
  .transform((val) => val.toLowerCase());

export const guestCheckoutSchema = z.object({
  email: emailAddressSchema,
  notes: orderNotesSchema,
  items: z
    .array(checkoutItemSchema)
    .min(1, "Cart must contain at least one Profile Card")
    .max(30, "An Order can contain at most 30 copies"),
});

export const trackingTokenSchema = z
  .string()
  .trim()
  .min(16, "Invalid tracking token")
  .max(128, "Invalid tracking token")
  .regex(/^[a-fA-F0-9_-]+$/, "Invalid tracking token format");

export const orderCodeSchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase())
  .refine((val) => /^PRF-\d{6}-[A-Z0-9]{6}$/.test(val), {
    message: "Invalid Order Code format (expected PRF-YYMMDD-XXXXXX)",
  });

export const guestOrderLookupSchema = z.object({
  email: emailAddressSchema,
  orderCode: orderCodeSchema,
});

export const updateBuyerIgnSchema = z.object({
  buyerIgn: buyerIgnSchema,
});

export type GuestCheckoutInput = z.input<typeof guestCheckoutSchema>;
export type GuestOrderLookupInput = z.input<typeof guestOrderLookupSchema>;
export type UpdateBuyerIgnInput = z.input<typeof updateBuyerIgnSchema>;

const HOLDER_REVEAL_ALLOWED_STATUSES: ReadonlySet<OrderStatus> = new Set([
  "PAID",
  "PARTIALLY_FULFILLED",
  "COMPLETED",
  "PARTIALLY_REFUNDED",
]);

const HOLDER_REVEAL_BLOCKED_ITEM_STATUSES: ReadonlySet<OrderItemStatus> =
  new Set(["REFUNDED", "CANCELLED"]);

export function isHolderAccountRevealAllowed(
  status: OrderStatus,
  itemStatus?: OrderItemStatus,
): boolean {
  if (!HOLDER_REVEAL_ALLOWED_STATUSES.has(status)) {
    return false;
  }
  if (itemStatus && HOLDER_REVEAL_BLOCKED_ITEM_STATUSES.has(itemStatus)) {
    return false;
  }
  return true;
}

const BUYER_IGN_LOCKED_ORDER_STATUSES: ReadonlySet<OrderStatus> = new Set([
  "CANCELLED",
  "REFUNDED",
]);

const BUYER_IGN_LOCKED_ITEM_STATUSES: ReadonlySet<OrderItemStatus> = new Set([
  "GIFTED",
  "REFUNDED",
  "CANCELLED",
]);

export function isBuyerIgnEditable(
  orderStatus: OrderStatus,
  itemStatus: OrderItemStatus,
): boolean {
  if (BUYER_IGN_LOCKED_ORDER_STATUSES.has(orderStatus)) {
    return false;
  }
  return !BUYER_IGN_LOCKED_ITEM_STATUSES.has(itemStatus);
}

export interface VietQrBankConfig {
  bankId: string;
  accountNo: string;
  accountName: string;
}

export interface VietQrPaymentInstructions {
  paymentMethod: "VIETQR";
  bankId: string;
  accountNo: string;
  accountName: string;
  amountVnd: number;
  transferContent: string;
  qrImageUrl: string;
}

export function buildVietQrPaymentInstructions(
  params: { orderCode: string; amountVnd: number },
  bank: VietQrBankConfig,
): VietQrPaymentInstructions {
  const encodedInfo = encodeURIComponent(params.orderCode);
  const encodedName = encodeURIComponent(bank.accountName);
  const qrImageUrl = `https://img.vietqr.io/image/${encodeURIComponent(bank.bankId)}-${encodeURIComponent(bank.accountNo)}-compact2.png?amount=${params.amountVnd}&addInfo=${encodedInfo}&accountName=${encodedName}`;

  return {
    paymentMethod: "VIETQR",
    bankId: bank.bankId,
    accountNo: bank.accountNo,
    accountName: bank.accountName,
    amountVnd: params.amountVnd,
    transferContent: params.orderCode,
    qrImageUrl,
  };
}
