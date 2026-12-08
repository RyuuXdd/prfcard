import { describe, expect, it } from "vitest";
import {
  buildVietQrPaymentInstructions,
  guestCheckoutSchema,
  guestOrderLookupSchema,
  isBuyerIgnEditable,
  isHolderAccountRevealAllowed,
  sanitizePlainText,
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

  it("sanitizes unsafe, nested, and unclosed HTML tags and control characters from notes and Buyer IGNs", () => {
    expect(sanitizePlainText("<script>alert(1)</script> Hello\u0000!")).toBe(
      "alert(1) Hello!",
    );
    expect(
      sanitizePlainText("<scr<script>ipt>alert(1)</scr</script>ipt> safe"),
    ).toBe("alert(1) safe");
    expect(sanitizePlainText("<img src=x onerror=alert(1)")).toBe(
      "img src=x onerror=alert(1)",
    );
    expect(sanitizePlainText("<img src=x onerror=alert(1)")).not.toContain("<");
    expect(sanitizePlainText("<b>IGN</b><script>")).not.toMatch(/[<>]/);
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

  it("validates Guest Email + Order Code lookup input and rejects malformed codes", () => {
    const parsed = guestOrderLookupSchema.parse({
      email: "  Guest@Example.com ",
      orderCode: " prf-261208-ab12cd ",
    });
    expect(parsed.email).toBe("guest@example.com");
    expect(parsed.orderCode).toBe("PRF-261208-AB12CD");

    expect(() =>
      guestOrderLookupSchema.parse({
        email: "guest@example.com",
        orderCode: "INVALID",
      }),
    ).toThrow();
  });

  it("reveals Holder Account IGNs strictly for post-payment statuses and locks Buyer IGN on Gifted/Refunded items", () => {
    expect(isHolderAccountRevealAllowed("PENDING_PAYMENT")).toBe(false);
    expect(isHolderAccountRevealAllowed("EXPIRED")).toBe(false);
    expect(isHolderAccountRevealAllowed("CANCELLED")).toBe(false);
    expect(isHolderAccountRevealAllowed("PAYMENT_REVIEW")).toBe(false);
    expect(isHolderAccountRevealAllowed("REFUNDED")).toBe(false);

    expect(isHolderAccountRevealAllowed("PAID")).toBe(true);
    expect(isHolderAccountRevealAllowed("PARTIALLY_FULFILLED")).toBe(true);
    expect(isHolderAccountRevealAllowed("COMPLETED")).toBe(true);
    expect(isHolderAccountRevealAllowed("PARTIALLY_REFUNDED")).toBe(true);
    expect(
      isHolderAccountRevealAllowed("PARTIALLY_REFUNDED", "WAITING_FOR_GIFT"),
    ).toBe(true);
    expect(
      isHolderAccountRevealAllowed("PARTIALLY_REFUNDED", "REFUNDED"),
    ).toBe(false);
    expect(isHolderAccountRevealAllowed("PAID", "CANCELLED")).toBe(false);

    expect(isBuyerIgnEditable("PENDING_PAYMENT", "PENDING_PAYMENT")).toBe(true);
    expect(isBuyerIgnEditable("PAID", "WAITING_FOR_GIFT")).toBe(true);
    expect(isBuyerIgnEditable("PAID", "FRIEND_REQUEST_SENT")).toBe(true);
    expect(isBuyerIgnEditable("PAID", "GIFTED")).toBe(false);
    expect(isBuyerIgnEditable("PAID", "REFUNDED")).toBe(false);
    expect(isBuyerIgnEditable("CANCELLED", "CANCELLED")).toBe(false);
    expect(isBuyerIgnEditable("REFUNDED", "WAITING_FOR_GIFT")).toBe(false);
  });
});
