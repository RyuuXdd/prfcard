import sharp from "sharp";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { CatalogService } from "@/modules/catalog/catalog.service";
import { WatermarkService } from "@/modules/catalog/watermark.service";
import { InventoryService } from "@/modules/inventory/inventory.service";
import {
  NotificationError,
  SellerNotificationService,
} from "@/modules/notifications/notification.service";
import { ManualOrderService } from "@/modules/orders/manual-order.service";
import { OrderService } from "@/modules/orders/order.service";
import { PaymentService } from "@/modules/payments/payment.service";
import { FakeClock } from "@/shared/clock/fake-clock";
import { InMemoryDiscordFake } from "@/shared/ports/discord.port";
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
      background: { r: 22, g: 58, b: 92, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("Dual-Channel Seller Notifications (Discord Webhook + Notification Center) (real PostgreSQL)", () => {
  let db: ReturnType<typeof createTestDb>;
  let clock: FakeClock;
  let discordFake: InMemoryDiscordFake;
  let catalog: CatalogService;
  let inventory: InventoryService;
  let notifications: SellerNotificationService;
  let orders: OrderService;
  let payments: PaymentService;
  let manualOrders: ManualOrderService;

  beforeAll(async () => {
    db = createTestDb();
  });

  beforeEach(async () => {
    await resetStorefrontTables(db.prisma);

    clock = new FakeClock(new Date("2026-12-08T10:00:00.000Z"));
    const emailFake = new InMemoryEmailFake(clock);
    discordFake = new InMemoryDiscordFake(clock);

    catalog = new CatalogService(
      db.prisma,
      new InMemoryStorageFake("/api/media"),
      new WatermarkService(),
      clock,
    );
    inventory = new InventoryService(db.prisma, clock);
    notifications = new SellerNotificationService(
      db.prisma,
      clock,
      discordFake,
      { publicBaseUrl: "http://localhost:3000" },
    );
    orders = new OrderService(
      db.prisma,
      clock,
      emailFake,
      {
        publicBaseUrl: "http://localhost:3000",
        vietqr: {
          bankId: "MB",
          accountNo: "0123456789",
          accountName: "PRFCARD SELLER",
        },
      },
      notifications,
    );
    payments = new PaymentService(db.prisma, clock, orders, notifications);
    manualOrders = new ManualOrderService(
      db.prisma,
      clock,
      orders,
      notifications,
    );
  });

  afterAll(async () => {
    await db.disconnect();
  });

  async function seedAsiaStock(copies = 3) {
    const card = await catalog.createProfileCard(
      {
        title: "ML Bellona Portrait",
        description: "Notification test card",
        priceUsdCents: 1500,
        priceVnd: 250000,
        tagIds: [],
        newTagNames: [],
      },
      await makePng(),
    );
    const holder = await inventory.createHolderAccount({
      gameServer: "Asia",
      inGameName: "NotifyAsiaHolder",
    });
    await inventory.upsertCardInstance({
      profileCardId: card.id,
      holderAccountId: holder.id,
      remainingGifts: copies,
    });
    return { card, holder };
  }

  it("dispatches both Discord Webhook alerts and persisted unread notifications on Order Paid, Payment Review, and Buyer IGN edits (without duplicating retries or no-ops)", async () => {
    const { card } = await seedAsiaStock(3);

    // 1. Trigger ORDER_PAID via VietQR webhook
    const paidOrder = await orders.createWebsiteGuestOrder({
      email: "paidbuyer@example.com",
      items: [
        {
          profileCardId: card.id,
          gameServer: "Asia",
          buyerIgn: "InitialIgnOne",
        },
      ],
    });
    clock.advanceByMs(60_000);
    await payments.processVietQrWebhook({
      transactionId: "TX-NOTIFY-PAID-1",
      amountVnd: 250000,
      transferContent: paidOrder.orderCode,
      transactionDate: clock.now(),
    });
    // Duplicate webhook retry MUST NOT emit a second notification!
    await payments.processVietQrWebhook({
      transactionId: "TX-NOTIFY-PAID-1",
      amountVnd: 250000,
      transferContent: paidOrder.orderCode,
      transactionDate: clock.now(),
    });

    // 2. Trigger BUYER_IGN_UPDATED via self-service Buyer IGN edit
    clock.advanceByMs(60_000);
    await orders.updateOrderItemBuyerIgnByTrackingToken(
      paidOrder.trackingToken,
      paidOrder.items[0]!.id,
      { buyerIgn: "CorrectedIgnOne" },
    );
    // Re-submitting identical IGN (no-op) MUST NOT emit a notification!
    await orders.updateOrderItemBuyerIgnByTrackingToken(
      paidOrder.trackingToken,
      paidOrder.items[0]!.id,
      { buyerIgn: "CorrectedIgnOne" },
    );

    // 3. Trigger ORDER_PAYMENT_REVIEW via underpaid VietQR webhook
    const reviewOrder = await orders.createWebsiteGuestOrder({
      email: "reviewbuyer@example.com",
      items: [
        {
          profileCardId: card.id,
          gameServer: "Asia",
          buyerIgn: "ReviewIgn",
        },
      ],
    });
    clock.advanceByMs(60_000);
    await payments.processVietQrWebhook({
      transactionId: "TX-NOTIFY-REVIEW-1",
      amountVnd: 100000,
      transferContent: reviewOrder.orderCode,
      transactionDate: clock.now(),
    });

    // 4. Trigger ORDER_PAID via Manual Order Paid confirmation
    clock.advanceByMs(60_000);
    const manualOrder = await manualOrders.createManualOrder({
      salesChannel: "DISCORD",
      buyerName: "Discord Buyer",
      buyerDiscordId: "disc#7777",
      profileCardId: card.id,
      gameServer: "Asia",
      buyerIgns: ["ManualIgn"],
      unitPrice: 1400,
      currency: "USD",
      paymentMethod: "PayPal",
    });
    await manualOrders.confirmManualOrderPaid(manualOrder.id);

    // Extra stray transfer on an already-PAID order must NOT emit a misleading Payment Review alert
    await payments.processVietQrWebhook({
      transactionId: "TX-STRAY-AFTER-PAID",
      amountVnd: 250000,
      transferContent: paidOrder.orderCode,
      transactionDate: clock.now(),
    });

    // Verify Discord port received exact 4 structured alerts in chronological order
    expect(discordFake.sentAlerts).toHaveLength(4);
    expect(discordFake.sentAlerts[0]).toEqual({
      title: `Order Paid: ${paidOrder.orderCode}`,
      description: `WEBSITE Order ${paidOrder.orderCode} (250,000 VND, 1 copy) is now Paid via VietQR and ready for In-Game Gift fulfillment.`,
      fields: [
        { name: "Order Code", value: paidOrder.orderCode, inline: true },
        { name: "Sales Channel", value: "WEBSITE", inline: true },
        { name: "Total", value: "250,000 VND", inline: true },
        { name: "Copies", value: "1", inline: true },
        {
          name: "Seller Link",
          value: `http://localhost:3000/seller?tab=orders&order=${paidOrder.orderCode}`,
          inline: false,
        },
      ],
      sentAt: new Date("2026-12-08T10:01:00.000Z"),
    });

    expect(discordFake.sentAlerts[1]).toEqual({
      title: `Buyer IGN Updated: ${paidOrder.orderCode}`,
      description: `Buyer updated IGN on ${paidOrder.orderCode} (ML Bellona Portrait · Asia): InitialIgnOne → CorrectedIgnOne.`,
      fields: [
        { name: "Order Code", value: paidOrder.orderCode, inline: true },
        { name: "Profile Card", value: "ML Bellona Portrait", inline: true },
        { name: "Game Server", value: "Asia", inline: true },
        { name: "Previous IGN", value: "InitialIgnOne", inline: true },
        { name: "New IGN", value: "CorrectedIgnOne", inline: true },
        {
          name: "Seller Link",
          value: `http://localhost:3000/seller?tab=orders&order=${paidOrder.orderCode}`,
          inline: false,
        },
      ],
      sentAt: new Date("2026-12-08T10:02:00.000Z"),
    });

    expect(discordFake.sentAlerts[2]).toEqual({
      title: `Payment Review Required: ${reviewOrder.orderCode}`,
      description: `Order ${reviewOrder.orderCode} entered Payment Review (Amount Mismatch). Expected 250,000 VND, received 100,000 VND (TX: TX-NOTIFY-REVIEW-1).`,
      fields: [
        { name: "Order Code", value: reviewOrder.orderCode, inline: true },
        { name: "Reason", value: "Amount Mismatch", inline: true },
        { name: "Expected", value: "250,000 VND", inline: true },
        { name: "Received", value: "100,000 VND", inline: true },
        { name: "Transaction ID", value: "TX-NOTIFY-REVIEW-1", inline: true },
        {
          name: "Seller Link",
          value: `http://localhost:3000/seller?tab=paymentReview&order=${reviewOrder.orderCode}`,
          inline: false,
        },
      ],
      sentAt: new Date("2026-12-08T10:03:00.000Z"),
    });

    expect(discordFake.sentAlerts[3]).toEqual({
      title: `Order Paid: ${manualOrder.orderCode}`,
      description: `DISCORD Order ${manualOrder.orderCode} ($14, 1 copy) is now Paid via PayPal and ready for In-Game Gift fulfillment.`,
      fields: [
        { name: "Order Code", value: manualOrder.orderCode, inline: true },
        { name: "Sales Channel", value: "DISCORD", inline: true },
        { name: "Total", value: "$14", inline: true },
        { name: "Copies", value: "1", inline: true },
        {
          name: "Seller Link",
          value: `http://localhost:3000/seller?tab=orders&order=${manualOrder.orderCode}`,
          inline: false,
        },
      ],
      sentAt: new Date("2026-12-08T10:04:00.000Z"),
    });

    // Verify persisted Notification Center records (newest first, all unread)
    const feed = await notifications.listNotifications();
    expect(feed.unreadCount).toBe(4);
    expect(feed.notifications).toHaveLength(4);
    expect(feed.notifications.map((n) => n.type)).toEqual([
      "ORDER_PAID",
      "ORDER_PAYMENT_REVIEW",
      "BUYER_IGN_UPDATED",
      "ORDER_PAID",
    ]);
    expect(feed.notifications.every((n) => n.isRead === false)).toBe(true);
  });

  it("isolates Discord Webhook failures so payment confirmation, Payment Review, and Buyer IGN edits never roll back while still persisting in-app notifications", async () => {
    const { card } = await seedAsiaStock(2);

    // Order 1: Discord fails during VietQR payment confirmation
    const order1 = await orders.createWebsiteGuestOrder({
      email: "resilient1@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "ResIgn1" },
      ],
    });
    discordFake.failNextWith(new Error("Discord 503 Service Unavailable"));
    const paidRes = await payments.processVietQrWebhook({
      transactionId: "TX-RESILIENT-PAID",
      amountVnd: 250000,
      transferContent: order1.orderCode,
      transactionDate: clock.now(),
    });
    expect(paidRes.outcome).toBe("PAID_ON_TIME");
    expect(paidRes.orderStatus).toBe("PAID");

    // Order 1: Discord fails during Buyer IGN edit
    discordFake.failNextWith(new Error("Discord request timed out"));
    const updatedOrder1 = await orders.updateOrderItemBuyerIgnByTrackingToken(
      order1.trackingToken,
      order1.items[0]!.id,
      { buyerIgn: "ResIgn1Edited" },
    );
    expect(updatedOrder1.items[0]!.buyerIgn).toBe("ResIgn1Edited");
    expect(updatedOrder1.items[0]!.ignHistory).toHaveLength(1);

    // Order 2: Discord fails during Payment Review transition
    const order2 = await orders.createWebsiteGuestOrder({
      email: "resilient2@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "ResIgn2" },
      ],
    });
    discordFake.failNextWith(new Error("Discord network error"));
    const reviewRes = await payments.processVietQrWebhook({
      transactionId: "TX-RESILIENT-REVIEW",
      amountVnd: 50000,
      transferContent: order2.orderCode,
      transactionDate: clock.now(),
    });
    expect(reviewRes.outcome).toBe("PAYMENT_REVIEW");
    expect(reviewRes.orderStatus).toBe("PAYMENT_REVIEW");

    // Discord received 0 delivered alerts (all 3 failed), YET all 3 in-app notifications were persisted!
    expect(discordFake.sentAlerts).toHaveLength(0);
    const feed = await notifications.listNotifications();
    expect(feed.unreadCount).toBe(3);
    expect(feed.notifications).toHaveLength(3);
    expect(feed.notifications.map((n) => n.type)).toEqual([
      "ORDER_PAYMENT_REVIEW",
      "BUYER_IGN_UPDATED",
      "ORDER_PAID",
    ]);
  });

  it("supports unread counts, unreadOnly filtering, single markAsRead, markAllAsRead, and 404 on unknown notification IDs", async () => {
    const { card } = await seedAsiaStock(2);

    const order = await orders.createWebsiteGuestOrder({
      email: "readstate@example.com",
      items: [
        { profileCardId: card.id, gameServer: "Asia", buyerIgn: "ReadIgn1" },
      ],
    });
    await payments.processVietQrWebhook({
      transactionId: "TX-READ-1",
      amountVnd: 250000,
      transferContent: order.orderCode,
      transactionDate: clock.now(),
    });
    clock.advanceByMs(30_000);
    await orders.updateOrderItemBuyerIgnByTrackingToken(
      order.trackingToken,
      order.items[0]!.id,
      { buyerIgn: "ReadIgn2" },
    );

    const initial = await notifications.listNotifications();
    expect(initial.unreadCount).toBe(2);
    const newestId = initial.notifications[0]!.id;

    // Mark newest read
    clock.advanceByMs(10_000);
    const readTimestamp = clock.now();
    const afterOne = await notifications.markAsRead(newestId);
    expect(afterOne.unreadCount).toBe(1);
    expect(afterOne.notification.isRead).toBe(true);
    expect(afterOne.notification.readAt?.toISOString()).toBe(
      readTimestamp.toISOString(),
    );

    // Filter unreadOnly returns only the remaining unread notification
    const unreadFeed = await notifications.listNotifications({
      unreadOnly: true,
    });
    expect(unreadFeed.unreadCount).toBe(1);
    expect(unreadFeed.notifications).toHaveLength(1);
    expect(unreadFeed.notifications[0]!.id).not.toBe(newestId);

    // Unknown ID rejects with NOTIFICATION_NOT_FOUND
    await expect(
      notifications.markAsRead("nonexistent_id_12345"),
    ).rejects.toThrow(NotificationError);

    // Mark all read clears remaining unread count
    const markAll = await notifications.markAllAsRead();
    expect(markAll).toEqual({ updatedCount: 1, unreadCount: 0 });

    const finalFeed = await notifications.listNotifications();
    expect(finalFeed.unreadCount).toBe(0);
    expect(finalFeed.notifications.every((n) => n.isRead)).toBe(true);
  });
});
