import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CatalogService } from "@/modules/catalog/catalog.service";
import { WatermarkService } from "@/modules/catalog/watermark.service";
import { FulfillmentService } from "@/modules/fulfillment/fulfillment.service";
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
      background: { r: 24, g: 56, b: 92, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("Seller Per-Item Fulfillment, Friend Request Sent Email & Full/Partial Refunds (real PostgreSQL)", () => {
  let db: ReturnType<typeof createTestDb>;
  let clock: FakeClock;
  let emailFake: InMemoryEmailFake;
  let catalog: CatalogService;
  let inventory: InventoryService;
  let orders: OrderService;
  let payments: PaymentService;
  let fulfillment: FulfillmentService;

  beforeAll(async () => {
    db = createTestDb();
  });

  beforeEach(async () => {
    await resetStorefrontTables(db.prisma);

    clock = new FakeClock(new Date("2026-12-08T11:00:00.000Z"));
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
    payments = new PaymentService(db.prisma, clock, orders);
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

  async function seedPaidTwoCopyOrder(
    initialGifts = 2,
    holderIgn = "FulfillHolderAsia",
  ) {
    const card = await catalog.createProfileCard(
      {
        title: `ML Bellona ${holderIgn}`,
        description: "Pre-made Epic Seven card",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: [],
      },
      await makePng(),
    );
    const holder = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: holderIgn,
    });
    const instance = await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: holder.id,
      remainingGifts: initialGifts,
    });
    const order = await orders.createWebsiteGuestOrder({
      email: "fulfillbuyer@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "BuyerCopy1" },
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "BuyerCopy2" },
      ],
    });
    await payments.processVietQrWebhook({
      transactionId: `FT-FULFILL-${order.orderCode}`,
      amountVnd: 500000,
      transferContent: order.orderCode,
      transactionDate: clock.now().toISOString(),
    });
    emailFake.clear();
    return { card, holder, instance, order };
  }

  it("transitions items along Waiting for Gift -> Friend Request Sent (emailing Buyer) -> Gifted and rolls up Partially Fulfilled -> Completed", async () => {
    const { holder, order } = await seedPaidTwoCopyOrder(2);
    const item1 = order.items[0]!;
    const item2 = order.items[1]!;

    // Item 1: WAITING_FOR_GIFT -> FRIEND_REQUEST_SENT triggers automated reminder email
    clock.advanceByMs(2 * 60 * 1000);
    const afterFriendReq = await fulfillment.transitionOrderItemStatus(
      order.id,
      item1.id,
      { status: "FRIEND_REQUEST_SENT" },
    );
    expect(afterFriendReq.status).toBe("PAID");
    expect(afterFriendReq.items[0]?.status).toBe("FRIEND_REQUEST_SENT");
    expect(afterFriendReq.items[1]?.status).toBe("WAITING_FOR_GIFT");

    expect(emailFake.sentMessages).toHaveLength(1);
    expect(emailFake.sentMessages[0]?.to).toBe("fulfillbuyer@example.com");
    expect(emailFake.sentMessages[0]?.subject).toContain(order.orderCode);
    expect(emailFake.sentMessages[0]?.text).toContain(holder.inGameName);
    expect(emailFake.sentMessages[0]?.text).toContain("BuyerCopy1");
    expect(emailFake.sentMessages[0]?.text).toContain(`/orders/${order.trackingToken}`);

    // Item 1: FRIEND_REQUEST_SENT -> GIFTED -> Order rolls up to PARTIALLY_FULFILLED
    clock.advanceByMs(3 * 60 * 1000);
    const afterFirstGift = await fulfillment.transitionOrderItemStatus(
      order.id,
      item1.id,
      { status: "GIFTED" },
    );
    expect(afterFirstGift.status).toBe("PARTIALLY_FULFILLED");
    expect(afterFirstGift.items[0]?.status).toBe("GIFTED");

    // Item 2: direct WAITING_FOR_GIFT -> GIFTED -> Order rolls up to COMPLETED
    clock.advanceByMs(2 * 60 * 1000);
    const afterSecondGift = await fulfillment.transitionOrderItemStatus(
      order.id,
      item2.id,
      { status: "GIFTED" },
    );
    expect(afterSecondGift.status).toBe("COMPLETED");
    expect(afterSecondGift.items[1]?.status).toBe("GIFTED");

    // Tracking timeline shows all fulfillment events chronologically
    const tracking = await orders.getOrderByTrackingToken(order.trackingToken);
    const eventTypes = tracking?.events.map((e) => e.eventType) ?? [];
    expect(eventTypes).toContain("ITEM_FRIEND_REQUEST_SENT");
    expect(eventTypes.filter((t) => t === "ITEM_GIFTED")).toHaveLength(2);
  });

  it("blocks refunding a Gifted item or full-refunding a partially gifted Order, while allowing per-item refund with Refund Record and stock restoration", async () => {
    const { instance, order } = await seedPaidTwoCopyOrder(2);
    const item1 = order.items[0]!;
    const item2 = order.items[1]!;

    // Remaining gifts should be 0 after 2 copies were sold
    const beforeInst = await db.prisma.cardInstance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    expect(beforeInst.remainingGifts).toBe(0);

    // Gift item 1
    await fulfillment.transitionOrderItemStatus(order.id, item1.id, {
      status: "GIFTED",
    });

    // Refunding Gifted item 1 MUST fail with ITEM_ALREADY_GIFTED
    await expect(
      fulfillment.processRefund(order.id, {
        orderItemId: item1.id,
        refundTransactionRef: "REF-BLOCKED-1",
      }),
    ).rejects.toMatchObject({
      name: "FulfillmentError",
      code: "ITEM_ALREADY_GIFTED",
    });

    // Full-order refund while item 1 is Gifted MUST fail with ITEM_ALREADY_GIFTED
    await expect(
      fulfillment.processRefund(order.id, {
        refundTransactionRef: "REF-BLOCKED-FULL",
      }),
    ).rejects.toMatchObject({
      name: "FulfillmentError",
      code: "ITEM_ALREADY_GIFTED",
    });

    // Partial refund on ungifted item 2 succeeds -> PARTIALLY_REFUNDED + RefundRecord + +1 stock restored
    clock.advanceByMs(5 * 60 * 1000);
    const refundTime = clock.now();
    const { order: afterPartialRefund, refundRecord } =
      await fulfillment.processRefund(order.id, {
        orderItemId: item2.id,
        refundTransactionRef: "VCB-PARTIAL-001",
        reason: "Buyer cancelled second copy before gift",
      });

    expect(afterPartialRefund.status).toBe("PARTIALLY_REFUNDED");
    expect(afterPartialRefund.items[0]?.status).toBe("GIFTED");
    expect(afterPartialRefund.items[1]?.status).toBe("REFUNDED");
    expect(refundRecord).toMatchObject({
      orderId: order.id,
      orderItemId: item2.id,
      amount: 250000,
      currency: "VND",
      refundTransactionRef: "VCB-PARTIAL-001",
      stockRestored: true,
      restoredCopies: 1,
      createdAt: refundTime,
    });

    const afterInst = await db.prisma.cardInstance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    expect(afterInst.remainingGifts).toBe(1);

    // Public tracking hides Holder IGN for refunded item 2, keeps it for gifted item 1, and shows Refund Record
    const tracking = await orders.getOrderByTrackingToken(order.trackingToken);
    expect(tracking?.status).toBe("PARTIALLY_REFUNDED");
    expect(tracking?.items[0]?.holderAccountIgn).toBe("FulfillHolderAsia");
    expect(tracking?.items[1]?.holderAccountIgn).toBeNull();
    expect(tracking?.refundRecords).toHaveLength(1);
    expect(tracking?.refundRecords[0]?.refundTransactionRef).toBe(
      "VCB-PARTIAL-001",
    );
    expect("stockRestored" in (tracking?.refundRecords[0] ?? {})).toBe(false);
    expect("restoredCopies" in (tracking?.refundRecords[0] ?? {})).toBe(false);
  });

  it("handles full paid Order refund (capping stock restoration at 3) and Payment Review refund (without restoring unconsumed stock)", async () => {
    // 1. Paid 2-copy Order where Seller already Refilled to 3 before full refund -> stock stays capped at 3 (restoredCopies = 0)
    const { card, instance, order } = await seedPaidTwoCopyOrder(2);
    await inventory.refillCardInstance(instance.id);

    const fullPaidRefund = await fulfillment.processRefund(order.id, {
      refundTransactionRef: "VCB-FULL-CAPPED",
      reason: "Full pre-gift refund after Refill",
    });
    expect(fullPaidRefund.order.status).toBe("REFUNDED");
    expect(fullPaidRefund.refundRecord.amount).toBe(500000);
    expect(fullPaidRefund.refundRecord.stockRestored).toBe(false);
    expect(fullPaidRefund.refundRecord.restoredCopies).toBe(0);

    const instAfterCap = await db.prisma.cardInstance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    expect(instAfterCap.remainingGifts).toBe(3);

    // 2. Payment Review Order (underpayment, stock never consumed) -> Refund Record persists with stockRestored: false
    const reviewOrder = await orders.createWebsiteGuestOrder({
      email: "reviewrefund@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "RevIGN" },
      ],
    });
    await payments.processVietQrWebhook({
      transactionId: "FT-REVIEW-REFUND-1",
      amountVnd: 150000,
      transferContent: reviewOrder.orderCode,
      transactionDate: clock.now().toISOString(),
    });

    const reviewRefund = await fulfillment.processRefund(reviewOrder.id, {
      refundTransactionRef: "VCB-REVIEW-REF-1",
      reason: "Returned underpaid transfer",
    });
    expect(reviewRefund.order.status).toBe("REFUNDED");
    expect(reviewRefund.refundRecord.amount).toBe(150000);
    expect(reviewRefund.refundRecord.stockRestored).toBe(false);
    expect(reviewRefund.refundRecord.restoredCopies).toBe(0);
    expect(reviewRefund.refundRecord.refundTransactionRef).toBe(
      "VCB-REVIEW-REF-1",
    );

    // 3. Archiving Holder Account before refunding ungifted item must NOT report stockRestored: true
    const { holder: archivedHolder, order: archivedHolderOrder } =
      await seedPaidTwoCopyOrder(2, "ArchivedFulfillHolder");
    await inventory.archiveHolderAccount(archivedHolder.id);
    const archivedRefund = await fulfillment.processRefund(
      archivedHolderOrder.id,
      {
        orderItemId: archivedHolderOrder.items[0]!.id,
        refundTransactionRef: "VCB-ARCHIVED-HOLDER",
      },
    );
    expect(archivedRefund.refundRecord.stockRestored).toBe(false);
    expect(archivedRefund.refundRecord.restoredCopies).toBe(0);
  });
});
