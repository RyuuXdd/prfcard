import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CatalogService } from "@/modules/catalog/catalog.service";
import { WatermarkService } from "@/modules/catalog/watermark.service";
import { FulfillmentService } from "@/modules/fulfillment/fulfillment.service";
import { InventoryService } from "@/modules/inventory/inventory.service";
import { ManualOrderService } from "@/modules/orders/manual-order.service";
import { OrderService } from "@/modules/orders/order.service";
import { FakeClock } from "@/shared/clock/fake-clock";
import { InMemoryEmailFake } from "@/shared/ports/email.port";
import { InMemoryStorageFake } from "@/shared/ports/storage.port";
import { resetStorefrontTables } from "./helpers/reset-db";
import { createTestDb } from "./helpers/test-db";

async function makePng(): Promise<Buffer> {
  return sharp({
    create: {
      width: 480,
      height: 270,
      channels: 4,
      background: { r: 64, g: 28, b: 84, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("Seller Manual Orders (DISCORD / OTHER), Reservation Extension & Explicit Paid Confirmation (real PostgreSQL)", () => {
  let db: ReturnType<typeof createTestDb>;
  let clock: FakeClock;
  let catalog: CatalogService;
  let inventory: InventoryService;
  let orders: OrderService;
  let manualOrders: ManualOrderService;
  let fulfillment: FulfillmentService;

  beforeAll(async () => {
    db = createTestDb();
  });

  beforeEach(async () => {
    await resetStorefrontTables(db.prisma);

    clock = new FakeClock(new Date("2026-12-08T12:00:00.000Z"));
    const emailFake = new InMemoryEmailFake(clock);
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
    manualOrders = new ManualOrderService(db.prisma, clock, orders);
    fulfillment = new FulfillmentService(
      db.prisma,
      clock,
      emailFake,
      orders,
      { publicBaseUrl: "http://localhost:3000" },
    );
  });

  afterAll(async () => {
    await db.disconnect();
  });

  async function seedFoundryCard(remainingGifts = 1) {
    const card = await catalog.createProfileCard(
      {
        title: "ML Roana",
        description: "Foundry-ready Profile Card",
        priceUsdCents: 1800,
        priceVnd: 280000,
        tagIds: [],
        newTagNames: [],
      },
      await makePng(),
    );
    const holder = await inventory.createHolderAccount({
      gameServer: "Foundry",
      inGameName: "FoundryHolderMain",
    });
    const instance = await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: holder.id,
      remainingGifts,
    });
    return { card, holder, instance };
  }

  it("creates DISCORD Manual Order in Pending Payment, blocks competing website checkout, extends TTL, confirms Paid, snapshots negotiated price, and hands off to fulfillment/refund", async () => {
    const { card, instance } = await seedFoundryCard(2);

    // Seller creates a 2-copy DISCORD Manual Order on Foundry at negotiated $14.50 (1450 cents)
    const manual = await manualOrders.createManualOrder({
      salesChannel: "DISCORD",
      buyerName: "Alex Chen",
      buyerDiscordId: "alexchen#0420",
      profileCardId: card.id,
      gameServer: "Foundry",
      buyerIgns: ["AlexFoundry1", "AlexFoundry2"],
      unitPrice: 1450,
      currency: "USD",
      paymentMethod: "PayPal",
      notes: "Negotiated bundle price via Discord DM",
    });

    // Always starts in PENDING_PAYMENT (never auto-marked PAID!)
    expect(manual.status).toBe("PENDING_PAYMENT");
    expect(manual.salesChannel).toBe("DISCORD");
    expect(manual.buyerName).toBe("Alex Chen");
    expect(manual.buyerDiscordId).toBe("alexchen#0420");
    expect(manual.currency).toBe("USD");
    expect(manual.totalAmount).toBe(2900);
    expect(manual.paymentMethod).toBe("PayPal");
    expect(manual.items).toHaveLength(2);
    expect(manual.items[0]?.status).toBe("PENDING_PAYMENT");
    expect(manual.items[0]?.unitPrice).toBe(1450);

    // Competing website guest checkout is blocked while reserved!
    await expect(
      orders.createWebsiteGuestOrder({
        email: "competing@example.com",
        items: [
          {
            profileCardId: card.id,
            gameServer: "Foundry",
            buyerIgn: "LateGuest",
          },
        ],
      }),
    ).rejects.toMatchObject({
      name: "OrderError",
      code: "OUT_OF_STOCK",
    });

    // Live public Foundry stock is 0 while reserved
    const liveWhileReserved = await catalog.getPublicProfileCardBySlug(
      card.slug,
    );
    expect(liveWhileReserved?.serverStock.Foundry).toBe(0);

    // Seller edits catalog price later -> negotiated snapshot MUST stay immutable!
    await catalog.updateProfileCard(card.id, {
      title: "ML Roana",
      description: "Updated price",
      priceUsdCents: 2500,
      priceVnd: 400000,
      tagIds: [],
      newTagNames: [],
    });

    // Seller extends reservation by +30 minutes (total 45m)
    const extended = await manualOrders.extendManualOrderReservation(
      manual.id,
      { additionalMinutes: 30 },
    );
    expect(extended.expiresAt.getTime()).toBe(
      manual.expiresAt.getTime() + 30 * 60 * 1000,
    );

    // Advance FakeClock by 20m (> original 15m, < extended 45m): still PENDING_PAYMENT!
    clock.advanceByMs(20 * 60 * 1000);
    const stillPending = await orders.getSellerOrderById(manual.id);
    expect(stillPending?.status).toBe("PENDING_PAYMENT");

    // Seller explicitly confirms Paid -> reservations SOLD, remainingGifts 2 -> 0, items WAITING_FOR_GIFT
    const paid = await manualOrders.confirmManualOrderPaid(manual.id);
    expect(paid.status).toBe("PAID");
    expect(paid.totalAmount).toBe(2900);
    expect(paid.items[0]?.unitPrice).toBe(1450);
    expect(paid.items[0]?.status).toBe("WAITING_FOR_GIFT");
    expect(paid.items[1]?.status).toBe("WAITING_FOR_GIFT");

    const dbInst = await db.prisma.cardInstance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    expect(dbInst.remainingGifts).toBe(0);

    // Seamless handoff into Ticket #9 fulfillment + Refund Record workflow!
    const afterGift = await fulfillment.transitionOrderItemStatus(
      manual.id,
      paid.items[0]!.id,
      { status: "GIFTED" },
    );
    expect(afterGift.status).toBe("PARTIALLY_FULFILLED");

    const { order: afterRefund, refundRecord } =
      await fulfillment.processRefund(manual.id, {
        orderItemId: paid.items[1]!.id,
        refundTransactionRef: "PAYPAL-REF-001",
        reason: "Refunded second copy",
      });
    expect(afterRefund.status).toBe("PARTIALLY_REFUNDED");
    expect(refundRecord.amount).toBe(1450);
    expect(refundRecord.currency).toBe("USD");
    expect(refundRecord.stockRestored).toBe(true);
    expect(refundRecord.restoredCopies).toBe(1);
  });

  it("releases stock on unpaid Manual Order expiry (Clock) and on immediate Seller cancellation", async () => {
    const { card } = await seedFoundryCard(1);

    // 1. Create OTHER Manual Order and cancel immediately -> stock returns to 1
    const order1 = await manualOrders.createManualOrder({
      salesChannel: "OTHER",
      buyerName: "Chris",
      buyerDiscordId: "chris_fb",
      profileCardId: card.id,
      gameServer: "Foundry",
      buyerIgns: ["ChrisIGN"],
      unitPrice: 280000,
      currency: "VND",
      paymentMethod: "Bank Transfer",
      notes: "",
    });
    expect(
      (await catalog.getPublicProfileCardBySlug(card.slug))?.serverStock.Foundry,
    ).toBe(0);

    const cancelled = await manualOrders.cancelManualOrder(order1.id);
    expect(cancelled.status).toBe("CANCELLED");
    expect(
      (await catalog.getPublicProfileCardBySlug(card.slug))?.serverStock.Foundry,
    ).toBe(1);

    // 2. Create second Manual Order and let 15-minute TTL expire via FakeClock -> stock returns to 1
    const order2 = await manualOrders.createManualOrder({
      salesChannel: "DISCORD",
      buyerName: "Dana",
      buyerDiscordId: "dana#99",
      profileCardId: card.id,
      gameServer: "Foundry",
      buyerIgns: ["DanaIGN"],
      unitPrice: 1800,
      currency: "USD",
      paymentMethod: "Wise",
      notes: "",
    });
    expect(
      (await catalog.getPublicProfileCardBySlug(card.slug))?.serverStock.Foundry,
    ).toBe(0);

    clock.advanceByMs(16 * 60 * 1000);
    const expired = await orders.getSellerOrderById(order2.id);
    expect(expired?.status).toBe("EXPIRED");
    expect(
      (await catalog.getPublicProfileCardBySlug(card.slug))?.serverStock.Foundry,
    ).toBe(1);

    // Confirming Paid after expiry must be rejected (ORDER_NOT_PENDING_PAYMENT)
    await expect(
      manualOrders.confirmManualOrderPaid(order2.id),
    ).rejects.toMatchObject({
      name: "OrderError",
      code: "ORDER_NOT_PENDING_PAYMENT",
    });

    // 3. Concurrent contention for the final copy (Manual Order vs Website Guest Checkout) -> exactly 1 succeeds
    const outcomes = await Promise.allSettled([
      manualOrders.createManualOrder({
        salesChannel: "DISCORD",
        buyerName: "Racer Manual",
        buyerDiscordId: "racer#1",
        profileCardId: card.id,
        gameServer: "Foundry",
        buyerIgns: ["RacerManualIGN"],
        unitPrice: 1500,
        currency: "EUR",
        paymentMethod: "Wise",
        notes: "",
      }),
      orders.createWebsiteGuestOrder({
        email: "racer.web@example.com",
        items: [
          {
            profileCardId: card.id,
            gameServer: "Foundry",
            buyerIgn: "RacerWebIGN",
          },
        ],
      }),
    ]);

    const fulfilled = outcomes.filter((r) => r.status === "fulfilled");
    const rejected = outcomes.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({
      name: "OrderError",
      code: "OUT_OF_STOCK",
    });
  });
});
