import { describe, expect, it } from "vitest";
import {
  createHolderAccountSchema,
  refillCardInstanceSchema,
  updateCardInstanceStockSchema,
  upsertCardInstanceSchema,
} from "@/modules/inventory/inventory.schemas";
import {
  createEmptyServerStockMap,
  GAME_SERVERS,
  gameServerSchema,
  getAvailableServers,
} from "@/shared/domain/game-server";

describe("Inventory schemas and Game Server domain helpers", () => {
  it("normalizes all six Epic Seven Game Servers case-insensitively including Foundry", () => {
    expect(GAME_SERVERS).toEqual([
      "Asia",
      "Global",
      "Japan",
      "Europe",
      "Korea",
      "Foundry",
    ]);

    expect(gameServerSchema.parse("asia")).toBe("Asia");
    expect(gameServerSchema.parse("FOUNDRY")).toBe("Foundry");
    expect(gameServerSchema.parse("Global")).toBe("Global");
    expect(() => gameServerSchema.parse("Mars")).toThrow();
  });

  it("enforces the 0..3 gift cap on Card Instances and 1..3 on Refills", () => {
    expect(
      upsertCardInstanceSchema.parse({
        profileCardId: "card_1",
        holderAccountId: "holder_1",
        remainingGifts: 3,
      }).remainingGifts,
    ).toBe(3);

    expect(
      updateCardInstanceStockSchema.parse({ remainingGifts: 0 }).remainingGifts,
    ).toBe(0);

    expect(() =>
      upsertCardInstanceSchema.parse({
        profileCardId: "card_1",
        holderAccountId: "holder_1",
        remainingGifts: 4,
      }),
    ).toThrow();

    expect(() =>
      updateCardInstanceStockSchema.parse({ remainingGifts: -1 }),
    ).toThrow();

    expect(refillCardInstanceSchema.parse({}).remainingGifts).toBe(3);
    expect(() =>
      refillCardInstanceSchema.parse({ remainingGifts: 0 }),
    ).toThrow();
    expect(() =>
      refillCardInstanceSchema.parse({ remainingGifts: 4 }),
    ).toThrow();
  });

  it("validates Holder Account creation payloads and computes available servers", () => {
    const parsed = createHolderAccountSchema.parse({
      gameServer: "foundry",
      inGameName: "  RyuuFoundry  ",
      notes: "Main Foundry holder",
    });

    expect(parsed).toEqual({
      gameServer: "Foundry",
      inGameName: "RyuuFoundry",
      notes: "Main Foundry holder",
    });

    const stock = createEmptyServerStockMap();
    stock.Asia = 5;
    stock.Foundry = 2;
    expect(getAvailableServers(stock)).toEqual(["Asia", "Foundry"]);
  });
});
