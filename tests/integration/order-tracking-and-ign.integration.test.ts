import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CatalogService } from "@/modules/catalog/catalog.service";
import { WatermarkService } from "@/modules/catalog/watermark.service";
import { InventoryService } from "@/modules/inventory/inventory.service";
import { OrderService } from "@/modules/orders/order.service";
import { PaymentService } from "@/modules/payments/payment.service";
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
      background: { r: 28, g: 38, b: 84, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("Guest Order Tracking, Post-Payment Holder Account Reveal & Self-Service Buyer IGN Editing (real PostgreSQL)", () => {
  let db: ReturnType<typeof createTestDb>;
  let clock: FakeClock;
  let catalog: CatalogService;
  let inventory: InventoryService;
  let orders: OrderService;
  let payments: PaymentService;

  beforeAll(async () => {
    db = createTestDb();
  });

  beforeEach(async () => {
    await resetStorefrontTables(db.prisma);

    clock = new FakeClock(new Date("2026-12-08T09:00:00.000Z"));
    catalog = new CatalogService(
      db.prisma,
      new InMemoryStorageFake("/api/media"),
      new WatermarkService(),
      clock,
    );
    inventory = new InventoryService(db.prisma, clock);
    orders = new OrderService(db.prisma, clock, new InMemoryEmailFake(clock), {
      publicBaseUrl: "http://localhost:3000",
      vietqr: {
        bankId: "MB",
        accountNo: "0123456789",
        accountName: "PRFCARD SELLER",
      },
    });
    payments = new PaymentService(db.prisma, clock, orders);
  });

  afterAll(async () => {
    await db.disconnect();
  });

  async function seedTwoHoldersOnAsia() {
    const card = await catalog.createProfileCard(
      {
        title: "ML Politis",
        description: "Pre-made Epic Seven Profile Card",
        priceUsdCents: 1800,
        priceVnd: 280000,
        tagIds: [],
        newTagNames: [],
      },
      await makePng(),
    );
    const holder1 = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "SecretAsiaHolderAlpha",
    });
    const holder2 = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "SecretAsiaHolderBeta",
    });
    await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: holder1.id,
      remainingGifts: 1,
    });
    await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: holder2.id,
      remainingGifts: 1,
    });
    return { card, holder1, holder2 };
  }

  it("supports Guest lookup by Email + Order Code and rejects mismatched email or invalid tokens", async () => {
    const { card } = await seedTwoHoldersOnAsia();

    const created = await orders.createWebsiteGuestOrder({
      email: "guest.track@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "GuestOne" },
      ],
    });

    // Valid lookup (case-insensitive email & order code)
    const found = await orders.lookupOrderByEmailAndCode({
      email: "  GUEST.TRACK@EXAMPLE.COM ",
      orderCode: created.orderCode.toLowerCase(),
    });
    expect(found?.id).toBe(created.id);
    expect(found?.trackingToken).toBe(created.trackingToken);
    expect(found?.events[0]?.eventType).toBe("ORDER_CREATED");

    // Wrong email must return null
    const wrongEmail = await orders.lookupOrderByEmailAndCode({
      email: "intruder@example.com",
      orderCode: created.orderCode,
    });
    expect(wrongEmail).toBeNull();

    // Unknown order code must return null
    const wrongCode = await orders.lookupOrderByEmailAndCode({
      email: "guest.track@example.com",
      orderCode: "PRF-261208-000000",
    });
    expect(wrongCode).toBeNull();

    // Invalid tracking token returns null
    expect(await orders.getOrderByTrackingToken("short")).toBeNull();
    expect(
      await orders.getOrderByTrackingToken("a".repeat(48)),
    ).toBeNull();
  });

  it("hides Holder Account IGNs across Pending Payment, Expired, Cancelled, and Payment Review, and reveals them immediately once Paid", async () => {
    const { card, holder1, holder2 } = await seedTwoHoldersOnAsia();

    // Order 1: Pending Payment -> Paid (spans both holders on Asia!)
    const order = await orders.createWebsiteGuestOrder({
      email: "reveal@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "RevealIGN1" },
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "RevealIGN2" },
      ],
    });

    // Strictly hidden while Pending Payment
    expect(order.holderAccountsRevealed).toBe(false);
    expect(order.items.every((item) => item.holderAccountIgn === null)).toBe(
      true,
    );
    expect(JSON.stringify(order)).not.toContain(holder1.inGameName);
    expect(JSON.stringify(order)).not.toContain(holder2.inGameName);

    // Flagged for Payment Review (underpayment) -> STILL strictly hidden!
    await payments.processVietQrWebhook({
      transactionId: "FT-TRACK-UNDER-001",
      amountVnd: 100000,
      transferContent: order.orderCode,
      transactionDate: clock.now().toISOString(),
    });
    const inReview = await orders.getOrderByTrackingToken(order.trackingToken);
    expect(inReview?.status).toBe("PAYMENT_REVIEW");
    expect(inReview?.holderAccountsRevealed).toBe(false);
    expect(JSON.stringify(inReview)).not.toContain(holder1.inGameName);
    expect(JSON.stringify(inReview)).not.toContain(holder2.inGameName);

    // Seller approves Payment Review -> Paid -> BOTH Holder Account IGNs revealed immediately!
    clock.advanceByMs(2 * 60 * 1000);
    await payments.approvePaymentReviewOrder(order.id);

    const paid = await orders.getOrderByTrackingToken(order.trackingToken);
    expect(paid?.status).toBe("PAID");
    expect(paid?.holderAccountsRevealed).toBe(true);
    const revealedIgns = paid?.items.map((item) => item.holderAccountIgn).sort();
    expect(revealedIgns).toEqual(
      [holder1.inGameName, holder2.inGameName].sort(),
    );

    // Also verify Expired and Cancelled orders never reveal Holder IGNs
    const card2 = await catalog.createProfileCard(
      {
        title: "ML Celine",
        description: "",
        priceUsdCents: 1000,
        priceVnd: 200000,
        tagIds: [],
        newTagNames: [],
      },
      await makePng(),
    );
    await inventory.upsertCardInstance({
      profileCardId: card2.id,
      holderAccountId: holder1.id,
      remainingGifts: 2,
    });

    const expOrder = await orders.createWebsiteGuestOrder({
      email: "exp@example.com",
      items: [
        { profileCardId: card2.id, gameServer: "Asia", buyerIgn: "ExpIGN" },
      ],
    });
    const cancelOrder = await orders.createWebsiteGuestOrder({
      email: "cancel@example.com",
      items: [
        { profileCardId: card2.id, gameServer: "Asia", buyerIgn: "CancelIGN" },
      ],
    });

    const cancelled = await orders.cancelUnpaidOrderByTrackingToken(
      cancelOrder.trackingToken,
    );
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.holderAccountsRevealed).toBe(false);
    expect(JSON.stringify(cancelled)).not.toContain(holder1.inGameName);

    clock.advanceByMs(16 * 60 * 1000);
    const expired = await orders.getOrderByTrackingToken(
      expOrder.trackingToken,
    );
    expect(expired?.status).toBe("EXPIRED");
    expect(expired?.holderAccountsRevealed).toBe(false);
    expect(JSON.stringify(expired)).not.toContain(holder1.inGameName);
  });

  it("allows self-service Buyer IGN edits with immutable Clock-stamped history visible to Seller, and blocks edits once Gifted or Refunded", async () => {
    const { card } = await seedTwoHoldersOnAsia();

    const order = await orders.createWebsiteGuestOrder({
      email: "editign@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "OriginalIGN" },
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "SecondIGN" },
      ],
    });

    await payments.processVietQrWebhook({
      transactionId: "FT-EDIT-IGN-001",
      amountVnd: 560000,
      transferContent: order.orderCode,
      transactionDate: clock.now().toISOString(),
    });

    const item1 = order.items[0]!;
    const item2 = order.items[1]!;

    // First edit at T+3m
    clock.advanceByMs(3 * 60 * 1000);
    const edit1Time = clock.now();
    const afterEdit1 = await orders.updateOrderItemBuyerIgnByTrackingToken(
      order.trackingToken,
      item1.id,
      { buyerIgn: "FixedIGN_v1" },
    );
    expect(afterEdit1.items[0]?.buyerIgn).toBe("FixedIGN_v1");
    expect(afterEdit1.items[0]?.ignHistory).toHaveLength(1);
    expect(afterEdit1.items[0]?.ignHistory[0]).toMatchObject({
      previousIgn: "OriginalIGN",
      newIgn: "FixedIGN_v1",
      changedAt: edit1Time,
    });

    // Second edit at T+8m (also verifies XSS sanitization)
    clock.advanceByMs(5 * 60 * 1000);
    const edit2Time = clock.now();
    const afterEdit2 = await orders.updateOrderItemBuyerIgnByTrackingToken(
      order.trackingToken,
      item1.id,
      { buyerIgn: "<b>FixedIGN_v2</b>" },
    );
    expect(afterEdit2.items[0]?.buyerIgn).toBe("FixedIGN_v2");
    expect(afterEdit2.items[0]?.ignHistory).toHaveLength(2);
    expect(afterEdit2.items[0]?.ignHistory[1]).toMatchObject({
      previousIgn: "FixedIGN_v1",
      newIgn: "FixedIGN_v2",
      changedAt: edit2Time,
    });

    // Verify Seller Order detail surfaces the full immutable Buyer IGN change history!
    const sellerOrder = await orders.getSellerOrderById(order.id);
    expect(sellerOrder?.items[0]?.buyerIgn).toBe("FixedIGN_v2");
    expect(sellerOrder?.items[0]?.ignHistory).toHaveLength(2);
    expect(sellerOrder?.items[0]?.ignHistory[0]?.previousIgn).toBe(
      "OriginalIGN",
    );
    expect(sellerOrder?.items[0]?.ignHistory[1]?.newIgn).toBe("FixedIGN_v2");
    expect(
      sellerOrder?.events.filter((e) => e.eventType === "BUYER_IGN_UPDATED"),
    ).toHaveLength(2);

    // Mark item1 GIFTED and item2 REFUNDED -> edits MUST be blocked!
    await db.prisma.orderItem.update({
      where: { id: item1.id },
      data: { status: "GIFTED" },
    });
    await db.prisma.orderItem.update({
      where: { id: item2.id },
      data: { status: "REFUNDED" },
    });

    await expect(
      orders.updateOrderItemBuyerIgnByTrackingToken(
        order.trackingToken,
        item1.id,
        { buyerIgn: "BlockedAfterGift" },
      ),
    ).rejects.toMatchObject({
      name: "OrderError",
      code: "BUYER_IGN_LOCKED",
    });

    await expect(
      orders.updateOrderItemBuyerIgnByTrackingToken(
        order.trackingToken,
        item2.id,
        { buyerIgn: "BlockedAfterRefund" },
      ),
    ).rejects.toMatchObject({
      name: "OrderError",
      code: "BUYER_IGN_LOCKED",
    });

    const lockedView = await orders.getOrderByTrackingToken(
      order.trackingToken,
    );
    expect(lockedView?.items[0]?.canEditBuyerIgn).toBe(false);
    expect(lockedView?.items[1]?.canEditBuyerIgn).toBe(false);
  });
});
