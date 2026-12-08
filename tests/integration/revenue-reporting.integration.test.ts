import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CatalogService } from "@/modules/catalog/catalog.service";
import { WatermarkService } from "@/modules/catalog/watermark.service";
import { FulfillmentService } from "@/modules/fulfillment/fulfillment.service";
import { InventoryService } from "@/modules/inventory/inventory.service";
import { ManualOrderService } from "@/modules/orders/manual-order.service";
import { OrderService } from "@/modules/orders/order.service";
import { PaymentService } from "@/modules/payments/payment.service";
import { RevenueReportingService } from "@/modules/reporting/revenue.service";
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
      background: { r: 42, g: 30, b: 84, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("Multi-Currency, Multi-Channel Revenue Reporting (real PostgreSQL)", () => {
  let db: ReturnType<typeof createTestDb>;
  let clock: FakeClock;
  let catalog: CatalogService;
  let inventory: InventoryService;
  let orders: OrderService;
  let payments: PaymentService;
  let manualOrders: ManualOrderService;
  let fulfillment: FulfillmentService;
  let reporting: RevenueReportingService;

  beforeAll(async () => {
    db = createTestDb();
  });

  beforeEach(async () => {
    await resetStorefrontTables(db.prisma);

    clock = new FakeClock(new Date("2026-12-01T10:00:00.000Z"));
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
    payments = new PaymentService(db.prisma, clock, orders);
    manualOrders = new ManualOrderService(db.prisma, clock, orders);
    fulfillment = new FulfillmentService(
      db.prisma,
      clock,
      emailFake,
      orders,
      { publicBaseUrl: "http://localhost:3000" },
    );
    reporting = new RevenueReportingService(db.prisma, clock);
  });

  afterAll(async () => {
    await db.disconnect();
  });

  it("aggregates WEBSITE/DISCORD/OTHER paid orders strictly separated by currency, deducts full and partial Refund Records, excludes unpaid/expired/cancelled/unpaid-review orders, supports date & channel filters, and stays immutable after catalog price edits and soft-deletes", async () => {
    // Seed 2 Profile Cards + multiple Holder Accounts with enough stock for all scenarios
    const cardA = await catalog.createProfileCard(
      {
        title: "ML Landy Portrait",
        description: "Limited card A",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: [],
      },
      await makePng(),
    );
    const cardB = await catalog.createProfileCard(
      {
        title: "ML Senya Portrait",
        description: "Limited card B",
        priceUsdCents: 2000,
        priceVnd: 320000,
        tagIds: [],
        newTagNames: [],
      },
      await makePng(),
    );

    const asiaHolder1 = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "RevAsiaHolder1",
    });
    const asiaHolder2 = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "RevAsiaHolder2",
    });
    const asiaHolder3 = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "RevAsiaHolder3",
    });
    const foundryHolder = await inventory.createHolderAccount({
      gameServer: "Foundry",
      inGameName: "RevFoundryHolder1",
    });
    const globalHolder = await inventory.createHolderAccount({
      gameServer: "Global",
      inGameName: "RevGlobalHolder1",
    });

    await inventory.upsertCardInstance({
      profileCardId: cardA.id,
      holderAccountId: asiaHolder1.id,
      remainingGifts: 3,
    });
    await inventory.upsertCardInstance({
      profileCardId: cardA.id,
      holderAccountId: asiaHolder2.id,
      remainingGifts: 3,
    });
    await inventory.upsertCardInstance({
      profileCardId: cardA.id,
      holderAccountId: asiaHolder3.id,
      remainingGifts: 3,
    });
    await inventory.upsertCardInstance({
      profileCardId: cardA.id,
      holderAccountId: foundryHolder.id,
      remainingGifts: 3,
    });
    await inventory.upsertCardInstance({
      profileCardId: cardB.id,
      holderAccountId: globalHolder.id,
      remainingGifts: 3,
    });

    // ------------------------------------------------------------------
    // Day 1 (2026-12-01): Paid WEBSITE VietQR order (2 copies = 500,000 VND)
    // Item 1 GIFTED, Item 2 partially refunded (250,000 VND)
    // ------------------------------------------------------------------
    clock.setNow(new Date("2026-12-01T10:00:00.000Z"));
    const webPaidOrder = await orders.createWebsiteGuestOrder({
      email: "webbuyer@example.com",
      items: [
        {
          profileCardId: cardA.id,
          gameServer: "Asia",
          buyerIgn: "WebIgn1",
        },
        {
          profileCardId: cardA.id,
          gameServer: "Asia",
          buyerIgn: "WebIgn2",
        },
      ],
    });
    await payments.processVietQrWebhook({
      transactionId: "TX-WEB-PAID-1",
      amountVnd: 500000,
      transferContent: webPaidOrder.orderCode,
      transactionDate: new Date("2026-12-01T10:05:00.000Z"),
    });
    await fulfillment.transitionOrderItemStatus(
      webPaidOrder.id,
      webPaidOrder.items[0]!.id,
      { status: "GIFTED" },
    );
    // Refund item 2 on Day 2 (2026-12-03) to verify cross-date refund attribution!
    clock.setNow(new Date("2026-12-03T12:00:00.000Z"));
    await fulfillment.processRefund(webPaidOrder.id, {
      orderItemId: webPaidOrder.items[1]!.id,
      refundTransactionRef: "VCB-PARTIAL-01",
      reason: "Buyer cancelled second copy before gift",
    });

    // ------------------------------------------------------------------
    // Day 2 (2026-12-05): Paid DISCORD Manual Order (2 copies @ $14.50 = 2900 cents USD)
    // Both items GIFTED
    // ------------------------------------------------------------------
    clock.setNow(new Date("2026-12-05T14:00:00.000Z"));
    const discordPaid = await manualOrders.createManualOrder({
      salesChannel: "DISCORD",
      buyerName: "Discord Buyer",
      buyerDiscordId: "disc#1001",
      profileCardId: cardA.id,
      gameServer: "Foundry",
      buyerIgns: ["DiscIgn1", "DiscIgn2"],
      unitPrice: 1450,
      currency: "USD",
      paymentMethod: "PayPal",
    });
    await manualOrders.confirmManualOrderPaid(discordPaid.id);
    await fulfillment.transitionOrderItemStatus(
      discordPaid.id,
      discordPaid.items[0]!.id,
      { status: "GIFTED" },
    );
    await fulfillment.transitionOrderItemStatus(
      discordPaid.id,
      discordPaid.items[1]!.id,
      { status: "GIFTED" },
    );

    // ------------------------------------------------------------------
    // Day 3 (2026-12-08): Paid OTHER Manual Order (1 copy @ $20.00 = 2000 cents USD)
    // Fully refunded (2000 cents USD) -> net $0 on OTHER/USD
    // ------------------------------------------------------------------
    clock.setNow(new Date("2026-12-08T09:00:00.000Z"));
    const otherPaid = await manualOrders.createManualOrder({
      salesChannel: "OTHER",
      buyerName: "Facebook Buyer",
      buyerDiscordId: "fb-user-99",
      profileCardId: cardB.id,
      gameServer: "Global",
      buyerIgns: ["OtherIgn1"],
      unitPrice: 2000,
      currency: "USD",
      paymentMethod: "Wise",
    });
    await manualOrders.confirmManualOrderPaid(otherPaid.id);
    await fulfillment.processRefund(otherPaid.id, {
      refundTransactionRef: "WISE-FULL-01",
      reason: "Full refund requested before gift",
    });

    // ------------------------------------------------------------------
    // Non-revenue orders (MUST ALL BE EXCLUDED):
    // 1. PENDING_PAYMENT WEBSITE order
    // 2. CANCELLED WEBSITE order
    // 3. EXPIRED WEBSITE order
    // 4. PAYMENT_REVIEW (underpaid, paidAt = null) routed to refund
    // ------------------------------------------------------------------
    clock.setNow(new Date("2026-12-08T11:00:00.000Z"));
    await orders.createWebsiteGuestOrder({
      email: "pending@example.com",
      items: [
        {
          profileCardId: cardA.id,
          gameServer: "Asia",
          buyerIgn: "PendingIgn",
        },
      ],
    });

    const cancelledOrder = await orders.createWebsiteGuestOrder({
      email: "cancelled@example.com",
      items: [
        {
          profileCardId: cardA.id,
          gameServer: "Asia",
          buyerIgn: "CancelledIgn",
        },
      ],
    });
    await orders.cancelUnpaidOrderByTrackingToken(cancelledOrder.trackingToken);

    const expiredOrder = await orders.createWebsiteGuestOrder({
      email: "expired@example.com",
      items: [
        {
          profileCardId: cardA.id,
          gameServer: "Asia",
          buyerIgn: "ExpiredIgn",
        },
      ],
    });
    // Advance clock 20m to expire it
    clock.setNow(new Date("2026-12-08T11:20:00.000Z"));
    await orders.expireOverdueOrders();
    const expiredDb = await db.prisma.order.findUniqueOrThrow({
      where: { id: expiredOrder.id },
    });
    expect(expiredDb.status).toBe("EXPIRED");

    // PAYMENT_REVIEW underpaid order (paidAt remains null) -> routed to refund
    const reviewOrder = await orders.createWebsiteGuestOrder({
      email: "underpaid@example.com",
      items: [
        {
          profileCardId: cardA.id,
          gameServer: "Asia",
          buyerIgn: "UnderpaidIgn",
        },
      ],
    });
    await payments.processVietQrWebhook({
      transactionId: "TX-UNDERPAID-REVIEW",
      amountVnd: 100000, // underpaid vs 250,000 VND
      transferContent: reviewOrder.orderCode,
      transactionDate: new Date("2026-12-08T11:22:00.000Z"),
    });
    await payments.routePaymentReviewToRefund(reviewOrder.id, {
      notes: "Refunded underpaid transfer",
    });

    // ------------------------------------------------------------------
    // Assertion 1: Full unfiltered report (strictly separated USD & VND)
    // ------------------------------------------------------------------
    const fullReport = await reporting.getRevenueReport();
    expect(fullReport.totals).toEqual({
      paidOrderCount: 3,
      paidItemCount: 5,
      giftedItemCount: 3,
      refundedItemCount: 2,
      refundRecordCount: 2, // excludes the unpaid PAYMENT_REVIEW refund record!
    });

    expect(fullReport.byCurrency).toEqual([
      {
        currency: "USD",
        grossAmount: 4900, // 2900 (DISCORD) + 2000 (OTHER)
        refundedAmount: 2000, // full refund on OTHER
        netAmount: 2900,
        paidOrderCount: 2,
        paidItemCount: 3,
        giftedItemCount: 2,
        refundedItemCount: 1,
      },
      {
        currency: "VND",
        grossAmount: 500000, // WEBSITE 2 copies
        refundedAmount: 250000, // partial 1-copy refund
        netAmount: 250000,
        paidOrderCount: 1,
        paidItemCount: 2,
        giftedItemCount: 1,
        refundedItemCount: 1,
      },
    ]);

    expect(fullReport.byChannelAndCurrency).toEqual([
      {
        salesChannel: "WEBSITE",
        currency: "VND",
        grossAmount: 500000,
        refundedAmount: 250000,
        netAmount: 250000,
        paidOrderCount: 1,
        paidItemCount: 2,
        giftedItemCount: 1,
        refundedItemCount: 1,
      },
      {
        salesChannel: "DISCORD",
        currency: "USD",
        grossAmount: 2900,
        refundedAmount: 0,
        netAmount: 2900,
        paidOrderCount: 1,
        paidItemCount: 2,
        giftedItemCount: 2,
        refundedItemCount: 0,
      },
      {
        salesChannel: "OTHER",
        currency: "USD",
        grossAmount: 2000,
        refundedAmount: 2000,
        netAmount: 0,
        paidOrderCount: 1,
        paidItemCount: 1,
        giftedItemCount: 0,
        refundedItemCount: 1,
      },
    ]);

    // ------------------------------------------------------------------
    // Assertion 2: Sales Channel filtering (DISCORD only, WEBSITE only)
    // ------------------------------------------------------------------
    const discordOnly = await reporting.getRevenueReport({
      salesChannel: "DISCORD",
    });
    expect(discordOnly.byCurrency).toHaveLength(1);
    expect(discordOnly.byCurrency[0]).toMatchObject({
      currency: "USD",
      grossAmount: 2900,
      refundedAmount: 0,
      netAmount: 2900,
      paidOrderCount: 1,
    });

    const websiteOnly = await reporting.getRevenueReport({
      salesChannel: "WEBSITE",
    });
    expect(websiteOnly.byCurrency).toHaveLength(1);
    expect(websiteOnly.byCurrency[0]).toMatchObject({
      currency: "VND",
      grossAmount: 500000,
      refundedAmount: 250000,
      netAmount: 250000,
      paidOrderCount: 1,
    });

    // ------------------------------------------------------------------
    // Assertion 3: Date-range filtering (including cross-date refund & single-ended bounds)
    // - 2026-12-01 only: WEBSITE paid (500k VND), 0 refunds on Dec 1 (refund happened Dec 3)
    // - 2026-12-03 only: 0 paid orders, 1 RefundRecord (250k VND), 1 refundedItemCount, net -250k VND
    // - 2026-12-05 only: DISCORD USD paid (2900 cents)
    // - from=2026-12-05 (single-ended): DISCORD + OTHER USD only
    // - to=2026-12-03 (single-ended): WEBSITE VND paid + partial refund (net 250k VND)
    // ------------------------------------------------------------------
    const dec1Only = await reporting.getRevenueReport({
      from: "2026-12-01",
      to: "2026-12-01",
    });
    expect(dec1Only.totals).toEqual({
      paidOrderCount: 1,
      paidItemCount: 2,
      giftedItemCount: 1,
      refundedItemCount: 0,
      refundRecordCount: 0,
    });
    expect(dec1Only.byCurrency).toEqual([
      {
        currency: "VND",
        grossAmount: 500000,
        refundedAmount: 0,
        netAmount: 500000,
        paidOrderCount: 1,
        paidItemCount: 2,
        giftedItemCount: 1,
        refundedItemCount: 0,
      },
    ]);

    const dec3RefundOnly = await reporting.getRevenueReport({
      from: "2026-12-03",
      to: "2026-12-03",
    });
    expect(dec3RefundOnly.totals).toEqual({
      paidOrderCount: 0,
      paidItemCount: 0,
      giftedItemCount: 0,
      refundedItemCount: 1,
      refundRecordCount: 1,
    });
    expect(dec3RefundOnly.byCurrency).toEqual([
      {
        currency: "VND",
        grossAmount: 0,
        refundedAmount: 250000,
        netAmount: -250000,
        paidOrderCount: 0,
        paidItemCount: 0,
        giftedItemCount: 0,
        refundedItemCount: 1,
      },
    ]);

    const day2Only = await reporting.getRevenueReport({
      from: "2026-12-05",
      to: "2026-12-05",
    });
    expect(day2Only.totals.paidOrderCount).toBe(1);
    expect(day2Only.byCurrency).toEqual([
      {
        currency: "USD",
        grossAmount: 2900,
        refundedAmount: 0,
        netAmount: 2900,
        paidOrderCount: 1,
        paidItemCount: 2,
        giftedItemCount: 2,
        refundedItemCount: 0,
      },
    ]);

    const fromDec5Onward = await reporting.getRevenueReport({
      from: "2026-12-05",
    });
    expect(fromDec5Onward.byCurrency).toHaveLength(1);
    expect(fromDec5Onward.byCurrency[0]).toMatchObject({
      currency: "USD",
      grossAmount: 4900,
      refundedAmount: 2000,
      netAmount: 2900,
      paidOrderCount: 2,
      refundedItemCount: 1,
    });

    const upToDec3 = await reporting.getRevenueReport({
      to: "2026-12-03",
    });
    expect(upToDec3.byCurrency).toHaveLength(1);
    expect(upToDec3.byCurrency[0]).toMatchObject({
      currency: "VND",
      grossAmount: 500000,
      refundedAmount: 250000,
      netAmount: 250000,
      paidOrderCount: 1,
      refundedItemCount: 1,
    });

    // ------------------------------------------------------------------
    // Assertion 4: Immutability across catalog price edits & soft-deletes (archives)
    // ------------------------------------------------------------------
    await catalog.updateProfileCard(cardA.id, {
      title: "ML Landy Portrait (Price Hiked)",
      description: "Updated price",
      priceUsdCents: 9900,
      priceVnd: 999000,
      tagIds: [],
      newTagNames: [],
    });
    await catalog.archiveProfileCard(cardA.id);
    await catalog.archiveProfileCard(cardB.id);
    await inventory.archiveHolderAccount(asiaHolder1.id);
    await inventory.archiveHolderAccount(foundryHolder.id);
    await inventory.archiveHolderAccount(globalHolder.id);

    const afterMutationReport = await reporting.getRevenueReport();
    expect(afterMutationReport.totals).toEqual(fullReport.totals);
    expect(afterMutationReport.byCurrency).toEqual(fullReport.byCurrency);
    expect(afterMutationReport.byChannelAndCurrency).toEqual(
      fullReport.byChannelAndCurrency,
    );
  });
});
