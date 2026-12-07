"use client";

import * as React from "react";
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  RotateCcw,
} from "lucide-react";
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
import { formatVnd } from "@/modules/catalog/catalog.schemas";
import type {
  PaymentReviewItemRecord,
  PaymentReviewOrderRecord,
  PaymentTransactionRecord,
} from "@/modules/payments/payment.service";

export interface SerializedPaymentTransaction
  extends Omit<PaymentTransactionRecord, "transactionDate" | "receivedAt"> {
  transactionDate: string;
  receivedAt: string;
}

export interface SerializedPaymentReviewOrder
  extends Omit<
    PaymentReviewOrderRecord,
    | "expiresAt"
    | "paidAt"
    | "createdAt"
    | "paymentReviewResolvedAt"
    | "transactions"
  > {
  expiresAt: string;
  paidAt: string | null;
  createdAt: string;
  paymentReviewResolvedAt: string | null;
  items: PaymentReviewItemRecord[];
  transactions: SerializedPaymentTransaction[];
}

export interface SellerPaymentReviewManagerProps {
  orders: SerializedPaymentReviewOrder[];
  onResolved: () => Promise<void>;
}

function formatDiscrepancyVnd(discrepancy: number): string {
  if (discrepancy === 0) {
    return "0 VND";
  }
  const sign = discrepancy > 0 ? "+" : "-";
  return `${sign}${formatVnd(Math.abs(discrepancy))}`;
}

