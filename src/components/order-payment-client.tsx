"use client";

import * as React from "react";
import {
  AlertCircle,
  Check,
  Clock,
  History,
  Lock,
  Pencil,
  QrCode,
  ShieldCheck,
  UserCheck,
  X,
  XCircle,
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
import { readApiErrorMessage } from "@/lib/http-client";
import { formatVnd } from "@/modules/catalog/catalog.schemas";
import type {
  SerializedPublicOrder,
  SerializedPublicOrderItem,
} from "@/modules/orders/order.serializer";

export type { SerializedPublicOrder };

function formatRemainingCountdown(ms: number): string {
  const totalSeconds = Math.max(0, Math.ceil(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function OrderPaymentClient({
  initialOrder,
}: {
  initialOrder: SerializedPublicOrder;
}) {
  const t = useTranslations("order");
  const [order, setOrder] = React.useState<SerializedPublicOrder>(initialOrder);
  const [remainingMs, setRemainingMs] = React.useState<number | null>(null);
  const [cancelling, setCancelling] = React.useState(false);
  const [editingItemId, setEditingItemId] = React.useState<string | null>(null);
  const [editingIgnValue, setEditingIgnValue] = React.useState("");
  const [savingItemId, setSavingItemId] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const refreshOrder = React.useCallback(async () => {
    try {
      const response = await fetch(`/api/orders/${order.trackingToken}`, {
        cache: "no-store",
      });
      if (response.ok) {
        const data = (await response.json()) as { order: SerializedPublicOrder };
        setOrder(data.order);
      }
    } catch {
      // Ignore transient polling failures; next user action or reload will sync.
    }
  }, [order.trackingToken]);

  React.useEffect(() => {
    if (order.status !== "PENDING_PAYMENT") {
      setRemainingMs(null);
      return;
    }

    const expiresAtMs = new Date(order.expiresAt).getTime();
    let syncedExpiry = false;

    const tick = () => {
      const left = expiresAtMs - Date.now();
      setRemainingMs(Math.max(0, left));
      if (left <= 0 && !syncedExpiry) {
        syncedExpiry = true;
        void refreshOrder();
      }
    };

    tick();
    const countdownInterval = window.setInterval(tick, 1000);
    const pollInterval = window.setInterval(() => {
      void refreshOrder();
    }, 5000);
    return () => {
      window.clearInterval(countdownInterval);
      window.clearInterval(pollInterval);
    };
  }, [order.status, order.expiresAt, refreshOrder]);

  const handleCancel = async () => {
    setError(null);
    setCancelling(true);

    try {
      const response = await fetch(
        `/api/orders/${order.trackingToken}/cancel`,
        { method: "POST" },
      );

      if (!response.ok) {
        if (response.status === 409) {
          await refreshOrder();
        }
        setError(await readApiErrorMessage(response, t("cancelFailed")));
        return;
      }

      const data = (await response.json()) as { order: SerializedPublicOrder };
      setOrder(data.order);
    } catch {
      setError(t("cancelFailed"));
    } finally {
      setCancelling(false);
    }
  };

  const handleStartEditIgn = (item: SerializedPublicOrderItem) => {
    setError(null);
    setEditingItemId(item.id);
    setEditingIgnValue(item.buyerIgn);
  };

  const handleSaveIgn = async (itemId: string) => {
    setError(null);
    setSavingItemId(itemId);

    try {
      const response = await fetch(
        `/api/orders/${order.trackingToken}/items/${itemId}/buyer-ign`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ buyerIgn: editingIgnValue }),
        },
      );

      if (!response.ok) {
        if (response.status === 409) {
          await refreshOrder();
        }
        setError(await readApiErrorMessage(response, t("ignUpdateFailed")));
        return;
      }

      const data = (await response.json()) as { order: SerializedPublicOrder };
      setOrder(data.order);
      setEditingItemId(null);
      setEditingIgnValue("");
    } catch {
      setError(t("ignUpdateFailed"));
    } finally {
      setSavingItemId(null);
    }
  };

  const revealedHolderAccounts = React.useMemo(() => {
    if (!order.holderAccountsRevealed) {
      return [];
    }
    const grouped = new Map<
      string,
      { gameServer: string; holderAccountIgn: string; cards: string[] }
    >();
    for (const item of order.items) {
      if (!item.holderAccountIgn) {
        continue;
      }
      const key = `${item.gameServer}::${item.holderAccountIgn}`;
      const existing = grouped.get(key);
      if (existing) {
        existing.cards.push(item.cardTitleSnapshot);
      } else {
        grouped.set(key, {
          gameServer: item.gameServer,
          holderAccountIgn: item.holderAccountIgn,
          cards: [item.cardTitleSnapshot],
        });
      }
    }
    return [...grouped.values()];
  }, [order.holderAccountsRevealed, order.items]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-3">
            <h1
              className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
              data-testid="order-code"
            >
              {t("title")} {order.orderCode}
            </h1>
            <Badge
              variant={order.status === "PENDING_PAYMENT" ? "default" : "outline"}
              data-testid="order-status-badge"
            >
              {t(`status.${order.status}`)}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">{t("trackingNotice")}</p>
        </div>

        {order.status === "PENDING_PAYMENT" ? (
          <Button
            type="button"
            variant="destructive"
            disabled={cancelling}
            data-testid="cancel-order-btn"
            onClick={handleCancel}
          >
            <XCircle className="h-4 w-4" aria-hidden="true" />
            <span>{cancelling ? t("cancelling") : t("cancelButton")}</span>
          </Button>
        ) : null}
      </div>

      {error ? (
        <div
          role="alert"
          data-testid="order-error-alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/60 bg-destructive/15 px-4 py-3 text-sm text-foreground"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      ) : null}

      {order.status === "EXPIRED" ? (
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground">
            {t("expiredNotice")}
          </CardContent>
        </Card>
      ) : null}

      {order.status === "CANCELLED" ? (
        <Card>
          <CardContent className="pt-6 text-sm text-muted-foreground">
            {t("cancelledNotice")}
          </CardContent>
        </Card>
      ) : null}

      {order.status === "PAYMENT_REVIEW" ? (
        <Card data-testid="payment-review-notice">
          <CardContent className="pt-6 text-sm text-muted-foreground">
            {t("paymentReviewNotice")}
          </CardContent>
        </Card>
      ) : null}

      {order.status === "PAID" ? (
        <Card data-testid="paid-order-notice">
          <CardContent className="pt-6 text-sm text-foreground">
            {t("paidNotice")}
          </CardContent>
        </Card>
      ) : null}

      {order.holderAccountsRevealed && revealedHolderAccounts.length > 0 ? (
        <Card
          data-testid="holder-reveal-card"
          className="border-primary/50 bg-primary/10"
        >
          <CardHeader>
            <div className="flex items-center gap-2">
              <UserCheck
                className="h-5 w-5 text-secondary"
                aria-hidden="true"
              />
              <CardTitle>{t("holderRevealTitle")}</CardTitle>
            </div>
            <CardDescription>{t("holderRevealSubtitle")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <ul className="space-y-2">
              {revealedHolderAccounts.map((entry) => (
                <li
                  key={`${entry.gameServer}-${entry.holderAccountIgn}`}
                  data-testid={`revealed-holder-${entry.holderAccountIgn}`}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/70 px-4 py-3 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="default">{entry.gameServer}</Badge>
                    <span className="font-mono text-base font-bold text-foreground">
                      {entry.holderAccountIgn}
                    </span>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {entry.cards.join(", ")}
                  </span>
                </li>
              ))}
            </ul>
            <p className="text-xs text-muted-foreground">
              {t("holderRevealInstructions")}
            </p>
          </CardContent>
        </Card>
      ) : null}

      {order.status === "PENDING_PAYMENT" && order.paymentInstructions ? (
        <Card data-testid="vietqr-payment-card">
          <CardHeader>
            <div className="flex items-center gap-2">
              <QrCode className="h-5 w-5 text-secondary" aria-hidden="true" />
              <CardTitle>{t("vietqrTitle")}</CardTitle>
            </div>
            <CardDescription>{t("vietqrSubtitle")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-6 md:grid-cols-12">
            <div className="flex flex-col items-center justify-center rounded-xl border border-border/60 bg-white p-4 md:col-span-5">
              <img
                src={order.paymentInstructions.qrImageUrl}
                alt={`VietQR ${order.orderCode}`}
                data-testid="vietqr-image"
                className="max-h-64 w-auto object-contain"
              />
            </div>

            <div className="space-y-3 text-sm md:col-span-7">
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/10 px-3 py-2 text-xs text-foreground">
                <span className="inline-flex items-center gap-2">
                  <Clock className="h-4 w-4 text-secondary" aria-hidden="true" />
                  <span>
                    {t("expiresAtLabel")}:{" "}
                    <strong className="tabular-nums">
                      {new Date(order.expiresAt).toLocaleString()}
                    </strong>
                  </span>
                </span>
                {remainingMs !== null ? (
                  <span
                    className="font-mono font-bold text-secondary tabular-nums"
                    data-testid="reservation-countdown"
                  >
                    {t("timeRemainingLabel")}:{" "}
                    {formatRemainingCountdown(remainingMs)}
                  </span>
                ) : null}
              </div>

              <dl className="grid grid-cols-2 gap-y-2.5 rounded-xl border border-border/60 bg-background/50 p-4">
                <dt className="text-muted-foreground">{t("bankLabel")}</dt>
                <dd className="font-semibold text-foreground">
                  {order.paymentInstructions.bankId}
                </dd>

                <dt className="text-muted-foreground">{t("accountNoLabel")}</dt>
                <dd className="font-mono font-semibold text-foreground">
                  {order.paymentInstructions.accountNo}
                </dd>

                <dt className="text-muted-foreground">
                  {t("accountNameLabel")}
                </dt>
                <dd className="font-semibold text-foreground">
                  {order.paymentInstructions.accountName}
                </dd>

                <dt className="text-muted-foreground">{t("amountLabel")}</dt>
                <dd
                  className="font-bold text-foreground"
                  data-testid="vietqr-amount"
                >
                  {formatVnd(order.paymentInstructions.amountVnd)}
                </dd>

                <dt className="text-muted-foreground">
                  {t("transferMemoLabel")}
                </dt>
                <dd
                  className="font-mono font-bold text-secondary"
                  data-testid="vietqr-memo"
                >
                  {order.paymentInstructions.transferContent}
                </dd>
              </dl>

              <p className="flex items-center gap-2 text-xs text-muted-foreground">
                <ShieldCheck
                  className="h-4 w-4 text-secondary"
                  aria-hidden="true"
                />
                <span>{t("holderHiddenNotice")}</span>
              </p>
            </div>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{t("itemsTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <ul className="divide-y divide-border/50">
            {order.items.map((item) => {
              const isEditing = editingItemId === item.id;
              const isSaving = savingItemId === item.id;

              return (
                <li
                  key={item.id}
                  data-testid={`order-item-${item.buyerIgn}`}
                  className="space-y-3 py-4 first:pt-0 last:pb-0"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">
                          {item.cardTitleSnapshot}
                        </span>
                        <Badge variant="default">{item.gameServer}</Badge>
                        <Badge
                          variant="outline"
                          data-testid={`item-status-${item.id}`}
                        >
                          {t(`itemStatus.${item.status}`)}
                        </Badge>
                      </div>

                      {item.holderAccountIgn ? (
                        <p
                          className="text-xs text-muted-foreground"
                          data-testid={`item-holder-ign-${item.id}`}
                        >
                          {t("holderAccountLabel")}:{" "}
                          <strong className="font-mono text-secondary">
                            {item.holderAccountIgn}
                          </strong>
                        </p>
                      ) : null}

                      {isEditing ? (
                        <div className="flex flex-wrap items-center gap-2 pt-1">
                          <Input
                            value={editingIgnValue}
                            onChange={(event) =>
                              setEditingIgnValue(event.target.value)
                            }
                            maxLength={60}
                            aria-label={t("buyerIgnLabel")}
                            data-testid={`edit-ign-input-${item.id}`}
                            className="h-9 max-w-xs"
                          />
                          <Button
                            type="button"
                            size="sm"
                            disabled={isSaving}
                            data-testid={`save-ign-btn-${item.id}`}
                            onClick={() => void handleSaveIgn(item.id)}
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>
                              {isSaving ? t("savingIgn") : t("saveIgnButton")}
                            </span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isSaving}
                            onClick={() => {
                              setEditingItemId(null);
                              setEditingIgnValue("");
                            }}
                          >
                            <X className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t("cancelEditIgn")}</span>
                          </Button>
                        </div>
                      ) : (
                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                          <span>
                            {t("buyerIgnLabel")}:{" "}
                            <span
                              className="font-medium text-foreground"
                              data-testid={`item-buyer-ign-${item.id}`}
                            >
                              {item.buyerIgn}
                            </span>
                          </span>
                          {item.canEditBuyerIgn ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              data-testid={`edit-ign-btn-${item.id}`}
                              onClick={() => handleStartEditIgn(item)}
                              className="h-7 px-2 text-xs"
                            >
                              <Pencil
                                className="h-3 w-3"
                                aria-hidden="true"
                              />
                              <span>{t("editIgnButton")}</span>
                            </Button>
                          ) : (
                            <span
                              className="inline-flex items-center gap-1 text-[11px] text-muted-foreground"
                              data-testid={`ign-locked-${item.id}`}
                            >
                              <Lock className="h-3 w-3" aria-hidden="true" />
                              <span>{t("ignLockedLabel")}</span>
                            </span>
                          )}
                        </div>
                      )}

                      {item.ignHistory.length > 0 ? (
                        <div
                          className="rounded-lg border border-border/40 bg-background/40 px-3 py-2 text-[11px] text-muted-foreground"
                          data-testid={`item-ign-history-${item.id}`}
                        >
                          <p className="font-semibold text-foreground">
                            {t("ignHistoryTitle")}
                          </p>
                          <ul className="mt-1 space-y-0.5">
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
                    </div>

                    <span className="text-sm font-semibold text-foreground">
                      {formatVnd(item.unitPrice)}
                    </span>
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>

      {order.refundRecords.length > 0 ? (
        <Card data-testid="order-refund-records">
          <CardHeader>
            <CardTitle className="text-base">{t("refundRecordsTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2 text-xs text-muted-foreground">
              {order.refundRecords.map((rec) => (
                <li
                  key={rec.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border/50 bg-background/50 px-3 py-2 tabular-nums"
                >
                  <span className="font-mono font-semibold text-foreground">
                    {rec.refundTransactionRef}
                  </span>
                  <span className="font-semibold text-foreground">
                    {rec.currency === "VND"
                      ? formatVnd(rec.amount)
                      : `${rec.amount} ${rec.currency}`}
                  </span>
                  {rec.reason ? <span>{rec.reason}</span> : null}
                  <span>{new Date(rec.createdAt).toLocaleString()}</span>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      {order.events.length > 0 ? (
        <Card data-testid="order-events-timeline">
          <CardHeader>
            <div className="flex items-center gap-2">
              <History className="h-5 w-5 text-secondary" aria-hidden="true" />
              <CardTitle className="text-base">{t("timelineTitle")}</CardTitle>
            </div>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3 text-sm">
              {order.events.map((event) => {
                const localizedBase = t(`events.${event.eventType}`);
                const label = event.message
                  ? `${localizedBase}: ${event.message}`
                  : localizedBase;
                return (
                  <li
                    key={event.id}
                    className="flex flex-wrap items-baseline justify-between gap-2 border-l-2 border-primary/50 pl-3"
                  >
                    <span className="text-foreground">{label}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {new Date(event.createdAt).toLocaleString()}
                    </span>
                  </li>
                );
              })}
            </ol>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
