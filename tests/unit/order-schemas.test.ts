import { describe, expect, it } from "vitest";
import {
  buildVietQrPaymentInstructions,
  guestCheckoutSchema,
  sanitizeOrderNote,
} from "@/modules/orders/order.schemas";

describe("Order checkout validation, sanitization, and VietQR instructions", () => {
  it("validates multi-copy guest checkout with 1 email and per-copy Buyer IGNs", () => {
    const parsed = guestCheckoutSchema.parse({
      email: "  Buyer@Example.com ",
      notes: "  Please gift after 8pm  ",
      items: [
        {
          profileCardId: "card_1",
          gameServer: "Asia",
          buyerIgn: "  MainIGN  ",
        },
        {
          profileCardId: "card_1",
          gameServer: "Asia",
          buyerIgn: "AltIGN",
        },
        {
          profileCardId: "card_2",
          gameServer: "Foundry",
          buyerIgn: "FoundryIGN",
        },
      ],
    });

    expect(parsed.email).toBe("buyer@example.com");
    expect(parsed.notes).toBe("Please gift after 8pm");
    expect(parsed.items).toHaveLength(3);
    expect(parsed.items[0]?.buyerIgn).toBe("MainIGN");
  });

  it("rejects empty cart, invalid email, blank Buyer IGN, and overlong notes", () => {
    expect(() =>
      guestCheckoutSchema.parse({
        email: "buyer@example.com",
        items: [],
      }),
    ).toThrow();

    expect(() =>
      guestCheckoutSchema.parse({
        email: "not-an-email",
        items: [
          { profileCardId: "card_1", gameServer: "Asia", buyerIgn: "IGN" },
        ],
      }),
    ).toThrow();

    expect(() =>
      guestCheckoutSchema.parse({
        email: "buyer@example.com",
        items: [
          { profileCardId: "card_1", gameServer: "Asia", buyerIgn: "   " },
        ],
      }),
    ).toThrow();

    expect(() =>
      guestCheckoutSchema.parse({
        email: "buyer@example.com",
        notes: "x".repeat(301),
        items: [
          { profileCardId: "card_1", gameServer: "Asia", buyerIgn: "IGN" },
        ],
      }),
    ).toThrow();
  });

  it("sanitizes unsafe HTML tags and control characters from notes", () => {
    expect(sanitizeOrderNote("<script>alert(1)</script> Hello\u0000!")).toBe(
      "alert(1) Hello!",
    );
  });

  it("builds VietQR payment instructions with exact VND amount and order code memo", () => {
    const instructions = buildVietQrPaymentInstructions(
      {
        orderCode: "PRF-261206-ABC123",
        amountVnd: 500000,
      },
      {
        bankId: "MB",
        accountNo: "0123456789",
        accountName: "NGUYEN VAN A",
      },
    );

    expect(instructions.bankId).toBe("MB");
    expect(instructions.accountNo).toBe("0123456789");
    expect(instructions.amountVnd).toBe(500000);
    expect(instructions.transferContent).toBe("PRF-261206-ABC123");
    expect(instructions.qrImageUrl).toContain("MB-0123456789-compact2.png");
    expect(instructions.qrImageUrl).toContain("amount=500000");
    expect(instructions.qrImageUrl).toContain("addInfo=PRF-261206-ABC123");
  });
});
