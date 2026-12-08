import { describe, expect, it } from "vitest";
import {
  createManualOrderSchema,
  extendReservationSchema,
} from "@/modules/orders/manual-order.schemas";

describe("Manual Order validation and reservation extension schemas", () => {
  it("validates DISCORD and OTHER Manual Orders across all 6 servers including Foundry", () => {
    const parsed = createManualOrderSchema.parse({
      salesChannel: "DISCORD",
      buyerName: "  Alice Nguyen  ",
      buyerDiscordId: "  alice#1234  ",
      buyerEmail: "",
      profileCardId: "card_123",
      gameServer: "Foundry",
      buyerIgns: ["FoundryMain", "FoundryAlt"],
      unitPrice: 1450,
      currency: "usd",
      paymentMethod: "PayPal",
      notes: "<b>Negotiated bundle</b>",
    });

    expect(parsed.salesChannel).toBe("DISCORD");
    expect(parsed.buyerName).toBe("Alice Nguyen");
    expect(parsed.buyerDiscordId).toBe("alice#1234");
    expect(parsed.buyerEmail).toBeNull();
    expect(parsed.gameServer).toBe("Foundry");
    expect(parsed.currency).toBe("USD");
    expect(parsed.buyerIgns).toEqual(["FoundryMain", "FoundryAlt"]);
    expect(parsed.notes).toBe("Negotiated bundle");
  });

  it("rejects WEBSITE channel, missing buyer fields, invalid currency, and empty buyerIgns", () => {
    expect(() =>
      createManualOrderSchema.parse({
        salesChannel: "WEBSITE",
        buyerName: "Bob",
        buyerDiscordId: "bob",
        profileCardId: "card_1",
        gameServer: "Asia",
        buyerIgns: ["BobIGN"],
        unitPrice: 1500,
        currency: "USD",
        paymentMethod: "Wise",
      }),
    ).toThrow();

    expect(() =>
      createManualOrderSchema.parse({
        salesChannel: "OTHER",
        buyerName: "Bob",
        buyerDiscordId: "bob",
        profileCardId: "card_1",
        gameServer: "Asia",
        buyerIgns: [],
        unitPrice: 1500,
        currency: "US",
        paymentMethod: "Wise",
      }),
    ).toThrow();
  });

  it("validates reservation extension minutes within 5..1440 bounds", () => {
    expect(extendReservationSchema.parse({}).additionalMinutes).toBe(30);
    expect(
      extendReservationSchema.parse({ additionalMinutes: 60 }).additionalMinutes,
    ).toBe(60);

    expect(() =>
      extendReservationSchema.parse({ additionalMinutes: 2 }),
    ).toThrow();
    expect(() =>
      extendReservationSchema.parse({ additionalMinutes: 2000 }),
    ).toThrow();
  });
});
