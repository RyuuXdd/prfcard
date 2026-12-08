import { z } from "zod";
import type { OrderItemStatus, SalesChannel } from "@/generated/prisma/client";

export const revenueSalesChannelFilterSchema = z.enum([
  "ALL",
  "WEBSITE",
  "DISCORD",
  "OTHER",
]);

export type RevenueSalesChannelFilter = z.infer<
  typeof revenueSalesChannelFilterSchema
>;

const DATE_ONLY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function parseDateBound(raw: string, bound: "start" | "end"): Date | null {
  const trimmed = raw.trim();
  const dateOnlyMatch = DATE_ONLY_PATTERN.exec(trimmed);
  if (dateOnlyMatch) {
    const year = Number(dateOnlyMatch[1]);
    const month = Number(dateOnlyMatch[2]);
    const day = Number(dateOnlyMatch[3]);
    const ms =
      bound === "start"
        ? Date.UTC(year, month - 1, day, 0, 0, 0, 0)
        : Date.UTC(year, month - 1, day, 23, 59, 59, 999);
    const parsed = new Date(ms);
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      return null;
    }
    return parsed;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function parseOptionalDateBound(
  raw: string | undefined,
  field: "from" | "to",
  bound: "start" | "end",
  ctx: z.RefinementCtx,
): Date | null | typeof z.NEVER {
  if (!raw) {
    return null;
  }
  const parsed = parseDateBound(raw, bound);
  if (!parsed) {
    ctx.addIssue({
      code: "custom",
      path: [field],
      message: `Invalid '${field}' date (expected valid YYYY-MM-DD or ISO-8601)`,
    });
    return z.NEVER;
  }
  return parsed;
}

const optionalDateStringSchema = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined));

const salesChannelQueryParamSchema = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val.toUpperCase() : "ALL"))
  .pipe(revenueSalesChannelFilterSchema);

export const revenueReportQuerySchema = z
  .object({
    from: optionalDateStringSchema,
    to: optionalDateStringSchema,
    salesChannel: salesChannelQueryParamSchema,
  })
  .transform((val, ctx) => {
    const fromDate = parseOptionalDateBound(val.from, "from", "start", ctx);
    if (fromDate === z.NEVER) {
      return z.NEVER;
    }
    const toDate = parseOptionalDateBound(val.to, "to", "end", ctx);
    if (toDate === z.NEVER) {
      return z.NEVER;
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
  refundedItemCount?: number;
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

    totals.paidOrderCount += 1;
    totals.paidItemCount += itemCount;
    totals.giftedItemCount += giftedCount;

    const buckets = [
      getCurrencyBucket(order.currency),
      getChannelCurrencyBucket(order.salesChannel, order.currency),
    ];
    for (const bucket of buckets) {
      bucket.grossAmount += order.totalAmount;
      bucket.paidOrderCount += 1;
      bucket.paidItemCount += itemCount;
      bucket.giftedItemCount += giftedCount;
    }
  }

  for (const refund of paidOrderRefunds) {
    const refundedItems = refund.refundedItemCount ?? 1;
    totals.refundedItemCount += refundedItems;

    const buckets = [
      getCurrencyBucket(refund.currency),
      getChannelCurrencyBucket(refund.salesChannel, refund.currency),
    ];
    for (const bucket of buckets) {
      bucket.refundedAmount += refund.amount;
      bucket.refundedItemCount += refundedItems;
    }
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
