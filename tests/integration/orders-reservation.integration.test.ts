import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { DatabaseConnection } from "@/infrastructure/db/prisma";
import { CatalogService } from "@/modules/catalog/catalog.service";
import { WatermarkService } from "@/modules/catalog/watermark.service";
import { InventoryService } from "@/modules/inventory/inventory.service";
import { OrderError, OrderService } from "@/modules/orders/order.service";
import { FakeClock } from "@/shared/clock/fake-clock";
import { InMemoryEmailFake } from "@/shared/ports/email.port";
import { InMemoryStorageFake } from "@/shared/ports/storage.port";
import { createTestDb } from "./helpers/test-db";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 320,
      height: 180,
      channels: 4,
      background: { r: 28, g: 24, b: 64, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("Orders & Atomic 15-Minute Stock Reservations (real PostgreSQL)", () => {
  let db: DatabaseConnection;
  let clock: FakeClock;
  let emailFake: InMemoryEmailFake;
  let catalog: CatalogService;
  let inventory: InventoryService;
  let orders: OrderService;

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

    clock = new FakeClock(new Date("2026-12-06T18:00:00.000Z"));
    emailFake = new InMemoryEmailFake(clock);
    catalog = new CatalogService(
      db.prisma,
      new InMemoryStorageFake("/api/media"),
      new WatermarkService(),
      clock,
    );
    inventory = new InventoryService(db.prisma, clock);
    orders = new OrderService(db.prisma, clock, emailFake, {
      publicBaseUrl: "http://localhost:3000",
      vietqr: {
        bankId: "MB",
        accountNo: "0123456789",
        accountName: "PRFCARD SELLER",
      },
    });
  });

  afterAll(async () => {
    await db.disconnect();
  });

  it("allocates multi-card, multi-server, multi-copy guest orders across holders, snapshots prices, sends tracking email, and hides Holder IGNs before payment", async () => {
    const img = await makePng();
    const cardA = await catalog.createProfileCard(
      {
        title: "ML Luna",
        description: "Card A",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: [],
      },
      img,
    );
    const cardB = await catalog.createProfileCard(
      {
        title: "Briar Witch",
        description: "Card B",
        priceUsdCents: 1800,
        priceVnd: 300000,
        tagIds: [],
        newTagNames: [],
      },
      img,
    );

    const asiaH1 = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "SecretAsiaHolder1",
    });
    const asiaH2 = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "SecretAsiaHolder2",
    });
    const foundryH = await inventory.createHolderAccount({
      gameServer: "Foundry",
      inGameName: "SecretFoundryHolder",
    });

    await inventory.upsertCardInstance({
      profileCardId: cardA.id,
      holderAccountId: asiaH1.id,
      remainingGifts: 1,
    });
    await inventory.upsertCardInstance({
      profileCardId: cardA.id,
      holderAccountId: asiaH2.id,
      remainingGifts: 2,
    });
    await inventory.upsertCardInstance({
      profileCardId: cardB.id,
      holderAccountId: foundryH.id,
      remainingGifts: 1,
    });

    const created = await orders.createWebsiteGuestOrder({
      email: "buyer@example.com",
      notes: "Deliver in evening",
      items: [
        { profileCardId: cardA.id, gameServer: "Asia", buyerIgn: "MainAcc" },
        { profileCardId: cardA.id, gameServer: "Asia", buyerIgn: "FriendAcc" },
        {
          profileCardId: cardB.id,
          gameServer: "Foundry",
          buyerIgn: "FoundryAcc",
        },
      ],
    });

    expect(created.salesChannel).toBe("WEBSITE");
    expect(created.status).toBe("PENDING_PAYMENT");
    expect(created.currency).toBe("VND");
    expect(created.totalAmount).toBe(250000 + 250000 + 300000);
    expect(created.expiresAt.toISOString()).toBe("2026-12-06T18:15:00.000Z");
    expect(created.items).toHaveLength(3);
    expect(created.paymentInstructions?.transferContent).toBe(
      created.orderCode,
    );
    expect(created.paymentInstructions?.amountVnd).toBe(800000);

    // Must NEVER expose Holder Account IGNs while PENDING_PAYMENT
    const serialized = JSON.stringify(created);
    expect(serialized).not.toContain("SecretAsiaHolder1");
    expect(serialized).not.toContain("SecretAsiaHolder2");
    expect(serialized).not.toContain("SecretFoundryHolder");

    // Live Server Stock reflects active reservations immediately (Asia: 3 - 2 = 1, Foundry: 1 - 1 = 0)
    const liveCardA = await catalog.getPublicProfileCardBySlug(cardA.slug);
    const liveCardB = await catalog.getPublicProfileCardBySlug(cardB.slug);
    expect(liveCardA!.serverStock.Asia).toBe(1);
    expect(liveCardB!.serverStock.Foundry).toBe(0);

    // Tracking email dispatched via EmailPort
    expect(emailFake.sentMessages).toHaveLength(1);
    expect(emailFake.sentMessages[0]?.to).toBe("buyer@example.com");
    expect(emailFake.sentMessages[0]?.text).toContain(created.orderCode);
    expect(emailFake.sentMessages[0]?.text).toContain(created.trackingToken);

    // Price snapshot immutability: editing catalog price does NOT mutate existing order
    await catalog.updateProfileCard(cardA.id, {
      title: "ML Luna",
      description: "Price raised",
      priceUsdCents: 2500,
      priceVnd: 450000,
      tagIds: [],
      newTagNames: [],
    });

    const fetched = await orders.getOrderByTrackingToken(created.trackingToken);
    expect(fetched?.totalAmount).toBe(800000);
    expect(fetched?.items.filter((i) => i.profileCardId === cardA.id)[0]?.unitPrice).toBe(
      250000,
    );
  });

  it("allows exactly ONE winner under concurrent checkout races for the last copy in real PostgreSQL", async () => {
    const img = await makePng();
    const card = await catalog.createProfileCard(
      {
        title: "Last Copy Card",
        description: "",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: [],
      },
      img,
    );
    const holder = await inventory.createHolderAccount({
      gameServer: "Global",
      inGameName: "GlobalLastHolder",
    });
    await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: holder.id,
      remainingGifts: 1,
    });

    const [resA, resB] = await Promise.allSettled([
      orders.createWebsiteGuestOrder({
        email: "buyerA@example.com",
        items: [
          { profileCardId: card.id, gameServer: "Global", buyerIgn: "BuyerA" },
        ],
      }),
      orders.createWebsiteGuestOrder({
        email: "buyerB@example.com",
        items: [
          { profileCardId: card.id, gameServer: "Global", buyerIgn: "BuyerB" },
        ],
      }),
    ]);

    const fulfilled = [resA, resB].filter((r) => r.status === "fulfilled");
    const rejected = [resA, resB].filter((r) => r.status === "rejected");

    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const rejectionReason = (rejected[0] as PromiseRejectedResult).reason;
    expect(rejectionReason).toBeInstanceOf(OrderError);
    expect(rejectionReason.code).toBe("OUT_OF_STOCK");
    expect(rejectionReason.message).toMatch(
      /Out of Stock \/ Temporarily Unavailable/i,
    );

    expect(await db.prisma.order.count()).toBe(1);
    expect(
      await db.prisma.stockReservation.count({ where: { status: "ACTIVE" } }),
    ).toBe(1);
  });

  it("releases Stock Reservations automatically after 15 minutes via controllable Clock", async () => {
    const img = await makePng();
    const card = await catalog.createProfileCard(
      {
        title: "Expiring Reservation Card",
        description: "",
        priceUsdCents: 1200,
        priceVnd: 200000,
        tagIds: [],
        newTagNames: [],
      },
      img,
    );
    const holder = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "ExpiryHolder",
    });
    await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: holder.id,
      remainingGifts: 1,
    });

    const orderA = await orders.createWebsiteGuestOrder({
      email: "buyerA@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "BuyerA" },
      ],
    });

    // At 14m59s, still reserved -> Buyer B blocked
    clock.advanceByMs(14 * 60 * 1000 + 59 * 1000);
    await expect(
      orders.createWebsiteGuestOrder({
        email: "buyerB@example.com",
        items: [
          { profileCardId: card.id, gameServer: "Asia", buyerIgn: "BuyerB" },
        ],
      }),
    ).rejects.toMatchObject({ code: "OUT_OF_STOCK" });

    // Advance 2s past 15-minute TTL -> Order A expires and Buyer B succeeds!
    clock.advanceByMs(2000);
    const orderB = await orders.createWebsiteGuestOrder({
      email: "buyerB@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "BuyerB" },
      ],
    });

    expect(orderB.status).toBe("PENDING_PAYMENT");

    const reloadedA = await orders.getOrderByTrackingToken(
      orderA.trackingToken,
    );
    expect(reloadedA?.status).toBe("EXPIRED");
    expect(reloadedA?.paymentInstructions).toBeNull();

    const reservationA = await db.prisma.stockReservation.findFirst({
      where: { orderId: orderA.id },
    });
    expect(reservationA?.status).toBe("EXPIRED");
  });

  it("allows Buyer to cancel an unpaid Order immediately, releasing Stock Reservations back to Server Stock", async () => {
    const img = await makePng();
    const card = await catalog.createProfileCard(
      {
        title: "Cancellable Card",
        description: "",
        priceUsdCents: 1000,
        priceVnd: 180000,
        tagIds: [],
        newTagNames: [],
      },
      img,
    );
    const holder = await inventory.createHolderAccount({
      gameServer: "Europe",
      inGameName: "EuropeHolder",
    });
    await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: holder.id,
      remainingGifts: 1,
    });

    const orderA = await orders.createWebsiteGuestOrder({
      email: "buyerA@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Europe", buyerIgn: "BuyerA" },
      ],
    });

    expect(
      (await catalog.getPublicProfileCardBySlug(card.slug))!.serverStock
        .Europe,
    ).toBe(0);

    clock.advanceByMs(60_000);
    const cancelled = await orders.cancelUnpaidOrderByTrackingToken(
      orderA.trackingToken,
    );
    expect(cancelled.status).toBe("CANCELLED");

    expect(
      (await catalog.getPublicProfileCardBySlug(card.slug))!.serverStock
        .Europe,
    ).toBe(1);

    const orderB = await orders.createWebsiteGuestOrder({
      email: "buyerB@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Europe", buyerIgn: "BuyerB" },
      ],
    });
    expect(orderB.status).toBe("PENDING_PAYMENT");
  });
});
