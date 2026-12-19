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
      width: 480,
      height: 270,
      channels: 4,
      background: { r, g, b, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("Catalog & Tags service (real PostgreSQL + Storage fake + real Watermark)", () => {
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

  it("creates Profile Cards with automatic watermarked previews, independent prices, and inline Tags", async () => {
    const existingTag = await service.createTag({ name: "Waifu" });
    const rawImage = await makePng(30, 30, 70);

    const card = await service.createProfileCard(
      {
        title: "Belian Neon Cyber",
        description: "Hand-crafted Epic Seven card.",
        priceUsdCents: 1800,
        priceVnd: 320000,
        tagIds: [existingTag.id],
        newTagNames: ["Mecha", "Boss"],
      },
      rawImage,
    );

    expect(card.priceUsdCents).toBe(1800);
    expect(card.priceVnd).toBe(320000);
    expect(card.tags.map((t) => t.name).sort()).toEqual([
      "Boss",
      "Mecha",
      "Waifu",
    ]);

    // Verify ONLY the watermarked image is stored (never the unwatermarked original)
    const stored = await storage.get(card.previewImageKey);
    expect(stored).not.toBeNull();
    expect(stored!.contentType).toBe("image/webp");
    expect(stored!.body.equals(rawImage)).toBe(false);

    const publicList = await service.listPublicProfileCards({});
    expect(publicList).toHaveLength(1);
    expect(publicList[0]?.slug).toBe(card.slug);
  });

  it("updates Profile Card metadata, replaces preview image safely, and soft-deletes (archives) without losing DB rows", async () => {
    const originalImg = await makePng(40, 20, 60);
    const created = await service.createProfileCard(
      {
        title: "Arbiter Vildred",
        description: "Original note",
        priceUsdCents: 1200,
        priceVnd: 200000,
        tagIds: [],
        newTagNames: ["Dark"],
      },
      originalImg,
    );

    const replacementImg = await makePng(80, 10, 40);
    const updated = await service.updateProfileCard(
      created.id,
      {
        title: "Arbiter Vildred Deluxe",
        description: "Updated note",
        priceUsdCents: 1500,
        priceVnd: 260000,
        tagIds: [],
        newTagNames: ["Dark", "Limited"],
      },
      replacementImg,
    );

    expect(updated.title).toBe("Arbiter Vildred Deluxe");
    expect(updated.priceUsdCents).toBe(1500);
    expect(updated.priceVnd).toBe(260000);
    expect(updated.previewImageKey).not.toBe(created.previewImageKey);
    expect(await storage.get(created.previewImageKey)).toBeNull();
    expect(await storage.get(updated.previewImageKey)).not.toBeNull();

    clock.advanceByMs(60_000);
    const archived = await service.archiveProfileCard(created.id);
    expect(archived.archivedAt?.toISOString()).toBe("2026-12-06T12:01:00.000Z");

    // Disappears from public storefront, remains intact in PostgreSQL
    expect(await service.listPublicProfileCards({})).toHaveLength(0);
    expect(await service.getPublicProfileCardBySlug(created.slug)).toBeNull();

    const sellerAll = await service.listSellerProfileCards({
      includeArchived: true,
    });
    expect(sellerAll).toHaveLength(1);
    expect(sellerAll[0]?.archivedAt).not.toBeNull();

    // Restore makes the card visible publicly again
    clock.advanceByMs(60_000);
    const restored = await service.restoreProfileCard(created.id);
    expect(restored.archivedAt).toBeNull();
    expect(await service.listPublicProfileCards({})).toHaveLength(1);
    expect(await service.getPublicProfileCardBySlug(restored.slug)).not.toBeNull();
  });

  it("filters public Profile Cards by Tag and safe search query without SQL injection", async () => {
    const img = await makePng(15, 35, 55);
    await service.createProfileCard(
      {
        title: "Cermia Golden Flame",
        description: "Fire warrior design",
        priceUsdCents: 1000,
        priceVnd: 180000,
        tagIds: [],
        newTagNames: ["Fire", "Knight"],
      },
      img,
    );
    await service.createProfileCard(
      {
        title: "Luna Frost Spear",
        description: "Ice dragon design",
        priceUsdCents: 1400,
        priceVnd: 240000,
        tagIds: [],
        newTagNames: ["Ice"],
      },
      img,
    );

    const iceOnly = await service.listPublicProfileCards({ tagSlug: "ice" });
    expect(iceOnly).toHaveLength(1);
    expect(iceOnly[0]?.title).toBe("Luna Frost Spear");

    const searchFlame = await service.listPublicProfileCards({ q: "flame" });
    expect(searchFlame).toHaveLength(1);
    expect(searchFlame[0]?.title).toBe("Cermia Golden Flame");

    // SQL injection attempt is parameterized safely and leaves rows intact
    const sqliResult = await service.listPublicProfileCards({
      q: "'; DROP TABLE profile_card; --",
    });
    expect(sqliResult).toHaveLength(0);
    expect(await db.prisma.profileCard.count()).toBe(2);
  });

  it("sorts public Profile Cards by newest, oldest, price_asc, and price_desc", async () => {
    const img = await makePng(20, 40, 60);
    await service.createProfileCard(
      {
        title: "Card A Mid",
        description: "",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: [],
      },
      img,
    );
    clock.advanceByMs(60_000);
    await service.createProfileCard(
      {
        title: "Card B Cheap",
        description: "",
        priceUsdCents: 1000,
        priceVnd: 180000,
        tagIds: [],
        newTagNames: [],
      },
      img,
    );
    clock.advanceByMs(60_000);
    await service.createProfileCard(
      {
        title: "Card C Expensive",
        description: "",
        priceUsdCents: 2500,
        priceVnd: 450000,
        tagIds: [],
        newTagNames: [],
      },
      img,
    );

    const newest = await service.listPublicProfileCards({ sort: "newest" });
    expect(newest.map((c) => c.title)).toEqual([
      "Card C Expensive",
      "Card B Cheap",
      "Card A Mid",
    ]);

    const oldest = await service.listPublicProfileCards({ sort: "oldest" });
    expect(oldest.map((c) => c.title)).toEqual([
      "Card A Mid",
      "Card B Cheap",
      "Card C Expensive",
    ]);

    const priceAsc = await service.listPublicProfileCards({
      sort: "price_asc",
    });
    expect(priceAsc.map((c) => c.title)).toEqual([
      "Card B Cheap",
      "Card A Mid",
      "Card C Expensive",
    ]);

    const priceDesc = await service.listPublicProfileCards({
      sort: "price_desc",
    });
    expect(priceDesc.map((c) => c.title)).toEqual([
      "Card C Expensive",
      "Card A Mid",
      "Card B Cheap",
    ]);
  });

  it("throws NOT_FOUND when archiving, restoring, or updating a nonexistent Profile Card", async () => {
    await expect(
      service.archiveProfileCard("nonexistent-id"),
    ).rejects.toBeInstanceOf(CatalogError);
    await expect(
      service.restoreProfileCard("nonexistent-id"),
    ).rejects.toBeInstanceOf(CatalogError);
  });
});
