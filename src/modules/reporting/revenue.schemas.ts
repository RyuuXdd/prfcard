import { z } from "zod";
import type { OrderItemStatus, SalesChannel } from "@/generated/prisma/client";

export const revenueSalesChannelFilterSchema = z
  .enum(["ALL", "WEBSITE", "DISCORD", "OTHER"])
  .default("ALL");

export type RevenueSalesChannelFilter = z.infer<
  typeof revenueSalesChannelFilterSchema
>;

const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function parseDateBound(raw: string, bound: "start" | "end"): Date {
  const trimmed = raw.trim();
  if (DATE_ONLY_PATTERN.test(trimmed)) {
    return new Date(
      bound === "start"
        ? `${trimmed}T00:00:00.000Z`
        : `${trimmed}T23:59:59.999Z`,
    );
  }
  return new Date(trimmed);
}

const optionalDateStringSchema = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined));

export const revenueReportQuerySchema = z
  .object({
    from: optionalDateStringSchema,
    to: optionalDateStringSchema,
    salesChannel: revenueSalesChannelFilterSchema.optional().default("ALL"),
  })
  .transform((val, ctx) => {
    let fromDate: Date | null = null;
    let toDate: Date | null = null;

    if (val.from) {
      const parsed = parseDateBound(val.from, "start");
      if (Number.isNaN(parsed.getTime())) {
        ctx.addIssue({
          code: "custom",
          path: ["from"],
          message: "Invalid 'from' date format (expected YYYY-MM-DD or ISO-8601)",
        });
        return z.NEVER;
      }
      fromDate = parsed;
    }

    if (val.to) {
      const parsed = parseDateBound(val.to, "end");
      if (Number.isNaN(parsed.getTime())) {
        ctx.addIssue({
          code: "custom",
          path: ["to"],
          message: "Invalid 'to' date format (expected YYYY-MM-DD or ISO-8601)",
        });
        return z.NEVER;
      }
      toDate = parsed;
    }

    if (fromDate && toDate && fromDate.getTime() > toDate.getTime()) {
      ctx.addIssue({
        code: "custom",
        path: ["to"],
        message: "'to' date must be on or after 'from' date",
      });
      return z.NEVER;
    }

    return {
      from: fromDate,
      to: toDate,
      salesChannel: val.salesChannel,
    };
  });

export type RevenueReportQueryInput = z.input<typeof revenueReportQuerySchema>;

export interface RevenueOrderInputRow {
  salesChannel: SalesChannel;
  currency: string;
  totalAmount: number;
  items: Array<{ status: OrderItemStatus }>;
}

export interface RevenueRefundInputRow {
  salesChannel: SalesChannel;
  currency: string;
  amount: number;
}

export interface CurrencyRevenueSummary {
  currency: string;
  grossAmount: number;
  refundedAmount: number;
  netAmount: number;
  paidOrderCount: number;
  paidItemCount: number;
  giftedItemCount: number;
  refundedItemCount: number;
}

export interface ChannelCurrencyRevenueRow extends CurrencyRevenueSummary {
  salesChannel: SalesChannel;
}

export interface RevenueReportTotals {
  paidOrderCount: number;
  paidItemCount: number;
  giftedItemCount: number;
  refundedItemCount: number;
  refundRecordCount: number;
}

export interface RevenueAggregationResult {
  totals: RevenueReportTotals;
  byCurrency: CurrencyRevenueSummary[];
  byChannelAndCurrency: ChannelCurrencyRevenueRow[];
}

const CHANNEL_SORT_ORDER: Record<SalesChannel, number> = {
  WEBSITE: 0,
  DISCORD: 1,
  OTHER: 2,
};

function createEmptyCurrencyBucket(currency: string): CurrencyRevenueSummary {
  return {
    currency,
    grossAmount: 0,
    refundedAmount: 0,
    netAmount: 0,
    paidOrderCount: 0,
    paidItemCount: 0,
    giftedItemCount: 0,
    refundedItemCount: 0,
  };
}

export function aggregateRevenueReport(
  paidOrders: RevenueOrderInputRow[],
  paidOrderRefunds: RevenueRefundInputRow[],
): RevenueAggregationResult {
  const currencyMap = new Map<string, CurrencyRevenueSummary>();
  const channelCurrencyMap = new Map<string, ChannelCurrencyRevenueRow>();

  const totals: RevenueReportTotals = {
    paidOrderCount: 0,
    paidItemCount: 0,
    giftedItemCount: 0,
    refundedItemCount: 0,
    refundRecordCount: paidOrderRefunds.length,
  };

  const getCurrencyBucket = (currency: string): CurrencyRevenueSummary => {
    const code = currency.trim().toUpperCase();
    let bucket = currencyMap.get(code);
    if (!bucket) {
      bucket = createEmptyCurrencyBucket(code);
      currencyMap.set(code, bucket);
    }
    return bucket;
  };

  const getChannelCurrencyBucket = (
    salesChannel: SalesChannel,
    currency: string,
  ): ChannelCurrencyRevenueRow => {
    const code = currency.trim().toUpperCase();
    const key = `${salesChannel}::${code}`;
    let bucket = channelCurrencyMap.get(key);
    if (!bucket) {
      bucket = {
        salesChannel,
        ...createEmptyCurrencyBucket(code),
      };
      channelCurrencyMap.set(key, bucket);
    }
    return bucket;
  };

  for (const order of paidOrders) {
    const itemCount = order.items.length;
    const giftedCount = order.items.filter((i) => i.status === "GIFTED").length;
    const refundedCount = order.items.filter(
      (i) => i.status === "REFUNDED",
    ).length;

    totals.paidOrderCount += 1;
    totals.paidItemCount += itemCount;
    totals.giftedItemCount += giftedCount;
    totals.refundedItemCount += refundedCount;

    const currBucket = getCurrencyBucket(order.currency);
    currBucket.grossAmount += order.totalAmount;
    currBucket.paidOrderCount += 1;
    currBucket.paidItemCount += itemCount;
    currBucket.giftedItemCount += giftedCount;
    currBucket.refundedItemCount += refundedCount;

    const chanBucket = getChannelCurrencyBucket(
      order.salesChannel,
      order.currency,
    );
    chanBucket.grossAmount += order.totalAmount;
    chanBucket.paidOrderCount += 1;
    chanBucket.paidItemCount += itemCount;
    chanBucket.giftedItemCount += giftedCount;
    chanBucket.refundedItemCount += refundedCount;
  }

  for (const refund of paidOrderRefunds) {
    const currBucket = getCurrencyBucket(refund.currency);
    currBucket.refundedAmount += refund.amount;

    const chanBucket = getChannelCurrencyBucket(
      refund.salesChannel,
      refund.currency,
    );
    chanBucket.refundedAmount += refund.amount;
  }

  const byCurrency = [...currencyMap.values()]
    .map((bucket) => ({
      ...bucket,
      netAmount: bucket.grossAmount - bucket.refundedAmount,
    }))
    .sort((a, b) => a.currency.localeCompare(b.currency));

  const byChannelAndCurrency = [...channelCurrencyMap.values()]
    .map((bucket) => ({
      ...bucket,
      netAmount: bucket.grossAmount - bucket.refundedAmount,
    }))
    .sort((a, b) => {
      const channelDiff =
        CHANNEL_SORT_ORDER[a.salesChannel] - CHANNEL_SORT_ORDER[b.salesChannel];
      if (channelDiff !== 0) {
        return channelDiff;
      }
      return a.currency.localeCompare(b.currency);
    });

  return {
    totals,
    byCurrency,
    byChannelAndCurrency,
  };
}
