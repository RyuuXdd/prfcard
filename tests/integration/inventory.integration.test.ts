import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DatabaseConnection } from "@/infrastructure/db/prisma";
import { CatalogService } from "@/modules/catalog/catalog.service";
import { WatermarkService } from "@/modules/catalog/watermark.service";
import {
  InventoryError,
  InventoryService,
} from "@/modules/inventory/inventory.service";
import { FakeClock } from "@/shared/clock/fake-clock";
import { InMemoryStorageFake } from "@/shared/ports/storage.port";
import { createTestDb } from "./helpers/test-db";
import { resetStorefrontTables } from "./helpers/reset-db";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 364,
      height: 537,
      channels: 4,
      background: { r: 30, g: 25, b: 70, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("Inventory: Holder Accounts, Derived Stock Status, Card Lists & 0-3 Cap (real PostgreSQL)", () => {
  let db: DatabaseConnection;
  let clock: FakeClock;
  let catalog: CatalogService;
  let inventory: InventoryService;

  beforeAll(() => {
    db = createTestDb();
  });

  beforeEach(async () => {
    await resetStorefrontTables(db.prisma);

    clock = new FakeClock(new Date("2026-12-06T15:00:00.000Z"));
    catalog = new CatalogService(
      db.prisma,
      new InMemoryStorageFake("/api/media"),
      new WatermarkService(),
      clock,
    );
    inventory = new InventoryService(db.prisma, clock);
  });

  afterAll(async () => {
    await db.disconnect();
  });

  it("derives Holder Account In-Stock/Out-of-Stock status and card detail list from attached Profile Cards", async () => {
    const img = await makePng();
    const card1 = await catalog.createProfileCard(
      {
        description: "Card 1",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: [],
        allocations: [
          {
            gameServer: "Asia",
            holderInGameName: "RyuuAsiaMain",
            remainingGifts: 2,
          },
        ],
      },
      img,
    );
    const card2 = await catalog.createProfileCard(
      {
        description: "Card 2",
        priceUsdCents: 1600,
        priceVnd: 260000,
        tagIds: [],
        newTagNames: [],
        allocations: [
          {
            gameServer: "Asia",
            holderInGameName: "RyuuAsiaMain",
            remainingGifts: 0,
          },
        ],
      },
      img,
    );

    // 1 card > 0 and 1 card == 0 -> Holder is In-Stock with 1 in-stock / 1 out-of-stock
    let holders = await inventory.listHolderAccounts({ includeArchived: false });
    expect(holders).toHaveLength(1);
    expect(holders[0]).toMatchObject({
      inGameName: "RyuuAsiaMain",
      gameServer: "Asia",
      cardCount: 2,
      maxCards: 10,
      inStockCount: 1,
      outOfStockCount: 1,
      isInStock: true,
    });
    expect(holders[0]?.cards.map((c) => c.title)).toEqual([
      card1.title,
      card2.title,
    ]);

    // When card1 also hits 0, Holder becomes Out-of-Stock
    await catalog.updateProfileCard(card1.id, {
      description: "Card 1 sold out",
      priceUsdCents: 1500,
      priceVnd: 250000,
      tagIds: [],
      newTagNames: [],
      allocations: [
        {
          gameServer: "Asia",
          holderAccountId: holders[0]!.id,
          remainingGifts: 0,
        },
      ],
    });

    holders = await inventory.listHolderAccounts({ includeArchived: false });
    expect(holders[0]).toMatchObject({
      inStockCount: 0,
      outOfStockCount: 2,
      isInStock: false,
    });
  });

  it("aggregates multi-holder Card Instances into live Server Stock, enforces 0-3 DB cap, and keeps Holder IGN private", async () => {
    const img = await makePng();
    const card = await catalog.createProfileCard(
      {
        description: "Multi-server edition",
        priceUsdCents: 2000,
        priceVnd: 350000,
        tagIds: [],
        newTagNames: ["Moonlight"],
        allocations: [
          {
            gameServer: "Asia",
            holderInGameName: "PrivateAsiaIGN1",
            remainingGifts: 2,
          },
          {
            gameServer: "Asia",
            holderInGameName: "PrivateAsiaIGN2",
            remainingGifts: 3,
          },
          {
            gameServer: "Foundry",
            holderInGameName: "PrivateFoundryIGN",
            remainingGifts: 1,
          },
        ],
      },
      img,
    );

    const publicDetail = await catalog.getPublicProfileCardBySlug(card.slug);
    expect(publicDetail).not.toBeNull();
    expect(publicDetail!.serverStock).toEqual({
      Asia: 5,
      Global: 0,
      Japan: 0,
      Europe: 0,
      Korea: 0,
      Foundry: 1,
    });

    const serialized = JSON.stringify(publicDetail);
    expect(serialized).not.toContain("PrivateAsiaIGN1");
    expect(serialized).not.toContain("PrivateAsiaIGN2");
    expect(serialized).not.toContain("PrivateFoundryIGN");

    // Database CHECK constraint enforces 0..3 even at raw SQL level
    const instId = card.instances![0]!.id;
    await expect(
      db.prisma.$executeRaw`UPDATE "card_instance" SET "remainingGifts" = 4 WHERE id = ${instId}`,
    ).rejects.toThrow();

    // Holder Account with existing Card Instances cannot change Game Server
    const asiaHolderId = card.instances!.find(
      (i) => i.holderInGameName === "PrivateAsiaIGN1",
    )!.holderAccountId;
    await expect(
      inventory.updateHolderAccount(asiaHolderId, {
        gameServer: "Global",
        inGameName: "PrivateAsiaIGN1",
      }),
    ).rejects.toMatchObject({
      name: "InventoryError",
      code: "HOLDER_SERVER_IMMUTABLE",
    });

    // Editing IGN preserves game server cleanly
    const renamed = await inventory.updateHolderAccount(asiaHolderId, {
      gameServer: "Asia",
      inGameName: "PrivateAsiaIGN1Renamed",
      notes: "Primary",
    });
    expect(renamed.inGameName).toBe("PrivateAsiaIGN1Renamed");
  });

  it("filters public Profile Cards by Game Server combined with Tag and substring/multi-word server search", async () => {
    const img = await makePng();
    const asiaCard = await catalog.createProfileCard(
      {
        description: "Dragon theme design",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: ["Dragon"],
        allocations: [
          {
            gameServer: "Asia",
            holderInGameName: "AsiaStockHolder",
            remainingGifts: 2,
          },
        ],
      },
      img,
    );
    const foundryCard = await catalog.createProfileCard(
      {
        description: "Mecha style design",
        priceUsdCents: 1600,
        priceVnd: 270000,
        tagIds: [],
        newTagNames: ["Dragon", "Mecha"],
        allocations: [
          {
            gameServer: "Foundry",
            holderInGameName: "FoundryStockHolder",
            remainingGifts: 3,
          },
        ],
      },
      img,
    );

    const foundryOnly = await catalog.listPublicProfileCards({
      server: "Foundry",
    });
    expect(foundryOnly.map((c) => c.id)).toEqual([foundryCard.id]);

    const dragonOnAsia = await catalog.listPublicProfileCards({
      tagSlug: "dragon",
      server: "Asia",
    });
    expect(dragonOnAsia.map((c) => c.id)).toEqual([asiaCard.id]);

    const globalNone = await catalog.listPublicProfileCards({
      server: "Global",
    });
    expect(globalNone).toHaveLength(0);

    const searchFoundry = await catalog.listPublicProfileCards({
      q: "Foundry",
    });
    expect(searchFoundry.map((c) => c.id)).toEqual([foundryCard.id]);

    const searchSubstring = await catalog.listPublicProfileCards({ q: "Foun" });
    expect(searchSubstring.map((c) => c.id)).toEqual([foundryCard.id]);

    await expect(
      catalog.listPublicProfileCards({ server: "Mars" }),
    ).rejects.toThrow();
  });

  it("rejects creating a Card Instance against an archived Holder Account", async () => {
    const img = await makePng();
    const card = await catalog.createProfileCard(
      {
        description: "",
        priceUsdCents: 1000,
        priceVnd: 180000,
        tagIds: [],
        newTagNames: [],
      },
      img,
    );
    const holder = await inventory.createHolderAccount({
      gameServer: "Global",
      inGameName: "OldGlobalHolder",
    });
    await inventory.archiveHolderAccount(holder.id);

    await expect(
      inventory.upsertCardInstance({
        profileCardId: card.id,
        holderAccountId: holder.id,
        remainingGifts: 2,
      }),
    ).rejects.toBeInstanceOf(InventoryError);
  });
});
