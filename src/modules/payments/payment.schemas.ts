import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { sanitizePlainText } from "@/modules/orders/order.schemas";

const ORDER_CODE_PATTERN = /\bPRF-\d{6}-[A-Z0-9]{6}\b/i;

export function extractOrderCodeFromMemo(memo: string): string | null {
  const match = memo.match(ORDER_CODE_PATTERN);
  return match ? match[0].toUpperCase() : null;
}

export function computeVietQrWebhookSignature(
  rawBody: string,
  secret: string,
): string {
  return createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
}

export function verifyVietQrWebhookSignature(params: {
  rawBody: string;
  signatureHeader: string | null | undefined;
  secret: string | null | undefined;
}): boolean {
  const secret = params.secret?.trim();
  const rawSig = params.signatureHeader?.trim();
  if (!secret || !rawSig) {
    return false;
  }

  const normalized = rawSig.toLowerCase().startsWith("sha256=")
    ? rawSig.slice(7).trim().toLowerCase()
    : rawSig.toLowerCase();

  if (!/^[a-f0-9]{64}$/.test(normalized)) {
    return false;
  }

  const expected = computeVietQrWebhookSignature(params.rawBody, secret);
  const actualBuf = Buffer.from(normalized, "hex");
  const expectedBuf = Buffer.from(expected, "hex");

  if (actualBuf.length !== expectedBuf.length) {
    return false;
  }

  return timingSafeEqual(actualBuf, expectedBuf);
}

export const vietQrWebhookPayloadSchema = z.object({
  transactionId: z
    .string()
    .trim()
    .min(1, "Unique Transaction ID is required")
    .max(120, "Unique Transaction ID is too long"),
  amountVnd: z
    .number()
    .int("Transfer amount must be an integer in VND")
    .positive("Transfer amount must be greater than 0"),
  transferContent: z
    .string()
    .trim()
    .min(1, "Transfer content is required")
    .max(500, "Transfer content is too long"),
  transactionDate: z
    .union([z.string().min(1), z.date()])
    .transform((val) => (val instanceof Date ? val : new Date(val)))
    .refine((date) => !Number.isNaN(date.getTime()), {
      message: "transactionDate must be a valid ISO-8601 timestamp",
    }),
  bankAccountNo: z
    .string()
    .trim()
    .max(64)
    .optional()
    .transform((val) => (val && val.length > 0 ? val : undefined)),
});

export type VietQrWebhookPayloadInput = z.input<
  typeof vietQrWebhookPayloadSchema
>;

export const resolvePaymentReviewSchema = z.object({
  notes: z
    .string()
    .max(300, "Resolution note must be 300 characters or fewer")
    .optional()
    .default("")
    .transform((val) => sanitizePlainText(val)),
});

export type ResolvePaymentReviewInput = z.input<
  typeof resolvePaymentReviewSchema
>;
