import { describe, expect, it } from "vitest";
import {
  computeRestoredRemainingGifts,
  computeRolledUpOrderStatus,
  isValidFulfillmentTransition,
  refundOrderSchema,
} from "@/modules/fulfillment/fulfillment.schemas";

describe("Per-item fulfillment transitions, Order status roll-up, and Refund Record validation", () => {
  it("enforces valid per-item fulfillment transitions strictly", () => {
    expect(
      isValidFulfillmentTransition("WAITING_FOR_GIFT", "FRIEND_REQUEST_SENT"),
    ).toBe(true);
    expect(isValidFulfillmentTransition("WAITING_FOR_GIFT", "GIFTED")).toBe(
      true,
    );
    expect(isValidFulfillmentTransition("FRIEND_REQUEST_SENT", "GIFTED")).toBe(
      true,
    );

    // Invalid / terminal transitions
    expect(
      isValidFulfillmentTransition(
        "FRIEND_REQUEST_SENT",
        "FRIEND_REQUEST_SENT",
      ),
    ).toBe(false);
    expect(isValidFulfillmentTransition("GIFTED", "GIFTED")).toBe(false);
    expect(
      isValidFulfillmentTransition("GIFTED", "FRIEND_REQUEST_SENT"),
    ).toBe(false);
    expect(isValidFulfillmentTransition("REFUNDED", "GIFTED")).toBe(false);
    expect(isValidFulfillmentTransition("PENDING_PAYMENT", "GIFTED")).toBe(
      false,
    );
    expect(isValidFulfillmentTransition("CANCELLED", "GIFTED")).toBe(false);
  });

  it("rolls up overall Order status accurately across all mixed-item outcomes", () => {
    expect(
      computeRolledUpOrderStatus(["WAITING_FOR_GIFT", "WAITING_FOR_GIFT"]),
    ).toBe("PAID");
    expect(
      computeRolledUpOrderStatus(["WAITING_FOR_GIFT", "FRIEND_REQUEST_SENT"]),
    ).toBe("PAID");
    expect(computeRolledUpOrderStatus(["GIFTED", "WAITING_FOR_GIFT"])).toBe(
      "PARTIALLY_FULFILLED",
    );
    expect(
      computeRolledUpOrderStatus(["GIFTED", "FRIEND_REQUEST_SENT"]),
    ).toBe("PARTIALLY_FULFILLED");
    expect(computeRolledUpOrderStatus(["GIFTED", "GIFTED"])).toBe("COMPLETED");
    expect(computeRolledUpOrderStatus(["GIFTED", "REFUNDED"])).toBe(
      "PARTIALLY_REFUNDED",
    );
    expect(computeRolledUpOrderStatus(["WAITING_FOR_GIFT", "REFUNDED"])).toBe(
      "PARTIALLY_REFUNDED",
    );
    expect(computeRolledUpOrderStatus(["REFUNDED", "REFUNDED"])).toBe(
      "REFUNDED",
    );
  });

  it("caps restored Card Instance gifts at 3 without violating capacity invariants", () => {
    expect(computeRestoredRemainingGifts(0, 1)).toEqual({
      nextRemaining: 1,
      restoredCopies: 1,
    });
    expect(computeRestoredRemainingGifts(2, 2)).toEqual({
      nextRemaining: 3,
      restoredCopies: 1,
    });
    expect(computeRestoredRemainingGifts(3, 1)).toEqual({
      nextRemaining: 3,
      restoredCopies: 0,
    });
  });

  it("validates and sanitizes Refund Record payload and requires a transaction reference", () => {
    const parsed = refundOrderSchema.parse({
      refundTransactionRef: "  REF-20261208-991  ",
      reason: "<script>x</script> Buyer requested cancellation before gift",
    });
    expect(parsed.refundTransactionRef).toBe("REF-20261208-991");
    expect(parsed.reason).toBe("x Buyer requested cancellation before gift");

    expect(() =>
      refundOrderSchema.parse({
        refundTransactionRef: "   ",
      }),
    ).toThrow();
  });
});
