import type { PrismaClient, SalesChannel } from "@/generated/prisma/client";
import type { Clock } from "@/shared/clock/clock";
import {
  aggregateRevenueReport,
  revenueReportQuerySchema,
  type ChannelCurrencyRevenueRow,
  type CurrencyRevenueSummary,
  type RevenueReportQueryInput,
  type RevenueReportTotals,
  type RevenueSalesChannelFilter,
} from "./revenue.schemas";

export interface RevenueReportRecord {
  generatedAt: Date;
  filters: {
    from: Date | null;
    to: Date | null;
    salesChannel: RevenueSalesChannelFilter;
  };
  totals: RevenueReportTotals;
  byCurrency: CurrencyRevenueSummary[];
  byChannelAndCurrency: ChannelCurrencyRevenueRow[];
}

export class RevenueReportingService {
  constructor(
    private readonly prisma: PrismaClient,
    private readonly clock: Clock,
  ) {}

  async getRevenueReport(
    query?: RevenueReportQueryInput,
  ): Promise<RevenueReportRecord> {
    const parsed = revenueReportQuerySchema.parse(query ?? {});

    const channelFilter: SalesChannel | undefined =
      parsed.salesChannel === "ALL" ? undefined : parsed.salesChannel;

    const dateRange =
      parsed.from || parsed.to
        ? {
            ...(parsed.from ? { gte: parsed.from } : {}),
            ...(parsed.to ? { lte: parsed.to } : {}),
          }
        : undefined;

    const [paidOrders, paidOrderRefunds] = await Promise.all([
      this.prisma.order.findMany({
        where: {
          paidAt: dateRange ? { not: null, ...dateRange } : { not: null },
          ...(channelFilter ? { salesChannel: channelFilter } : {}),
        },
        select: {
          salesChannel: true,
          currency: true,
          totalAmount: true,
          items: {
            select: { status: true },
          },
        },
      }),
      this.prisma.refundRecord.findMany({
        where: {
          order: {
            paidAt: { not: null },
            ...(channelFilter ? { salesChannel: channelFilter } : {}),
          },
          ...(dateRange ? { createdAt: dateRange } : {}),
        },
        select: {
          orderItemId: true,
          currency: true,
          amount: true,
          order: {
            select: {
              salesChannel: true,
              items: { select: { status: true } },
              refundRecords: { select: { orderItemId: true } },
            },
          },
        },
      }),
    ]);

    const aggregated = aggregateRevenueReport(
      paidOrders,
      paidOrderRefunds.map((row) => {
        const refundedItemCount =
          row.orderItemId !== null
            ? 1
            : Math.max(
                0,
                row.order.items.filter((i) => i.status === "REFUNDED").length -
                  row.order.refundRecords.filter((r) => r.orderItemId !== null)
                    .length,
              );
        return {
          salesChannel: row.order.salesChannel,
          currency: row.currency,
          amount: row.amount,
          refundedItemCount,
        };
      }),
    );

    return {
      generatedAt: this.clock.now(),
      filters: {
        from: parsed.from,
        to: parsed.to,
        salesChannel: parsed.salesChannel,
      },
      ...aggregated,
    };
  }
}
