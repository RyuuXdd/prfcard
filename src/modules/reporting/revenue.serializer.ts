import type {
  ChannelCurrencyRevenueRow,
  CurrencyRevenueSummary,
  RevenueReportTotals,
  RevenueSalesChannelFilter,
} from "./revenue.schemas";
import type { RevenueReportRecord } from "./revenue.service";

export interface SerializedRevenueReport {
  generatedAt: string;
  filters: {
    from: string | null;
    to: string | null;
    salesChannel: RevenueSalesChannelFilter;
  };
  totals: RevenueReportTotals;
  byCurrency: CurrencyRevenueSummary[];
  byChannelAndCurrency: ChannelCurrencyRevenueRow[];
}

export function serializeRevenueReport(
  report: RevenueReportRecord,
): SerializedRevenueReport {
  return {
    generatedAt: report.generatedAt.toISOString(),
    filters: {
      from: report.filters.from ? report.filters.from.toISOString() : null,
      to: report.filters.to ? report.filters.to.toISOString() : null,
      salesChannel: report.filters.salesChannel,
    },
    totals: report.totals,
    byCurrency: report.byCurrency,
    byChannelAndCurrency: report.byChannelAndCurrency,
  };
}
