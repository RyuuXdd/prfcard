"use client";

import * as React from "react";
import {
  AlertCircle,
  CheckCircle2,
  ClipboardList,
  Gift,
  History,
  Receipt,
  RotateCcw,
  UserCheck,
  UserPlus,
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
import { formatUsdCents, formatVnd } from "@/modules/catalog/catalog.schemas";
import type { SerializedSellerOrder } from "@/modules/orders/order.serializer";

export type { SerializedSellerOrder };

function formatOrderCurrency(amount: number, currency: string): string {
  if (currency === "VND") {
    return formatVnd(amount);
  }
  if (currency === "USD") {
    return formatUsdCents(amount);
  }
  return `${amount} ${currency}`;
}

export function SellerOrdersManager({
  orders,
  onOrderChanged,
}: {
  orders: SerializedSellerOrder[];
  onOrderChanged: () => Promise<void>;
}) {
  const t = useTranslations("seller.orders");
  const tOrder = useTranslations("order");

  const [busyKey, setBusyKey] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [refundTarget, setRefundTarget] = React.useState<{
    orderId: string;
    orderItemId?: string;
  } | null>(null);
  const [refundRef, setRefundRef] = React.useState("");
  const [refundReason, setRefundReason] = React.useState("");

  const handleTransition = async (
    orderId: string,
    itemId: string,
    status: "FRIEND_REQUEST_SENT" | "GIFTED",
  ) => {
    setError(null);
    setBusyKey(`${itemId}:${status}`);
    try {
      const response = await fetch(
        `/api/seller/orders/${orderId}/items/${itemId}/fulfill`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({ status }),
        },
      );

      if (!response.ok) {
        setError(await readApiErrorMessage(response, t("fulfillFailed")));
        return;
      }

      await onOrderChanged();
    } catch {
      setError(t("fulfillFailed"));
    } finally {
      setBusyKey(null);
    }
  };

  const handleSubmitRefund = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!refundTarget) {
      return;
    }
    setError(null);
    setBusyKey(`refund:${refundTarget.orderItemId ?? refundTarget.orderId}`);
    try {
      const response = await fetch(
        `/api/seller/orders/${refundTarget.orderId}/refund`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          credentials: "include",
          body: JSON.stringify({
            ...(refundTarget.orderItemId
              ? { orderItemId: refundTarget.orderItemId }
              : {}),
            refundTransactionRef: refundRef,
            reason: refundReason,
          }),
        },
      );

      if (!response.ok) {
        setError(await readApiErrorMessage(response, t("refundFailed")));
        return;
      }

      setRefundTarget(null);
      setRefundRef("");
      setRefundReason("");
      await onOrderChanged();
    } catch {
      setError(t("refundFailed"));
    } finally {
      setBusyKey(null);
    }
  };

  return (
    <Card data-testid="seller-orders-panel">
      <CardHeader>
        <div className="flex items-center gap-2">
          <ClipboardList
            className="h-5 w-5 text-secondary"
            aria-hidden="true"
          />
          <CardTitle>{t("title")}</CardTitle>
        </div>
        <CardDescription>{t("subtitle")}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <div
            role="alert"
            data-testid="seller-orders-error"
            className="flex items-start gap-2.5 rounded-xl border border-destructive/60 bg-destructive/15 px-4 py-3 text-sm text-foreground"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        ) : null}

        {orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          orders.map((order) => {
            const canFulfillOrder =
              order.status === "PAID" ||
              order.status === "PARTIALLY_FULFILLED" ||
              order.status === "PARTIALLY_REFUNDED";
            const hasGiftedItem = order.items.some(
              (item) => item.status === "GIFTED",
            );
            const hasRefundableItem = order.items.some(
              (item) =>
                item.status === "WAITING_FOR_GIFT" ||
                item.status === "FRIEND_REQUEST_SENT",
            );
            const canFullRefund =
              order.status === "PAYMENT_REVIEW" ||
              (canFulfillOrder && !hasGiftedItem && hasRefundableItem);

            const isRefundingThisOrder =
              refundTarget?.orderId === order.id && !refundTarget.orderItemId;

            return (
              <div
                key={order.id}
                data-testid={`seller-order-${order.orderCode}`}
                className="space-y-4 rounded-xl border border-border/70 bg-background/50 p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-base font-bold text-foreground">
                        {order.orderCode}
                      </span>
                      <Badge
                        variant="default"
                        data-testid={`seller-order-status-${order.orderCode}`}
                      >
                        {tOrder(`status.${order.status}`)}
                      </Badge>
                      <Badge variant="outline">{order.salesChannel}</Badge>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {order.buyerEmail ?? "—"} ·{" "}
                      <span className="tabular-nums">
                        {new Date(order.createdAt).toLocaleString()}
                      </span>
                    </p>
                    {order.notes ? (
                      <p className="text-xs text-foreground">
                        {t("notesLabel")}: {order.notes}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-foreground tabular-nums">
                      {formatOrderCurrency(order.totalAmount, order.currency)}
                    </span>
                    {canFullRefund ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        data-testid={`full-refund-btn-${order.orderCode}`}
                        onClick={() => {
                          setError(null);
                          setRefundTarget({ orderId: order.id });
                          setRefundRef("");
                          setRefundReason("");
                        }}
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t("fullRefundButton")}</span>
                      </Button>
                    ) : null}
                  </div>
                </div>

                {isRefundingThisOrder ? (
                  <form
                    onSubmit={handleSubmitRefund}
                    data-testid={`refund-form-${order.orderCode}`}
                    className="grid gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 sm:grid-cols-12 sm:items-end"
                  >
                    <div className="space-y-1 sm:col-span-4">
                      <Label htmlFor={`refund-ref-${order.id}`}>
                        {t("refundRefLabel")}
                      </Label>
                      <Input
                        id={`refund-ref-${order.id}`}
                        required
                        value={refundRef}
                        onChange={(e) => setRefundRef(e.target.value)}
                        placeholder={t("refundRefPlaceholder")}
                        data-testid={`refund-ref-input-${order.orderCode}`}
                      />
                    </div>
                    <div className="space-y-1 sm:col-span-5">
                      <Label htmlFor={`refund-reason-${order.id}`}>
                        {t("refundReasonLabel")}
                      </Label>
                      <Input
                        id={`refund-reason-${order.id}`}
                        value={refundReason}
                        onChange={(e) => setRefundReason(e.target.value)}
                        placeholder={t("refundReasonPlaceholder")}
                        data-testid={`refund-reason-input-${order.orderCode}`}
                      />
                    </div>
                    <div className="flex gap-2 sm:col-span-3 sm:justify-end">
                      <Button
                        type="submit"
                        size="sm"
                        variant="destructive"
                        disabled={busyKey !== null}
                        data-testid={`confirm-refund-btn-${order.orderCode}`}
                      >
                        {t("confirmRefundButton")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setRefundTarget(null)}
                      >
                        {t("cancelButton")}
                      </Button>
                    </div>
                  </form>
                ) : null}

                <ul className="divide-y divide-border/40 rounded-lg border border-border/50 bg-card/40 px-3">
                  {order.items.map((item) => {
                    const isRefundingThisItem =
                      refundTarget?.orderId === order.id &&
                      refundTarget.orderItemId === item.id;
                    const canSendFriendReq =
                      canFulfillOrder && item.status === "WAITING_FOR_GIFT";
                    const canMarkGifted =
                      canFulfillOrder &&
                      (item.status === "WAITING_FOR_GIFT" ||
                        item.status === "FRIEND_REQUEST_SENT");
                    const canRefundItem = canMarkGifted;

                    return (
                      <li
                        key={item.id}
                        data-testid={`seller-order-item-${item.id}`}
                        className="space-y-2.5 py-3 text-xs"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">
                              {item.cardTitleSnapshot}
                            </span>
                            <Badge variant="outline">{item.gameServer}</Badge>
                            <Badge
                              variant={
                                item.status === "GIFTED" ? "default" : "outline"
                              }
                              data-testid={`seller-item-status-${item.id}`}
                            >
                              {tOrder(`itemStatus.${item.status}`)}
                            </Badge>
                          </div>
                          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
                            <UserCheck
                              className="h-3.5 w-3.5 text-secondary"
                              aria-hidden="true"
                            />
                            <span>{t("holderLabel")}:</span>
                            <strong className="font-mono text-foreground">
                              {item.holderAccountIgn}
                            </strong>
                          </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-muted-foreground">
                            {t("buyerIgnLabel")}:{" "}
                            <strong
                              className="text-foreground"
                              data-testid={`seller-item-buyer-ign-${item.id}`}
                            >
                              {item.buyerIgn}
                            </strong>
                          </p>

                          <div className="flex flex-wrap items-center gap-2">
                            {canSendFriendReq ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={busyKey !== null}
                                data-testid={`friend-req-btn-${item.id}`}
                                onClick={() =>
                                  void handleTransition(
                                    order.id,
                                    item.id,
                                    "FRIEND_REQUEST_SENT",
                                  )
                                }
                              >
                                <UserPlus
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>{t("friendRequestSentButton")}</span>
                              </Button>
                            ) : null}

                            {canMarkGifted ? (
                              <Button
                                type="button"
                                size="sm"
                                disabled={busyKey !== null}
                                data-testid={`mark-gifted-btn-${item.id}`}
                                onClick={() =>
                                  void handleTransition(
                                    order.id,
                                    item.id,
                                    "GIFTED",
                                  )
                                }
                              >
                                <Gift
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>{t("markGiftedButton")}</span>
                              </Button>
                            ) : null}

                            {canRefundItem ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                disabled={busyKey !== null}
                                data-testid={`refund-item-btn-${item.id}`}
                                onClick={() => {
                                  setError(null);
                                  setRefundTarget({
                                    orderId: order.id,
                                    orderItemId: item.id,
                                  });
                                  setRefundRef("");
                                  setRefundReason("");
                                }}
                              >
                                <RotateCcw
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>{t("refundItemButton")}</span>
                              </Button>
                            ) : item.status === "GIFTED" ? (
                              <span className="inline-flex items-center gap-1 text-[11px] text-secondary">
                                <CheckCircle2
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>{t("giftedFinalLabel")}</span>
                              </span>
                            ) : null}
                          </div>
                        </div>

                        {isRefundingThisItem ? (
                          <form
                            onSubmit={handleSubmitRefund}
                            data-testid={`refund-item-form-${item.id}`}
                            className="grid gap-3 rounded-lg border border-destructive/40 bg-destructive/10 p-3 sm:grid-cols-12 sm:items-end"
                          >
                            <div className="space-y-1 sm:col-span-4">
                              <Label htmlFor={`refund-ref-${item.id}`}>
                                {t("refundRefLabel")}
                              </Label>
                              <Input
                                id={`refund-ref-${item.id}`}
                                required
                                value={refundRef}
                                onChange={(e) => setRefundRef(e.target.value)}
                                placeholder={t("refundRefPlaceholder")}
                                data-testid={`refund-ref-input-${item.id}`}
                              />
                            </div>
                            <div className="space-y-1 sm:col-span-5">
                              <Label htmlFor={`refund-reason-${item.id}`}>
                                {t("refundReasonLabel")}
                              </Label>
                              <Input
                                id={`refund-reason-${item.id}`}
                                value={refundReason}
                                onChange={(e) =>
                                  setRefundReason(e.target.value)
                                }
                                placeholder={t("refundReasonPlaceholder")}
                                data-testid={`refund-reason-input-${item.id}`}
                              />
                            </div>
                            <div className="flex gap-2 sm:col-span-3 sm:justify-end">
                              <Button
                                type="submit"
                                size="sm"
                                variant="destructive"
                                disabled={busyKey !== null}
                                data-testid={`confirm-refund-btn-${item.id}`}
                              >
                                {t("confirmRefundButton")}
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => setRefundTarget(null)}
                              >
                                {t("cancelButton")}
                              </Button>
                            </div>
                          </form>
                        ) : null}

                        {item.ignHistory.length > 0 ? (
                          <div
                            className="rounded-md border border-border/40 bg-background/50 px-2.5 py-2 text-[11px]"
                            data-testid={`seller-item-ign-history-${item.id}`}
                          >
                            <p className="inline-flex items-center gap-1 font-semibold text-foreground">
                              <History
                                className="h-3 w-3 text-secondary"
                                aria-hidden="true"
                              />
                              <span>{t("ignHistoryTitle")}</span>
                            </p>
                            <ul className="mt-1 space-y-0.5 text-muted-foreground">
                              {item.ignHistory.map((entry) => (
                                <li key={entry.id} className="tabular-nums">
                                  {entry.previousIgn} →{" "}
                                  <strong className="text-foreground">
                                    {entry.newIgn}
                                  </strong>{" "}
                                  ({new Date(entry.changedAt).toLocaleString()})
                                </li>
                              ))}
                            </ul>
                          </div>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>

                {order.refundRecords.length > 0 ? (
                  <div
                    className="rounded-lg border border-border/50 bg-card/50 p-3 text-xs"
                    data-testid={`seller-refund-records-${order.orderCode}`}
                  >
                    <p className="inline-flex items-center gap-1.5 font-semibold text-foreground">
                      <Receipt
                        className="h-3.5 w-3.5 text-secondary"
                        aria-hidden="true"
                      />
                      <span>{t("refundRecordsTitle")}</span>
                    </p>
                    <ul className="mt-2 space-y-1 text-muted-foreground">
                      {order.refundRecords.map((rec) => (
                        <li
                          key={rec.id}
                          className="flex flex-wrap items-center justify-between gap-2 tabular-nums"
                        >
                          <span className="font-mono font-semibold text-foreground">
                            {rec.refundTransactionRef}
                          </span>
                          <span>
                            {formatOrderCurrency(rec.amount, rec.currency)}
                          </span>
                          <span>
                            {rec.stockRestored
                              ? t("stockRestoredCount", {
                                  count: rec.restoredCopies,
                                })
                              : t("stockNotRestored")}
                          </span>
                          <span>
                            {new Date(rec.createdAt).toLocaleString()}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </CardContent>
    </Card>
  );
}