export function SellerPaymentReviewManager({
  orders,
  onResolved,
}: SellerPaymentReviewManagerProps) {
  const t = useTranslations("seller.paymentReview");
  const [notesByOrderId, setNotesByOrderId] = React.useState<
    Record<string, string>
  >({});
  const [busyOrderId, setBusyOrderId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const pendingOrders = orders.filter(
    (order) => order.status === "PAYMENT_REVIEW",
  );
  const resolvedOrders = orders.filter(
    (order) => order.status !== "PAYMENT_REVIEW",
  );

  const handleAction = async (
    orderId: string,
    action: "approve" | "refund",
  ) => {
    setError(null);
    setBusyOrderId(orderId);
    try {
      const response = await fetch(
        `/api/seller/payment-reviews/${orderId}/${action}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ notes: notesByOrderId[orderId] ?? "" }),
        },
      );

      if (!response.ok) {
        setError(
          await readApiErrorMessage(
            response,
            action === "approve" ? t("approveFailed") : t("refundFailed"),
          ),
        );
        return;
      }

      setNotesByOrderId((prev) => {
        const next = { ...prev };
        delete next[orderId];
        return next;
      });
      await onResolved();
    } catch {
      setError(action === "approve" ? t("approveFailed") : t("refundFailed"));
    } finally {
      setBusyOrderId(null);
    }
  };

  return (
    <div className="space-y-6" data-testid="payment-review-panel">
      <Card>
        <CardHeader>
          <div className="flex items-center gap-2">
            <AlertTriangle
              className="h-5 w-5 text-secondary"
              aria-hidden="true"
            />
            <CardTitle>{t("title")}</CardTitle>
          </div>
          <CardDescription>{t("subtitle")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          {error ? (
            <div
              role="alert"
              data-testid="payment-review-error"
              className="flex items-start gap-2.5 rounded-xl border border-destructive/60 bg-destructive/15 px-4 py-3 text-sm text-foreground"
            >
              <AlertCircle
                className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          ) : null}

          {pendingOrders.length === 0 ? (
            <p
              className="text-sm text-muted-foreground"
              data-testid="payment-review-empty"
            >
              {t("empty")}
            </p>
          ) : (
            <div className="space-y-4">
              {pendingOrders.map((order) => {
                const latestTx = order.transactions[0];
                const isBusy = busyOrderId === order.id;

                return (
                  <div
                    key={order.id}
                    data-testid={`payment-review-order-${order.orderCode}`}
                    className="space-y-4 rounded-xl border border-border/70 bg-background/50 p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-base font-bold text-foreground">
                            {order.orderCode}
                          </span>
                          {order.paymentReviewReason ? (
                            <Badge
                              variant="default"
                              data-testid={`payment-review-reason-${order.orderCode}`}
                            >
                              {t(`reasons.${order.paymentReviewReason}`)}
                            </Badge>
                          ) : null}
                          <Badge
                            variant={
                              order.canApproveWithCurrentStock
                                ? "outline"
                                : "accent"
                            }
                            data-testid={`payment-review-stock-status-${order.orderCode}`}
                          >
                            {order.canApproveWithCurrentStock
                              ? t("stockReady")
                              : t("stockNeedsRefill")}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {order.buyerEmail ?? "—"} · {t("expiresAtLabel")}:{" "}
                          <span className="tabular-nums">
                            {new Date(order.expiresAt).toLocaleString()}
                          </span>
                        </p>
                      </div>

                      <div className="text-right text-sm">
                        <p className="text-muted-foreground">
                          {t("expectedLabel")}:{" "}
                          <strong className="text-foreground tabular-nums">
                            {formatVnd(order.totalAmount)}
                          </strong>
                        </p>
                        <p className="text-muted-foreground">
                          {t("receivedLabel")}:{" "}
                          <strong className="text-foreground tabular-nums">
                            {formatVnd(order.totalReceivedVnd)}
                          </strong>
                        </p>
                        <p
                          className="text-xs font-semibold text-secondary tabular-nums"
                          data-testid={`payment-review-discrepancy-${order.orderCode}`}
                        >
                          {t("discrepancyLabel")}:{" "}
                          {formatDiscrepancyVnd(order.amountDiscrepancyVnd)}
                        </p>
                      </div>
                    </div>

                    {latestTx ? (
                      <div className="rounded-lg border border-border/50 bg-card/50 p-3 text-xs">
                        <p className="font-semibold text-foreground">
                          {t("transactionsTitle")} ({order.transactions.length})
                        </p>
                        <ul className="mt-2 space-y-2 text-muted-foreground">
                          {order.transactions.map((tx) => (
                            <li
                              key={tx.id}
                              className="space-y-1 border-t border-border/30 pt-2 first:border-t-0 first:pt-0"
                            >
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <span className="font-mono text-foreground">
                                  {tx.uniqueTransactionId}
                                </span>
                                <span className="tabular-nums">
                                  {formatVnd(tx.amountVnd)}
                                </span>
                                <span className="tabular-nums">
                                  {t("transactionDateLabel")}:{" "}
                                  {new Date(tx.transactionDate).toLocaleString()}
                                </span>
                              </div>
                              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px]">
                                <span>
                                  {t("memoLabel")}:{" "}
                                  <span className="font-mono text-foreground">
                                    {tx.transferContent}
                                  </span>
                                </span>
                                {tx.bankAccountNo ? (
                                  <span>
                                    {t("bankAccountLabel")}:{" "}
                                    <span className="font-mono text-foreground">
                                      {tx.bankAccountNo}
                                    </span>
                                  </span>
                                ) : null}
                              </div>
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}

                    <div className="space-y-2">
                      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        {t("itemsTitle")}
                      </p>
                      <ul className="divide-y divide-border/40 rounded-lg border border-border/50 bg-card/40 px-3">
                        {order.items.map((item) => (
                          <li
                            key={item.id}
                            className="flex flex-wrap items-center justify-between gap-2 py-2 text-xs"
                          >
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-semibold text-foreground">
                                {item.cardTitleSnapshot}
                              </span>
                              <Badge variant="outline">{item.gameServer}</Badge>
                              <span className="text-muted-foreground">
                                {t("buyerIgnLabel")}:{" "}
                                <strong className="text-foreground">
                                  {item.buyerIgn}
                                </strong>
                              </span>
                            </div>
                            <span className="font-medium text-muted-foreground tabular-nums">
                              {t("availableStockLabel", {
                                count: item.availableServerStock,
                              })}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
                      <div className="space-y-1.5 sm:col-span-6">
                        <Label htmlFor={`review-notes-${order.id}`}>
                          {t("resolutionNotesLabel")}
                        </Label>
                        <Input
                          id={`review-notes-${order.id}`}
                          value={notesByOrderId[order.id] ?? ""}
                          onChange={(event) =>
                            setNotesByOrderId((prev) => ({
                              ...prev,
                              [order.id]: event.target.value,
                            }))
                          }
                          maxLength={300}
                          placeholder={t("resolutionNotesPlaceholder")}
                          data-testid={`payment-review-notes-${order.orderCode}`}
                        />
                      </div>

                      <div className="flex flex-wrap gap-2 sm:col-span-6 sm:justify-end">
                        <Button
                          type="button"
                          disabled={isBusy}
                          data-testid={`approve-review-btn-${order.orderCode}`}
                          onClick={() => void handleAction(order.id, "approve")}
                        >
                          <CheckCircle2
                            className="h-4 w-4"
                            aria-hidden="true"
                          />
                          <span>
                            {isBusy ? t("processing") : t("approvePaidButton")}
                          </span>
                        </Button>

                        <Button
                          type="button"
                          variant="destructive"
                          disabled={isBusy}
                          data-testid={`refund-review-btn-${order.orderCode}`}
                          onClick={() => void handleAction(order.id, "refund")}
                        >
                          <RotateCcw className="h-4 w-4" aria-hidden="true" />
                          <span>{t("routeRefundButton")}</span>
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {resolvedOrders.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">{t("resolvedTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="divide-y divide-border/50 text-sm">
              {resolvedOrders.map((order) => (
                <li
                  key={order.id}
                  data-testid={`resolved-review-order-${order.orderCode}`}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 first:pt-0"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-semibold text-foreground">
                      {order.orderCode}
                    </span>
                    <Badge variant="outline">
                      {order.paymentReviewResolution
                        ? t(`resolutions.${order.paymentReviewResolution}`)
                        : order.status}
                    </Badge>
                    {order.paymentReviewResolutionNotes ? (
                      <span className="text-xs text-muted-foreground">
                        {order.paymentReviewResolutionNotes}
                      </span>
                    ) : null}
                  </div>
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {formatVnd(order.totalReceivedVnd)} /{" "}
                    {formatVnd(order.totalAmount)}
                  </span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
