import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DatabaseConnection } from "@/infrastructure/db/prisma";
import { CatalogError, CatalogService } from "@/modules/catalog/catalog.service";
import { WatermarkService } from "@/modules/catalog/watermark.service";
import { FakeClock } from "@/shared/clock/fake-clock";
import { InMemoryStorageFake } from "@/shared/ports/storage.port";
import { createTestDb } from "./helpers/test-db";
import { resetStorefrontTables } from "./helpers/reset-db";

async function makePng(r: number, g: number, b: number): Promise<Buffer> {
  return sharp({
    create: {
      width: 364,
      height: 537,
      channels: 4,
      background: { r, g, b, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("Catalog, Sequential Codes, Holder Capacity & Hard Delete (real PostgreSQL)", () => {
  let db: DatabaseConnection;
  let storage: InMemoryStorageFake;
  let clock: FakeClock;
  let service: CatalogService;

  beforeAll(() => {
    db = createTestDb();
  });

  beforeEach(async () => {
    await resetStorefrontTables(db.prisma);

    storage = new InMemoryStorageFake("/api/media");
    clock = new FakeClock(new Date("2026-12-06T12:00:00.000Z"));
    service = new CatalogService(
      db.prisma,
      storage,
      new WatermarkService(),
      clock,
    );
  });

  afterAll(async () => {
    await db.disconnect();
  });

  it("supports global Tag CRUD and rejects duplicate slugs", async () => {
    const created = await service.createTag({ name: "Moonlight" });
    expect(created.slug).toBe("moonlight");

    await expect(
      service.createTag({ name: "  moonlight  " }),
    ).rejects.toMatchObject({
      name: "CatalogError",
      code: "DUPLICATE_TAG",
    });

    const updated = await service.updateTag(created.id, {
      name: "Moonlight 5-Star",
    });
    expect(updated.name).toBe("Moonlight 5-Star");
    expect(updated.slug).toBe("moonlight-5-star");

    await service.deleteTag(created.id);
    expect(await service.listTags()).toHaveLength(0);
  });

  it("auto-generates sequential XDD-001 codes, stores watermarked previews, creates card-bound Holders, and never leaks Holder IGN publicly", async () => {
    const existingTag = await service.createTag({ name: "Waifu" });
    const rawImage = await makePng(30, 30, 70);

    const card1 = await service.createProfileCard(
      {
        description: "Handcrafted card.",
        priceUsdCents: 1800,
        priceVnd: 320000,
        tagIds: [existingTag.id],
        newTagNames: ["Mecha", "Boss"],
        allocations: [
          {
            gameServer: "Asia",
            holderInGameName: "SecretAsiaHolder",
            remainingGifts: 3,
          },
          {
            gameServer: "Foundry",
            holderInGameName: "SecretFoundryHolder",
            remainingGifts: 1,
          },
        ],
      },
      rawImage,
    );

    expect(card1.codeNumber).toBe(1);
    expect(card1.title).toBe("XDD-001");
    expect(card1.slug).toBe("xdd-001");
    expect(card1.serverStock.Asia).toBe(3);
    expect(card1.serverStock.Foundry).toBe(1);
    expect(card1.instances).toHaveLength(2);
    expect(card1.tags.map((t) => t.name).sort()).toEqual([
      "Boss",
      "Mecha",
      "Waifu",
    ]);

    const stored = await storage.get(card1.previewImageKey);
    expect(stored).not.toBeNull();
    expect(stored!.contentType).toBe("image/webp");
    expect(stored!.body.equals(rawImage)).toBe(false);

    const publicList = await service.listPublicProfileCards({});
    expect(publicList).toHaveLength(1);
    expect(publicList[0]?.title).toBe("XDD-001");
    expect(publicList[0]?.instances).toBeUndefined();
    expect(JSON.stringify(publicList)).not.toContain("SecretAsiaHolder");
    expect(JSON.stringify(publicList)).not.toContain("SecretFoundryHolder");
  });

  it("updates card metadata/allocations while keeping XDD code immutable, supports Archive/Restore, and prunes orphaned Holders on Hard Delete", async () => {
    const originalImg = await makePng(40, 20, 60);
    const card1 = await service.createProfileCard(
      {
        description: "Original note",
        priceUsdCents: 1200,
        priceVnd: 200000,
        tagIds: [],
        newTagNames: ["Dark"],
        allocations: [
          {
            gameServer: "Asia",
            holderInGameName: "SharedAsiaHolder",
            remainingGifts: 3,
          },
          {
            gameServer: "Japan",
            holderInGameName: "ExclusiveJapanHolder",
            remainingGifts: 2,
          },
        ],
      },
      originalImg,
    );

    const card2 = await service.createProfileCard(
      {
        description: "Second card sharing Asia holder",
        priceUsdCents: 1400,
        priceVnd: 220000,
        tagIds: [],
        newTagNames: [],
        allocations: [
          {
            gameServer: "Asia",
            holderInGameName: "SharedAsiaHolder",
            remainingGifts: 2,
          },
        ],
      },
      originalImg,
    );
    expect(card2.title).toBe("XDD-002");

    const replacementImg = await makePng(80, 10, 40);
    const updated = await service.updateProfileCard(
      card1.id,
      {
        description: "Updated note",
        priceUsdCents: 1500,
        priceVnd: 260000,
        tagIds: [],
        newTagNames: ["Dark", "Limited"],
      },
      replacementImg,
    );

    expect(updated.title).toBe("XDD-001");
    expect(updated.slug).toBe("xdd-001");
    expect(updated.priceUsdCents).toBe(1500);
    expect(updated.priceVnd).toBe(260000);
    expect(await storage.get(card1.previewImageKey)).toBeNull();
    expect(await storage.get(updated.previewImageKey)).not.toBeNull();

    // Archive -> hidden publicly -> Restore -> visible again
    clock.advanceByMs(60_000);
    await service.archiveProfileCard(card1.id);
    expect(await service.getPublicProfileCardBySlug("xdd-001")).toBeNull();

    clock.advanceByMs(60_000);
    const restored = await service.restoreProfileCard(card1.id);
    expect(restored.archivedAt).toBeNull();
    expect(await service.getPublicProfileCardBySlug("xdd-001")).not.toBeNull();

    // Hard Delete card1: removes ExclusiveJapanHolder (0 cards left), keeps SharedAsiaHolder (still has card2), and removes image
    const deleteResult = await service.deleteProfileCardPermanently(card1.id);
    expect(deleteResult.deletedId).toBe(card1.id);
    expect(deleteResult.removedHolderAccountIds).toHaveLength(1);
    expect(await storage.get(updated.previewImageKey)).toBeNull();

    const remainingHolders = await db.prisma.holderAccount.findMany();
    expect(remainingHolders.map((h) => h.inGameName)).toEqual([
      "SharedAsiaHolder",
    ]);

    // Next created card does NOT reuse XDD-001 — gets XDD-003
    const card3 = await service.createProfileCard(
      {
        description: "Third card",
        priceUsdCents: 1000,
        priceVnd: 150000,
        tagIds: [],
        newTagNames: [],
      },
      originalImg,
    );
    expect(card3.title).toBe("XDD-003");
  });

  it("enforces the maximum of 10 Profile Cards per Holder Account", async () => {
    const img = await makePng(25, 45, 75);
    for (let i = 0; i < 10; i++) {
      await service.createProfileCard(
        {
          description: `Card #${i + 1}`,
          priceUsdCents: 1000,
          priceVnd: 150000,
          tagIds: [],
          newTagNames: [],
          allocations: [
            {
              gameServer: "Asia",
              holderInGameName: "MaxCapacityHolder",
              remainingGifts: 3,
            },
          ],
        },
        img,
      );
    }

    await expect(
      service.createProfileCard(
        {
          description: "Card #11 should fail",
          priceUsdCents: 1000,
          priceVnd: 150000,
          tagIds: [],
          newTagNames: [],
          allocations: [
            {
              gameServer: "Asia",
              holderInGameName: "MaxCapacityHolder",
              remainingGifts: 3,
            },
          ],
        },
        img,
      ),
    ).rejects.toMatchObject({
      name: "CatalogError",
      code: "HOLDER_CAPACITY_EXCEEDED",
    });
  });

  it("filters public cards by stock status (including Server + Out of Stock) and sorts by newest, oldest, price_asc, and price_desc", async () => {
    const img = await makePng(20, 40, 60);
    const cardA = await service.createProfileCard(
      {
        description: "Fire warrior design",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: ["Fire"],
        allocations: [
          {
            gameServer: "Asia",
            holderInGameName: "FilterAsiaHolder",
            remainingGifts: 2,
          },
        ],
      },
      img,
    );
    clock.advanceByMs(60_000);
    const cardB = await service.createProfileCard(
      {
        description: "Ice dragon design",
        priceUsdCents: 1000,
        priceVnd: 180000,
        tagIds: [],
        newTagNames: ["Ice"],
        allocations: [
          {
            gameServer: "Asia",
            holderInGameName: "FilterAsiaHolder",
            remainingGifts: 0,
          },
        ],
      },
      img,
    );
    clock.advanceByMs(60_000);
    const cardC = await service.createProfileCard(
      {
        description: "Foundry mecha design",
        priceUsdCents: 2500,
        priceVnd: 450000,
        tagIds: [],
        newTagNames: ["Ice"],
        allocations: [
          {
            gameServer: "Foundry",
            holderInGameName: "FilterFoundryHolder",
            remainingGifts: 3,
          },
        ],
      },
      img,
    );

    // Stock filters across all servers
    expect(
      (await service.listPublicProfileCards({ stock: "in_stock" })).map(
        (c) => c.id,
      ),
    ).toEqual([cardC.id, cardA.id]);
    expect(
      (await service.listPublicProfileCards({ stock: "out_of_stock" })).map(
        (c) => c.id,
      ),
    ).toEqual([cardB.id]);

    // Combined Server=Asia + Out of Stock returns every card with Asia === 0 (cardB and cardC)
    expect(
      (
        await service.listPublicProfileCards({
          server: "Asia",
          stock: "out_of_stock",
        })
      ).map((c) => c.id),
    ).toEqual([cardC.id, cardB.id]);

    // Combined Server=Asia + In Stock returns only cardA
    expect(
      (
        await service.listPublicProfileCards({
          server: "Asia",
          stock: "in_stock",
        })
      ).map((c) => c.id),
    ).toEqual([cardA.id]);

    // Sorting
    expect(
      (await service.listPublicProfileCards({ sort: "newest" })).map(
        (c) => c.title,
      ),
    ).toEqual(["XDD-003", "XDD-002", "XDD-001"]);
    expect(
      (await service.listPublicProfileCards({ sort: "oldest" })).map(
        (c) => c.title,
      ),
    ).toEqual(["XDD-001", "XDD-002", "XDD-003"]);
    expect(
      (await service.listPublicProfileCards({ sort: "price_asc" })).map(
        (c) => c.title,
      ),
    ).toEqual(["XDD-002", "XDD-001", "XDD-003"]);
    expect(
      (await service.listPublicProfileCards({ sort: "price_desc" })).map(
        (c) => c.title,
      ),
    ).toEqual(["XDD-003", "XDD-001", "XDD-002"]);

    // SQL injection attempt is safely parameterized
    const sqli = await service.listPublicProfileCards({
      q: "'; DROP TABLE profile_card; --",
    });
    expect(sqli).toHaveLength(0);
    expect(await db.prisma.profileCard.count()).toBe(3);
  });

  it("throws NOT_FOUND when archiving, restoring, or permanently deleting a nonexistent Profile Card", async () => {
    await expect(
      service.archiveProfileCard("nonexistent-id"),
    ).rejects.toBeInstanceOf(CatalogError);
    await expect(
      service.restoreProfileCard("nonexistent-id"),
    ).rejects.toBeInstanceOf(CatalogError);
    await expect(
      service.deleteProfileCardPermanently("nonexistent-id"),
    ).rejects.toBeInstanceOf(CatalogError);
  });

  it("preserves private uncropped original image across re-crops, hides it publicly, replaces it only on new upload, and deletes it on hard delete", async () => {
    const fullOriginal = await sharp({
      create: {
        width: 900,
        height: 500,
        channels: 4,
        background: { r: 25, g: 55, b: 95, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    const firstCrop = await makePng(25, 55, 95);
    const secondCrop = await makePng(35, 65, 105);

    const created = await service.createProfileCard(
      {
        description: "Card with private original",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: [],
      },
      firstCrop,
      fullOriginal,
    );

    expect(created.originalImageUrl).toMatch(
      new RegExp(`^/api/seller/cards/${created.id}/original-image\\?v=\\d+$`),
    );

    // Public endpoints must NEVER leak originalImageUrl or originals/ keys
    const publicCard = await service.getPublicProfileCardBySlug(created.slug);
    expect(publicCard).not.toBeNull();
    expect(publicCard!.originalImageUrl).toBeUndefined();
    expect(JSON.stringify(publicCard)).not.toContain("original-image");
    expect(JSON.stringify(publicCard)).not.toContain("originals/");

    // Stored original has exact 900x500 dimensions (not the 364x537 cropped preview)
    const dbRowAfterCreate = await db.prisma.profileCard.findUniqueOrThrow({
      where: { id: created.id },
      select: { originalImageKey: true },
    });
    expect(dbRowAfterCreate.originalImageKey).toMatch(/^originals\/.+\.webp$/);
    const storedOrig1 = await service.getSellerCardOriginalImage(created.id);
    expect(storedOrig1).not.toBeNull();
    const origMeta1 = await sharp(storedOrig1!.body).metadata();
    expect(origMeta1.width).toBe(900);
    expect(origMeta1.height).toBe(500);

    // Re-crop ONLY (replacementImageBuffer provided, replacementOriginalImageBuffer omitted):
    // preview updates, old preview deleted, original stays completely untouched!
    clock.advanceByMs(60_000);
    const recropped = await service.updateProfileCard(
      created.id,
      {
        description: "Recropped card",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: [],
      },
      secondCrop,
    );

    expect(recropped.previewImageKey).not.toBe(created.previewImageKey);
    expect(await storage.get(created.previewImageKey)).toBeNull();
    const dbRowAfterRecrop = await db.prisma.profileCard.findUniqueOrThrow({
      where: { id: created.id },
      select: { originalImageKey: true },
    });
    expect(dbRowAfterRecrop.originalImageKey).toBe(
      dbRowAfterCreate.originalImageKey,
    );
    const storedOrig2 = await service.getSellerCardOriginalImage(created.id);
    const origMeta2 = await sharp(storedOrig2!.body).metadata();
    expect(origMeta2.width).toBe(900);
    expect(origMeta2.height).toBe(500);

    // Uploading a brand-new original replaces originalImageKey and cleans up the old original
    const newOriginal = await sharp({
      create: {
        width: 1200,
        height: 700,
        channels: 4,
        background: { r: 80, g: 30, b: 40, alpha: 1 },
      },
    })
      .png()
      .toBuffer();
    await service.updateProfileCard(
      created.id,
      {
        description: "New original uploaded",
        priceUsdCents: 1600,
        priceVnd: 260000,
        tagIds: [],
        newTagNames: [],
      },
      secondCrop,
      newOriginal,
    );

    expect(await storage.get(dbRowAfterCreate.originalImageKey!)).toBeNull();
    const dbRowAfterReplace = await db.prisma.profileCard.findUniqueOrThrow({
      where: { id: created.id },
      select: { originalImageKey: true, previewImageKey: true },
    });
    const storedOrig3 = await service.getSellerCardOriginalImage(created.id);
    const origMeta3 = await sharp(storedOrig3!.body).metadata();
    expect(origMeta3.width).toBe(1200);
    expect(origMeta3.height).toBe(700);

    // Hard delete cleans up BOTH preview and private original
    await service.deleteProfileCardPermanently(created.id);
    expect(await storage.get(dbRowAfterReplace.previewImageKey)).toBeNull();
    expect(await storage.get(dbRowAfterReplace.originalImageKey!)).toBeNull();
  });

  it("paginates public catalog cards in PostgreSQL and enforces max limit bounds", async () => {
    const img = await makePng(40, 80, 120);
    await service.createProfileCard(
      {
        description: "Card One",
        priceUsdCents: 1000,
        priceVnd: 200000,
        tagIds: [],
        newTagNames: [],
        allocations: [
          { gameServer: "Asia", holderInGameName: "PageAsia1", remainingGifts: 2 },
        ],
      },
      img,
    );
    clock.advanceByMs(1000);
    await service.createProfileCard(
      {
        description: "Card Two",
        priceUsdCents: 1500,
        priceVnd: 300000,
        tagIds: [],
        newTagNames: [],
        allocations: [
          { gameServer: "Asia", holderInGameName: "PageAsia2", remainingGifts: 0 },
        ],
      },
      img,
    );
    clock.advanceByMs(1000);
    await service.createProfileCard(
      {
        description: "Card Three",
        priceUsdCents: 2000,
        priceVnd: 400000,
        tagIds: [],
        newTagNames: [],
      },
      img,
    );

    const page1 = await service.listPublicProfileCardsPage({
      page: 1,
      limit: 2,
      sort: "oldest",
    });
    expect(page1.cards).toHaveLength(2);
    expect(page1.pagination).toEqual({
      page: 1,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasMore: true,
    });

    const page2 = await service.listPublicProfileCardsPage({
      page: 2,
      limit: 2,
      sort: "oldest",
    });
    expect(page2.cards).toHaveLength(1);
    expect(page2.pagination).toEqual({
      page: 2,
      limit: 2,
      total: 3,
      totalPages: 2,
      hasMore: false,
    });

    // SQL-level stock filtering parity
    const inStock = await service.listPublicProfileCardsPage({
      server: "Asia",
      stock: "in_stock",
    });
    expect(inStock.cards).toHaveLength(1);
    expect(inStock.cards[0]!.description).toBe("Card One");

    const outOfStock = await service.listPublicProfileCardsPage({
      server: "Asia",
      stock: "out_of_stock",
    });
    expect(outOfStock.cards).toHaveLength(2);

    // Reject oversized page limit (> 48)
    await expect(
      service.listPublicProfileCardsPage({ limit: 100 }),
    ).rejects.toThrow();
  });
});
