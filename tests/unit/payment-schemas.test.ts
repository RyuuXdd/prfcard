import { describe, expect, it } from "vitest";
import {
  computeVietQrWebhookSignature,
  extractOrderCodeFromMemo,
  resolvePaymentReviewSchema,
  verifyVietQrWebhookSignature,
  vietQrWebhookPayloadSchema,
} from "@/modules/payments/payment.schemas";

describe("VietQR webhook schemas, memo parsing, and HMAC-SHA256 verification", () => {
  const secret = "test-vietqr-webhook-signing-secret-32chars";

  it("extracts canonical order codes from exact and noisy Vietnamese bank memos", () => {
    expect(extractOrderCodeFromMemo("PRF-261208-AB12CD")).toBe(
      "PRF-261208-AB12CD",
    );
    expect(
      extractOrderCodeFromMemo(
        "MBVCB.889123.chuyen tien prf-261208-xy98za thanh toan",
      ),
    ).toBe("PRF-261208-XY98ZA");
    expect(extractOrderCodeFromMemo("No order code here")).toBeNull();
  });

  it("verifies valid HMAC-SHA256 signatures and rejects missing, tampered, or invalid signatures", () => {
    const rawBody = JSON.stringify({
      transactionId: "FT2612080001",
      amountVnd: 250000,
    });
    const sig = computeVietQrWebhookSignature(rawBody, secret);

    expect(
      verifyVietQrWebhookSignature({
        rawBody,
        signatureHeader: sig,
        secret,
      }),
    ).toBe(true);

    expect(
      verifyVietQrWebhookSignature({
        rawBody,
        signatureHeader: `sha256=${sig.toUpperCase()}`,
        secret,
      }),
    ).toBe(true);

    // Tampered payload
    expect(
      verifyVietQrWebhookSignature({
        rawBody: rawBody.replace("250000", "999999"),
        signatureHeader: sig,
        secret,
      }),
    ).toBe(false);

    // Wrong / missing / malformed signature or secret
    expect(
      verifyVietQrWebhookSignature({
        rawBody,
        signatureHeader: "deadbeef",
        secret,
      }),
    ).toBe(false);
    expect(
      verifyVietQrWebhookSignature({
        rawBody,
        signatureHeader: null,
        secret,
      }),
    ).toBe(false);
    expect(
      verifyVietQrWebhookSignature({
        rawBody,
        signatureHeader: sig,
        secret: "",
      }),
    ).toBe(false);
  });

  it("validates webhook payload and rejects invalid amounts or dates", () => {
    const parsed = vietQrWebhookPayloadSchema.parse({
      transactionId: "  FT-998877  ",
      amountVnd: 250000,
      transferContent: "PRF-261208-AB12CD",
      transactionDate: "2026-12-08T01:05:00.000Z",
      bankAccountNo: "0123456789",
    });

    expect(parsed.transactionId).toBe("FT-998877");
    expect(parsed.transactionDate.toISOString()).toBe(
      "2026-12-08T01:05:00.000Z",
    );

    expect(() =>
      vietQrWebhookPayloadSchema.parse({
        transactionId: "FT-1",
        amountVnd: 0,
        transferContent: "PRF-261208-AB12CD",
        transactionDate: "2026-12-08T01:05:00.000Z",
      }),
    ).toThrow();

    expect(() =>
      vietQrWebhookPayloadSchema.parse({
        transactionId: "FT-1",
        amountVnd: 100000,
        transferContent: "PRF-261208-AB12CD",
        transactionDate: "not-a-date",
      }),
    ).toThrow();
  });

  it("sanitizes Seller Payment Review resolution notes", () => {
    const parsed = resolvePaymentReviewSchema.parse({
      notes: "<script>bad</script> Approved after Refill",
    });
    expect(parsed.notes).toBe("bad Approved after Refill");
  });
});
