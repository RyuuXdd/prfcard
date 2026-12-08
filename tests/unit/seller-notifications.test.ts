import { describe, expect, it, vi } from "vitest";
import {
  DiscordWebhookAdapter,
  getDiscordWebhookUrl,
} from "@/infrastructure/discord/discord-webhook.adapter";
import {
  buildBuyerIgnUpdatedNotification,
  buildOrderPaidNotification,
  buildPaymentReviewNotification,
  listNotificationsQuerySchema,
} from "@/modules/notifications/notification.schemas";

describe("Seller notification schemas & Discord Webhook adapter", () => {
  it("builds structured dual-channel payloads for Order Paid, Payment Review, and Buyer IGN updates", () => {
    const paid = buildOrderPaidNotification(
      {
        orderId: "ord_1",
        orderCode: "PRF-261208-AAAAAA",
        salesChannel: "WEBSITE",
        totalAmount: 250000,
        currency: "VND",
        itemCount: 1,
        paymentMethodLabel: "VietQR",
      },
      "https://prfcard.example/",
    );
    expect(paid.type).toBe("ORDER_PAID");
    expect(paid.title).toContain("PRF-261208-AAAAAA");
    expect(paid.message).toContain("250,000 VND");
    expect(paid.discordPayload.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Seller Link",
          value: "https://prfcard.example/seller?tab=orders&order=PRF-261208-AAAAAA",
        }),
      ]),
    );

    const review = buildPaymentReviewNotification(
      {
        orderId: "ord_2",
        orderCode: "PRF-261208-BBBBBB",
        reason: "AMOUNT_MISMATCH",
        expectedAmountVnd: 250000,
        receivedAmountVnd: 200000,
        uniqueTransactionId: "TX-MISMATCH-1",
      },
      "https://prfcard.example",
    );
    expect(review.type).toBe("ORDER_PAYMENT_REVIEW");
    expect(review.message).toContain("Amount Mismatch");
    expect(review.message).toContain("TX-MISMATCH-1");
    expect(review.discordPayload.fields).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          name: "Seller Link",
          value:
            "https://prfcard.example/seller?tab=paymentReview&order=PRF-261208-BBBBBB",
        }),
      ]),
    );

    const ign = buildBuyerIgnUpdatedNotification(
      {
        orderId: "ord_1",
        orderCode: "PRF-261208-AAAAAA",
        cardTitle: "ML Landy",
        gameServer: "Asia",
        previousIgn: "OldBuyerIGN",
        newIgn: "NewBuyerIGN",
      },
      "https://prfcard.example",
    );
    expect(ign.type).toBe("BUYER_IGN_UPDATED");
    expect(ign.message).toContain("OldBuyerIGN → NewBuyerIGN");
  });

  it("validates notification list query parameters", () => {
    expect(listNotificationsQuerySchema.parse({})).toEqual({
      unreadOnly: false,
      limit: 100,
    });
    expect(
      listNotificationsQuerySchema.parse({ unreadOnly: "true", limit: "25" }),
    ).toEqual({
      unreadOnly: true,
      limit: 25,
    });
    expect(() =>
      listNotificationsQuerySchema.parse({ limit: "0" }),
    ).toThrow();
  });

  it("handles unset Discord webhook URL as a safe no-op and never leaks secret URLs in errors", async () => {
    expect(getDiscordWebhookUrl({ DISCORD_WEBHOOK_URL: "" })).toBeNull();
    expect(getDiscordWebhookUrl({ DISCORD_WEBHOOK_URL: "not-a-url" })).toBeNull();
    expect(
      getDiscordWebhookUrl({
        DISCORD_WEBHOOK_URL: "http://discord.com/api/webhooks/123/abc",
      }),
    ).toBeNull();
    expect(
      getDiscordWebhookUrl({
        DISCORD_WEBHOOK_URL: "https://evil.example/api/webhooks/123/abc",
      }),
    ).toBeNull();
    expect(
      getDiscordWebhookUrl({
        DISCORD_WEBHOOK_URL: "https://discord.com/api/webhooks/123/abc",
      }),
    ).toBe("https://discord.com/api/webhooks/123/abc");

    const fetchNoop = vi.fn<typeof fetch>();
    const noopAdapter = new DiscordWebhookAdapter(() => null, fetchNoop);
    await noopAdapter.sendAlert({
      title: "Test",
      description: "Should not send",
    });
    expect(fetchNoop).not.toHaveBeenCalled();

    const secretUrl =
      "https://discord.com/api/webhooks/1234567890/SUPER_SECRET_TOKEN_XYZ";
    const fetchOk = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(null, { status: 204 }),
    );
    const okAdapter = new DiscordWebhookAdapter(() => secretUrl, fetchOk);
    await okAdapter.sendAlert({
      title: "Order Paid",
      description: "Paid!",
      fields: [{ name: "Order", value: "PRF-261208-AAAAAA", inline: true }],
    });
    expect(fetchOk).toHaveBeenCalledTimes(1);
    expect(fetchOk.mock.calls[0]?.[0]).toBe(secretUrl);

    const fetchFail = vi.fn<typeof fetch>().mockResolvedValue(
      new Response("Internal Error", { status: 503 }),
    );
    const failAdapter = new DiscordWebhookAdapter(() => secretUrl, fetchFail);
    let caughtMessage = "";
    try {
      await failAdapter.sendAlert({ title: "Alert", description: "Body" });
    } catch (err) {
      caughtMessage = err instanceof Error ? err.message : String(err);
    }
    expect(caughtMessage).toContain("HTTP 503");
    expect(caughtMessage).not.toContain("SUPER_SECRET_TOKEN_XYZ");
    expect(caughtMessage).not.toContain("discord.com/api/webhooks");
  });
});
