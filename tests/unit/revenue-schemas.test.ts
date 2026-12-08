import { describe, expect, it } from "vitest";
import { formatUsdCents } from "@/modules/catalog/catalog.schemas";
import {
  aggregateRevenueReport,
  revenueReportQuerySchema,
} from "@/modules/reporting/revenue.schemas";

describe("Multi-currency, multi-channel revenue reporting schemas & aggregation", () => {
  it("parses inclusive date bounds and rejects inverted dates, impossible calendar dates, and invalid sales channels", () => {
    const parsed = revenueReportQuerySchema.parse({
      from: "2026-12-01",
      to: "2026-12-08",
      salesChannel: "discord",
    });

    expect(parsed.from?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(parsed.to?.toISOString()).toBe("2026-12-08T23:59:59.999Z");
    expect(parsed.salesChannel).toBe("DISCORD");

    // Inverted date range
    expect(() =>
      revenueReportQuerySchema.parse({
        from: "2026-12-10",
        to: "2026-12-01",
      }),
    ).toThrow();

    // Impossible calendar date (must NOT silently roll over to 2026-03-02)
    expect(() =>
      revenueReportQuerySchema.parse({
        from: "2026-02-30",
      }),
    ).toThrow();

    // Invalid sales channel
    expect(() =>
      revenueReportQuerySchema.parse({
        salesChannel: "INVALID_CHANNEL",
      }),
    ).toThrow();

    // Negative USD net amounts render sign before dollar symbol
    expect(formatUsdCents(-1500)).toBe("-$15");
    expect(formatUsdCents(-1450)).toBe("-$14.50");
  });

  it("separates VND and USD strictly without conflating currencies and deducts partial/full refunds accurately", () => {
    const report = aggregateRevenueReport(
      [
        {
          salesChannel: "WEBSITE",
          currency: "VND",
          totalAmount: 500000,
          items: [{ status: "GIFTED" }, { status: "REFUNDED" }],
        },
        {
          salesChannel: "DISCORD",
          currency: "USD",
          totalAmount: 2900,
          items: [{ status: "GIFTED" }, { status: "GIFTED" }],
        },
        {
          salesChannel: "OTHER",
          currency: "USD",
          totalAmount: 1500,
          items: [{ status: "REFUNDED" }],
        },
      ],
      [
        { salesChannel: "WEBSITE", currency: "VND", amount: 250000 },
        { salesChannel: "OTHER", currency: "USD", amount: 1500 },
      ],
    );

    expect(report.totals).toEqual({
      paidOrderCount: 3,
      paidItemCount: 5,
      giftedItemCount: 3,
      refundedItemCount: 2,
      refundRecordCount: 2,
    });

    expect(report.byCurrency).toEqual([
      {
        currency: "USD",
        grossAmount: 4400,
        refundedAmount: 1500,
        netAmount: 2900,
        paidOrderCount: 2,
        paidItemCount: 3,
        giftedItemCount: 2,
        refundedItemCount: 1,
      },
      {
        currency: "VND",
        grossAmount: 500000,
        refundedAmount: 250000,
        netAmount: 250000,
        paidOrderCount: 1,
        paidItemCount: 2,
        giftedItemCount: 1,
        refundedItemCount: 1,
      },
    ]);

    expect(report.byChannelAndCurrency).toHaveLength(3);
    expect(report.byChannelAndCurrency[0]?.salesChannel).toBe("WEBSITE");
    expect(report.byChannelAndCurrency[1]?.salesChannel).toBe("DISCORD");
    expect(report.byChannelAndCurrency[2]?.salesChannel).toBe("OTHER");
    expect(report.byChannelAndCurrency[2]?.netAmount).toBe(0);
  });
});
