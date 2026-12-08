"use client";

import * as React from "react";
import { AlertCircle, BarChart3, Filter, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { readApiErrorMessage } from "@/lib/http-client";
import { formatCurrencyAmount } from "@/modules/catalog/catalog.schemas";
import type { RevenueSalesChannelFilter } from "@/modules/reporting/revenue.schemas";
import type { SerializedRevenueReport } from "@/modules/reporting/revenue.serializer";

export interface SellerRevenueDashboardProps {
  initialReport: SerializedRevenueReport;
}

function toUtcDateInputValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function SellerRevenueDashboard({
  initialReport,
}: SellerRevenueDashboardProps) {
  const t = useTranslations("seller.revenue");

  const [report, setReport] =
    React.useState<SerializedRevenueReport>(initialReport);
  const [fromDate, setFromDate] = React.useState(
    initialReport.filters.from ? initialReport.filters.from.slice(0, 10) : "",
  );
  const [toDate, setToDate] = React.useState(
    initialReport.filters.to ? initialReport.filters.to.slice(0, 10) : "",
  );
  const [salesChannel, setSalesChannel] =
    React.useState<RevenueSalesChannelFilter>(
      initialReport.filters.salesChannel,
    );
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    // Keep unfiltered initial view synced when parent refreshes after order/refund changes.
    if (!fromDate && !toDate && salesChannel === "ALL") {
      setReport(initialReport);
    }
  }, [initialReport, fromDate, toDate, salesChannel]);

  const fetchReport = async (params: {
    from: string;
    to: string;
    salesChannel: RevenueSalesChannelFilter;
  }) => {
    setLoading(true);
    setError(null);
    try {
      const search = new URLSearchParams();
      if (params.from) {
        search.set("from", params.from);
      }
      if (params.to) {
        search.set("to", params.to);
      }
      if (params.salesChannel !== "ALL") {
        search.set("salesChannel", params.salesChannel);
      }
      const queryString = search.toString();
      const url = queryString
        ? `/api/seller/revenue?${queryString}`
        : "/api/seller/revenue";

      const response = await fetch(url, { credentials: "include" });
      if (!response.ok) {
        setError(await readApiErrorMessage(response, t("fetchFailed")));
        return;
      }
      const data = (await response.json()) as {
        report: SerializedRevenueReport;
      };
      setReport(data.report);
    } catch {
      setError(t("fetchFailed"));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await fetchReport({ from: fromDate, to: toDate, salesChannel });
  };

  const resetFilters = async () => {
    setFromDate("");
    setToDate("");
    setSalesChannel("ALL");
    await fetchReport({ from: "", to: "", salesChannel: "ALL" });
  };

  const applyPreset = async (days: number | null) => {
    if (days === null) {
      setFromDate("");
      setToDate("");
      await fetchReport({ from: "", to: "", salesChannel });
      return;
    }
    const end = new Date();
    const start = new Date(end.getTime() - (days - 1) * 24 * 60 * 60 * 1000);
    const nextFrom = toUtcDateInputValue(start);
    const nextTo = toUtcDateInputValue(end);
    setFromDate(nextFrom);
    setToDate(nextTo);
    await fetchReport({ from: nextFrom, to: nextTo, salesChannel });
  };

  const channelLabel = (channel: RevenueSalesChannelFilter) =>
    t(`channels.${channel}`);

  return (
    <div className="space-y-6" data-testid="seller-revenue-dashboard">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>{t("title")}</span>
          </CardTitle>
          <CardDescription>{t("subtitle")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            onSubmit={handleSubmit}
            className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4"
            data-testid="revenue-filter-form"
          >
            <div className="space-y-1.5">
              <Label htmlFor="revenue-filter-from">{t("fromLabel")}</Label>
              <Input
                id="revenue-filter-from"
                type="date"
                value={fromDate}
                onChange={(event) => setFromDate(event.target.value)}
                data-testid="revenue-filter-from"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="revenue-filter-to">{t("toLabel")}</Label>
              <Input
                id="revenue-filter-to"
                type="date"
                value={toDate}
                onChange={(event) => setToDate(event.target.value)}
                data-testid="revenue-filter-to"
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="revenue-filter-channel">{t("channelLabel")}</Label>
              <select
                id="revenue-filter-channel"
                value={salesChannel}
                onChange={(event) =>
                  setSalesChannel(
                    event.target.value as RevenueSalesChannelFilter,
                  )
                }
                data-testid="revenue-filter-channel"
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm text-foreground ring-offset-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <option value="ALL">{channelLabel("ALL")}</option>
                <option value="WEBSITE">{channelLabel("WEBSITE")}</option>
                <option value="DISCORD">{channelLabel("DISCORD")}</option>
                <option value="OTHER">{channelLabel("OTHER")}</option>
              </select>
            </div>

            <div className="flex items-end gap-2">
              <Button
                type="submit"
                disabled={loading}
                data-testid="revenue-apply-filters-btn"
                className="flex-1"
              >
                <Filter className="h-4 w-4" aria-hidden="true" />
                <span>{loading ? t("loading") : t("applyFilters")}</span>
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={loading}
                onClick={() => void resetFilters()}
                data-testid="revenue-reset-filters-btn"
                title={t("resetFilters")}
              >
                <RotateCcw className="h-4 w-4" aria-hidden="true" />
                <span className="sr-only">{t("resetFilters")}</span>
              </Button>
            </div>
          </form>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-muted-foreground">{t("presetsLabel")}:</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loading}
              onClick={() => void applyPreset(null)}
              data-testid="revenue-preset-all"
            >
              {t("presetAllTime")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loading}
              onClick={() => void applyPreset(7)}
              data-testid="revenue-preset-7d"
            >
              {t("presetLast7Days")}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={loading}
              onClick={() => void applyPreset(30)}
              data-testid="revenue-preset-30d"
            >
              {t("presetLast30Days")}
            </Button>
          </div>

          {error ? (
            <div
              role="alert"
              data-testid="revenue-error"
              className="flex items-start gap-2.5 rounded-xl border border-destructive/60 bg-destructive/15 px-4 py-3 text-sm text-foreground"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="grid gap-3 rounded-xl border border-border/60 bg-background/40 p-4 sm:grid-cols-2 lg:grid-cols-5">
            <div>
              <p className="text-xs text-muted-foreground">
                {t("paidOrdersLabel")}
              </p>
              <p
                className="text-2xl font-bold text-foreground"
                data-testid="revenue-total-paid-orders"
              >
                {report.totals.paidOrderCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">
                {t("paidItemsLabel")}
              </p>
              <p
                className="text-2xl font-bold text-foreground"
                data-testid="revenue-total-paid-items"
              >
                {report.totals.paidItemCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">
                {t("giftedItemsLabel")}
              </p>
              <p
                className="text-2xl font-bold text-foreground"
                data-testid="revenue-total-gifted-items"
              >
                {report.totals.giftedItemCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">
                {t("refundedItemsLabel")}
              </p>
              <p
                className="text-2xl font-bold text-foreground"
                data-testid="revenue-total-refunded-items"
              >
                {report.totals.refundedItemCount}
              </p>
            </div>
            <div>
              <p className="text-xs text-muted-foreground">
                {t("refundRecordsLabel")}
              </p>
              <p
                className="text-2xl font-bold text-foreground"
                data-testid="revenue-total-refund-records"
              >
                {report.totals.refundRecordCount}
              </p>
            </div>
          </div>

          <p className="text-xs text-muted-foreground">
            {t("currencySeparationNotice")}
          </p>
        </CardContent>
      </Card>

      {report.byCurrency.length === 0 ? (
        <Card data-testid="revenue-empty-state">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            {t("empty")}
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-2">
            {report.byCurrency.map((row) => (
              <Card
                key={row.currency}
                data-testid={`revenue-currency-card-${row.currency}`}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-lg">
                      {t("currencyCardTitle", { currency: row.currency })}
                    </CardTitle>
                    <Badge variant="outline">{row.currency}</Badge>
                  </div>
                  <CardDescription>
                    {t("currencyCardCounts", {
                      orders: row.paidOrderCount,
                      items: row.paidItemCount,
                    })}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-3 gap-3 text-sm">
                    <div className="rounded-lg border border-border/60 bg-background/50 p-3">
                      <p className="text-xs text-muted-foreground">
                        {t("grossLabel")}
                      </p>
                      <p
                        className="mt-1 font-semibold text-foreground"
                        data-testid={`revenue-currency-gross-${row.currency}`}
                      >
                        {formatCurrencyAmount(row.grossAmount, row.currency)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-border/60 bg-background/50 p-3">
                      <p className="text-xs text-muted-foreground">
                        {t("refundedLabel")}
                      </p>
                      <p
                        className="mt-1 font-semibold text-amber-400"
                        data-testid={`revenue-currency-refunded-${row.currency}`}
                      >
                        {formatCurrencyAmount(row.refundedAmount, row.currency)}
                      </p>
                    </div>
                    <div className="rounded-lg border border-primary/40 bg-primary/10 p-3">
                      <p className="text-xs text-muted-foreground">
                        {t("netLabel")}
                      </p>
                      <p
                        className="mt-1 font-bold text-foreground"
                        data-testid={`revenue-currency-net-${row.currency}`}
                      >
                        {formatCurrencyAmount(row.netAmount, row.currency)}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-3 text-xs text-muted-foreground">
                    <span>
                      {t("giftedItemsLabel")}: {row.giftedItemCount}
                    </span>
                    <span>
                      {t("refundedItemsLabel")}: {row.refundedItemCount}
                    </span>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>

          <Card>
            <CardHeader>
              <CardTitle>{t("breakdownTitle")}</CardTitle>
              <CardDescription>{t("breakdownSubtitle")}</CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto">
              <table
                className="w-full text-left text-sm"
                data-testid="revenue-channel-table"
              >
                <thead className="border-b border-border/60 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="py-2 pr-4">{t("colChannel")}</th>
                    <th className="py-2 pr-4">{t("colCurrency")}</th>
                    <th className="py-2 pr-4 text-right">{t("colOrders")}</th>
                    <th className="py-2 pr-4 text-right">{t("colItems")}</th>
                    <th className="py-2 pr-4 text-right">{t("grossLabel")}</th>
                    <th className="py-2 pr-4 text-right">
                      {t("refundedLabel")}
                    </th>
                    <th className="py-2 text-right">{t("netLabel")}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/50">
                  {report.byChannelAndCurrency.map((row) => (
                    <tr
                      key={`${row.salesChannel}-${row.currency}`}
                      data-testid={`revenue-channel-row-${row.salesChannel}-${row.currency}`}
                    >
                      <td className="py-3 pr-4 font-medium">
                        <Badge variant="outline">
                          {channelLabel(row.salesChannel)}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4 font-mono text-xs">
                        {row.currency}
                      </td>
                      <td className="py-3 pr-4 text-right">
                        {row.paidOrderCount}
                      </td>
                      <td className="py-3 pr-4 text-right">
                        {row.paidItemCount}
                      </td>
                      <td
                        className="py-3 pr-4 text-right font-medium"
                        data-testid={`revenue-row-gross-${row.salesChannel}-${row.currency}`}
                      >
                        {formatCurrencyAmount(row.grossAmount, row.currency)}
                      </td>
                      <td
                        className="py-3 pr-4 text-right text-amber-400"
                        data-testid={`revenue-row-refunded-${row.salesChannel}-${row.currency}`}
                      >
                        {formatCurrencyAmount(row.refundedAmount, row.currency)}
                      </td>
                      <td
                        className="py-3 text-right font-bold"
                        data-testid={`revenue-row-net-${row.salesChannel}-${row.currency}`}
                      >
                        {formatCurrencyAmount(row.netAmount, row.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
