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

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 320,
      height: 180,
      channels: 4,
      background: { r: 30, g: 25, b: 70, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("Inventory: Holder Accounts, Card Instances (0-3 Cap), Refills & Live Server Stock (real PostgreSQL)", () => {
  let db: DatabaseConnection;
  let clock: FakeClock;
  let catalog: CatalogService;
  let inventory: InventoryService;

  beforeAll(() => {
    db = createTestDb();
  });

  beforeEach(async () => {
    await db.prisma.stockReservation.deleteMany();
    await db.prisma.orderItem.deleteMany();
    await db.prisma.order.deleteMany();
    await db.prisma.cardInstance.deleteMany();
    await db.prisma.holderAccount.deleteMany();
    await db.prisma.profileCardTag.deleteMany();
    await db.prisma.profileCard.deleteMany();
    await db.prisma.tag.deleteMany();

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

  it("supports Holder Account CRUD, multiple accounts on the same server, Foundry server, and soft-delete", async () => {
    const asiaA = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "SecretHolderA",
      notes: "Primary Asia",
    });
    const asiaB = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "SecretHolderB",
      notes: "Secondary Asia",
    });
    const foundry = await inventory.createHolderAccount({
      gameServer: "Foundry",
      inGameName: "FoundryMain",
    });

    expect(asiaA.gameServer).toBe("Asia");
    expect(asiaB.gameServer).toBe("Asia");
    expect(foundry.gameServer).toBe("Foundry");

    // Reject duplicate active IGN on same server (case-insensitive)
    await expect(
      inventory.createHolderAccount({
        gameServer: "Asia",
        inGameName: "secretholdera",
      }),
    ).rejects.toMatchObject({
      name: "InventoryError",
      code: "DUPLICATE_HOLDER_ACCOUNT",
    });

    const renamed = await inventory.updateHolderAccount(asiaB.id, {
      gameServer: "Asia",
      inGameName: "SecretHolderB2",
      notes: "Updated note",
    });
    expect(renamed.inGameName).toBe("SecretHolderB2");

    clock.advanceByMs(30_000);
    const archived = await inventory.archiveHolderAccount(foundry.id);
    expect(archived.archivedAt?.toISOString()).toBe("2026-12-06T15:00:30.000Z");

    const activeOnly = await inventory.listHolderAccounts({
      includeArchived: false,
    });
    expect(activeOnly).toHaveLength(2);
    expect(
      await inventory.listHolderAccounts({ includeArchived: true }),
    ).toHaveLength(3);
  });

  it("aggregates multi-holder Card Instances into live Server Stock, enforces 0-3 cap, supports Refill, and never leaks Holder IGN publicly", async () => {
    const img = await makePng();
    const card = await catalog.createProfileCard(
      {
        title: "ML Luna Galactic",
        description: "Multi-server edition",
        priceUsdCents: 2000,
        priceVnd: 350000,
        tagIds: [],
        newTagNames: ["Moonlight"],
      },
      img,
    );

    const asia1 = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "PrivateAsiaIGN1",
    });
    const asia2 = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "PrivateAsiaIGN2",
    });
    const foundry1 = await inventory.createHolderAccount({
      gameServer: "Foundry",
      inGameName: "PrivateFoundryIGN",
    });

    const instAsia1 = await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: asia1.id,
      remainingGifts: 2,
    });
    await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: asia2.id,
      remainingGifts: 3,
    });
    await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: foundry1.id,
      remainingGifts: 1,
    });

    // Public Server Stock sums active instances per server: Asia = 2 + 3 = 5, Foundry = 1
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

    // Security invariant: public catalog payload NEVER contains Holder Account IGNs
    const serialized = JSON.stringify(publicDetail);
    expect(serialized).not.toContain("PrivateAsiaIGN1");
    expect(serialized).not.toContain("PrivateAsiaIGN2");
    expect(serialized).not.toContain("PrivateFoundryIGN");

    // Adjust to 0 then Refill back to 3
    await inventory.updateCardInstanceStock(instAsia1.id, {
      remainingGifts: 0,
    });
    expect(
      (await catalog.getPublicProfileCardBySlug(card.slug))!.serverStock.Asia,
    ).toBe(3);

    clock.advanceByMs(120_000);
    const refilled = await inventory.refillCardInstance(instAsia1.id, {});
    expect(refilled.remainingGifts).toBe(3);
    expect(refilled.lastRefilledAt?.toISOString()).toBe(
      "2026-12-06T15:02:00.000Z",
    );
    expect(
      (await catalog.getPublicProfileCardBySlug(card.slug))!.serverStock.Asia,
    ).toBe(6);

    // Archiving a Holder Account immediately removes its copies from public Server Stock
    await inventory.archiveHolderAccount(asia2.id);
    expect(
      (await catalog.getPublicProfileCardBySlug(card.slug))!.serverStock.Asia,
    ).toBe(3);

    // Database CHECK constraint enforces 0..3 even at raw SQL level
    await expect(
      db.prisma.$executeRaw`UPDATE "card_instance" SET "remainingGifts" = 4 WHERE id = ${instAsia1.id}`,
    ).rejects.toThrow();

    // Downward Refill is rejected (instance currently at 3 cannot be refilled down to 1)
    await expect(
      inventory.refillCardInstance(instAsia1.id, { remainingGifts: 1 }),
    ).rejects.toMatchObject({
      name: "InventoryError",
      code: "INVALID_REFILL_COUNT",
    });

    // Holder Account with existing Card Instances cannot change Game Server
    await expect(
      inventory.updateHolderAccount(asia1.id, {
        gameServer: "Global",
        inGameName: asia1.inGameName,
      }),
    ).rejects.toMatchObject({
      name: "InventoryError",
      code: "HOLDER_SERVER_IMMUTABLE",
    });
  });

  it("filters public Profile Cards by Game Server combined with Tag and substring/multi-word server search", async () => {
    const img = await makePng();
    const asiaCard = await catalog.createProfileCard(
      {
        title: "Crimson Blade",
        description: "Dragon theme design",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: ["Dragon"],
      },
      img,
    );
    const foundryCard = await catalog.createProfileCard(
      {
        title: "Neon Valkyrie",
        description: "Mecha style design",
        priceUsdCents: 1600,
        priceVnd: 270000,
        tagIds: [],
        newTagNames: ["Dragon", "Mecha"],
      },
      img,
    );

    const asiaHolder = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "AsiaStockHolder",
    });
    const foundryHolder = await inventory.createHolderAccount({
      gameServer: "Foundry",
      inGameName: "FoundryStockHolder",
    });

    await inventory.upsertCardInstance({
      profileCardId: asiaCard.id,
      holderAccountId: asiaHolder.id,
      remainingGifts: 2,
    });
    await inventory.upsertCardInstance({
      profileCardId: foundryCard.id,
      holderAccountId: foundryHolder.id,
      remainingGifts: 3,
    });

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

    // Searching by server name/substring/multi-word matches even when card title & description omit the server name
    const searchFoundry = await catalog.listPublicProfileCards({
      q: "Foundry",
    });
    expect(searchFoundry.map((c) => c.id)).toEqual([foundryCard.id]);

    const searchSubstring = await catalog.listPublicProfileCards({ q: "Foun" });
    expect(searchSubstring.map((c) => c.id)).toEqual([foundryCard.id]);

    const searchMultiWord = await catalog.listPublicProfileCards({
      q: "Valkyrie Foundry",
    });
    expect(searchMultiWord.map((c) => c.id)).toEqual([foundryCard.id]);

    // Invalid explicit server filter is rejected by Zod
    await expect(
      catalog.listPublicProfileCards({ server: "Mars" }),
    ).rejects.toThrow();
  });

  it("rejects creating a Card Instance against an archived Holder Account", async () => {
    const img = await makePng();
    const card = await catalog.createProfileCard(
      {
        title: "Test Card",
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
