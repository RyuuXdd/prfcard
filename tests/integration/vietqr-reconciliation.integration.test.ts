import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { handleVietQrWebhookRequest } from "@/modules/payments/webhook-handler";
import { CatalogService } from "@/modules/catalog/catalog.service";
import { WatermarkService } from "@/modules/catalog/watermark.service";
import { InventoryService } from "@/modules/inventory/inventory.service";
import { OrderService } from "@/modules/orders/order.service";
import { computeVietQrWebhookSignature } from "@/modules/payments/payment.schemas";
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
      background: { r: 30, g: 24, b: 68, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("VietQR webhook reconciliation, idempotency, auto-recovery & Payment Review (real PostgreSQL)", () => {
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

    clock = new FakeClock(new Date("2026-12-08T01:00:00.000Z"));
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

  async function seedCardWithAsiaStock(remainingGifts: number) {
    const card = await catalog.createProfileCard(
      {
        title: "ML Landy",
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
      inGameName: "SecretHolderAsia01",
    });
    const instance = await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: holder.id,
      remainingGifts,
    });
    return { card, holder, instance };
  }

  it("confirms on-time exact payment on Pending Payment order and deduplicates webhook retries idempotently", async () => {
    const { card, instance } = await seedCardWithAsiaStock(2);

    const order = await orders.createWebsiteGuestOrder({
      email: "buyer@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "BuyerOne" },
      ],
    });

    clock.advanceByMs(3 * 60 * 1000);
    const payload = {
      transactionId: "FT-ONTIME-001",
      amountVnd: 250000,
      transferContent: `MBVCB ${order.orderCode} thanh toan`,
      transactionDate: clock.now().toISOString(),
    };

    const first = await payments.processVietQrWebhook(payload);
    expect(first.duplicate).toBe(false);
    expect(first.outcome).toBe("PAID_ON_TIME");
    expect(first.orderStatus).toBe("PAID");

    // Verify DB state: reservation SOLD, remainingGifts 2 -> 1, Order PAID, OrderItem WAITING_FOR_GIFT
    const dbOrder = await db.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { items: true, reservations: true },
    });
    expect(dbOrder.status).toBe("PAID");
    expect(dbOrder.paidAt?.toISOString()).toBe(clock.now().toISOString());
    expect(dbOrder.items[0]?.status).toBe("WAITING_FOR_GIFT");
    expect(dbOrder.reservations[0]?.status).toBe("SOLD");

    const dbInstance = await db.prisma.cardInstance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    expect(dbInstance.remainingGifts).toBe(1);

    // Retry same Unique Transaction ID (including concurrent retries): must be idempotent no-op!
    const [retry1, retry2] = await Promise.all([
      payments.processVietQrWebhook(payload),
      payments.processVietQrWebhook(payload),
    ]);
    expect(retry1.duplicate).toBe(true);
    expect(retry2.duplicate).toBe(true);
    expect(retry1.outcome).toBe("PAID_ON_TIME");

    const dbInstanceAfterRetry = await db.prisma.cardInstance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    expect(dbInstanceAfterRetry.remainingGifts).toBe(1);

    const txCount = await db.prisma.paymentTransaction.count({
      where: { uniqueTransactionId: "FT-ONTIME-001" },
    });
    expect(txCount).toBe(1);
  });

  it("auto-recovers an Expired order when a delayed webhook has transactionDate <= expiresAt, exact amount, and free stock", async () => {
    const { card, instance } = await seedCardWithAsiaStock(1);

    const order = await orders.createWebsiteGuestOrder({
      email: "delayed@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "DelayedIGN" },
      ],
    });

    // Buyer actually paid at T+14m (within the 15-minute window)
    const transferTime = new Date(clock.now().getTime() + 14 * 60 * 1000);

    // Advance clock to T+16m so Order transitions to EXPIRED and releases reservation
    clock.advanceByMs(16 * 60 * 1000);
    const expiredView = await orders.getOrderByTrackingToken(
      order.trackingToken,
    );
    expect(expiredView?.status).toBe("EXPIRED");

    // Delayed bank webhook arrives at T+16m with transactionDate = T+14m <= expiresAt
    const result = await payments.processVietQrWebhook({
      transactionId: "FT-RECOVER-001",
      amountVnd: 250000,
      transferContent: order.orderCode,
      transactionDate: transferTime.toISOString(),
    });

    expect(result.duplicate).toBe(false);
    expect(result.outcome).toBe("AUTO_RECOVERED");
    expect(result.orderStatus).toBe("PAID");

    const dbOrder = await db.prisma.order.findUniqueOrThrow({
      where: { id: order.id },
      include: { items: true, reservations: true },
    });
    expect(dbOrder.status).toBe("PAID");
    expect(dbOrder.items[0]?.status).toBe("WAITING_FOR_GIFT");
    expect(dbOrder.reservations[0]?.status).toBe("SOLD");

    const dbInstance = await db.prisma.cardInstance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    expect(dbInstance.remainingGifts).toBe(0);
  });

  it("routes post-expiry stock conflict to Payment Review without touching competing Buyer stock, and allows Seller to approve after Refill", async () => {
    const { card, instance } = await seedCardWithAsiaStock(1);

    // Buyer A checks out the only copy
    const orderA = await orders.createWebsiteGuestOrder({
      email: "buyera@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "BuyerA" },
      ],
    });
    const buyerATransferTime = new Date(clock.now().getTime() + 14 * 60 * 1000);

    // T+16m: Order A expires, freeing the 1 copy
    clock.advanceByMs(16 * 60 * 1000);

    // Competing Buyer B immediately checks out & pays for that last copy!
    const orderB = await orders.createWebsiteGuestOrder({
      email: "buyerb@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "BuyerB" },
      ],
    });
    const payB = await payments.processVietQrWebhook({
      transactionId: "FT-BUYER-B-001",
      amountVnd: 250000,
      transferContent: orderB.orderCode,
      transactionDate: clock.now().toISOString(),
    });
    expect(payB.outcome).toBe("PAID_ON_TIME");

    // Delayed webhook for Buyer A arrives -> stock is now 0 -> MUST route to PAYMENT_REVIEW (STOCK_CONFLICT)
    const payA = await payments.processVietQrWebhook({
      transactionId: "FT-BUYER-A-CONFLICT",
      amountVnd: 250000,
      transferContent: orderA.orderCode,
      transactionDate: buyerATransferTime.toISOString(),
    });
    expect(payA.outcome).toBe("PAYMENT_REVIEW");
    expect(payA.reviewReason).toBe("STOCK_CONFLICT");
    expect(payA.orderStatus).toBe("PAYMENT_REVIEW");

    // Buyer B's paid order must be untouched
    const dbOrderB = await db.prisma.order.findUniqueOrThrow({
      where: { id: orderB.id },
    });
    expect(dbOrderB.status).toBe("PAID");

    // Seller inspects Payment Review queue: stock is not ready
    const reviewQueue = await payments.listPaymentReviewOrders();
    expect(reviewQueue).toHaveLength(1);
    expect(reviewQueue[0]?.orderCode).toBe(orderA.orderCode);
    expect(reviewQueue[0]?.paymentReviewReason).toBe("STOCK_CONFLICT");
    expect(reviewQueue[0]?.canApproveWithCurrentStock).toBe(false);

    // Seller cannot approve before Refill -> throws OUT_OF_STOCK
    await expect(
      payments.approvePaymentReviewOrder(orderA.id),
    ).rejects.toMatchObject({
      name: "PaymentError",
      code: "OUT_OF_STOCK",
    });

    // Seller performs a Refill (0 -> 3) and then approves Order A -> Paid!
    await inventory.refillCardInstance(instance.id);
    const approved = await payments.approvePaymentReviewOrder(orderA.id, {
      notes: "Approved after Asia Refill",
    });
    expect(approved.status).toBe("PAID");
    expect(approved.paymentReviewResolution).toBe("APPROVED_PAID");
    expect(approved.paymentReviewResolutionNotes).toBe(
      "Approved after Asia Refill",
    );

    const dbInstanceAfter = await db.prisma.cardInstance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    expect(dbInstanceAfter.remainingGifts).toBe(2);
  });

  it("routes late transfers (transactionDate > expiresAt) to Payment Review even when stock is free and allows routing to refund", async () => {
    const { card, instance } = await seedCardWithAsiaStock(2);

    const order = await orders.createWebsiteGuestOrder({
      email: "late@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "LateBuyer" },
      ],
    });

    // Advance clock to T+20m; transfer happened at T+18m (> expiresAt T+15m)
    const lateTransferDate = new Date(clock.now().getTime() + 18 * 60 * 1000);
    clock.advanceByMs(20 * 60 * 1000);

    const result = await payments.processVietQrWebhook({
      transactionId: "FT-LATE-001",
      amountVnd: 250000,
      transferContent: order.orderCode,
      transactionDate: lateTransferDate.toISOString(),
    });

    expect(result.outcome).toBe("PAYMENT_REVIEW");
    expect(result.reviewReason).toBe("LATE_TRANSFER");
    expect(result.orderStatus).toBe("PAYMENT_REVIEW");

    // Stock was NOT consumed
    const dbInstance = await db.prisma.cardInstance.findUniqueOrThrow({
      where: { id: instance.id },
    });
    expect(dbInstance.remainingGifts).toBe(2);

    // Seller routes late transfer to refund
    const refunded = await payments.routePaymentReviewToRefund(order.id, {
      notes: "Manual bank refund queued",
    });
    expect(refunded.status).toBe("REFUNDED");
    expect(refunded.paymentReviewResolution).toBe("ROUTED_TO_REFUND");
  });

  it("routes underpayment and overpayment on Pending Payment orders to Payment Review and releases reservations", async () => {
    const { card } = await seedCardWithAsiaStock(2);

    const underOrder = await orders.createWebsiteGuestOrder({
      email: "under@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "UnderIGN" },
      ],
    });
    const overOrder = await orders.createWebsiteGuestOrder({
      email: "over@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "OverIGN" },
      ],
    });

    const underRes = await payments.processVietQrWebhook({
      transactionId: "FT-UNDER-001",
      amountVnd: 200000,
      transferContent: underOrder.orderCode,
      transactionDate: clock.now().toISOString(),
    });
    expect(underRes.outcome).toBe("PAYMENT_REVIEW");
    expect(underRes.reviewReason).toBe("AMOUNT_MISMATCH");

    const overRes = await payments.processVietQrWebhook({
      transactionId: "FT-OVER-001",
      amountVnd: 300000,
      transferContent: overOrder.orderCode,
      transactionDate: clock.now().toISOString(),
    });
    expect(overRes.outcome).toBe("PAYMENT_REVIEW");
    expect(overRes.reviewReason).toBe("AMOUNT_MISMATCH");

    // Active reservations were released when entering Payment Review
    const liveCard = await catalog.getPublicProfileCardBySlug(card.slug);
    expect(liveCard?.serverStock.Asia).toBe(2);

    const queue = await payments.listPaymentReviewOrders();
    const underReview = queue.find((o) => o.id === underOrder.id);
    const overReview = queue.find((o) => o.id === overOrder.id);
    expect(underReview?.amountDiscrepancyVnd).toBe(-50000);
    expect(overReview?.amountDiscrepancyVnd).toBe(50000);

    // A non-VND order (e.g., USD manual order) must never auto-settle on a VND transfer with equal numeric value
    const usdOrder = await orders.createWebsiteGuestOrder({
      email: "usd@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "UsdIGN" },
      ],
    });
    await db.prisma.order.update({
      where: { id: usdOrder.id },
      data: { currency: "USD", totalAmount: 1500 },
    });
    const usdRes = await payments.processVietQrWebhook({
      transactionId: "FT-USD-GUARD-001",
      amountVnd: 1500,
      transferContent: usdOrder.orderCode,
      transactionDate: clock.now().toISOString(),
    });
    expect(usdRes.outcome).toBe("PAYMENT_REVIEW");
    expect(usdRes.reviewReason).toBe("AMOUNT_MISMATCH");
  });

  it("rejects unauthenticated or invalid-signature HTTP webhooks with 401 and accepts validly signed webhooks", async () => {
    const secret = "integration-vietqr-webhook-secret-32chars";
    const env = { VIETQR_WEBHOOK_SECRET: secret };

    const rawBody = JSON.stringify({
      transactionId: "FT-HTTP-AUTH-001",
      amountVnd: 250000,
      transferContent: "PRF-261208-ZZZZZZ",
      transactionDate: "2026-12-08T01:05:00.000Z",
    });

    // Missing signature -> 401
    const noSigRes = await handleVietQrWebhookRequest(
      new Request("http://localhost:3000/api/webhooks/vietqr", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: rawBody,
      }),
      payments,
      env,
    );
    expect(noSigRes.status).toBe(401);

    // Invalid signature -> 401
    const badSigRes = await handleVietQrWebhookRequest(
      new Request("http://localhost:3000/api/webhooks/vietqr", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-vietqr-signature": "0".repeat(64),
        },
        body: rawBody,
      }),
      payments,
      env,
    );
    expect(badSigRes.status).toBe(401);

    // Valid HMAC-SHA256 signature -> 200 (runs against prfcard_test)
    const validSig = computeVietQrWebhookSignature(rawBody, secret);
    const okRes = await handleVietQrWebhookRequest(
      new Request("http://localhost:3000/api/webhooks/vietqr", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "x-vietqr-signature": validSig,
        },
        body: rawBody,
      }),
      payments,
      env,
    );
    expect(okRes.status).toBe(200);
    const body = (await okRes.json()) as { outcome: string; duplicate: boolean };
    expect(body.duplicate).toBe(false);
    expect(body.outcome).toBe("UNMATCHED");
  });
});
