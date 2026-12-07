"use client";

import * as React from "react";
import { AlertCircle, Clock, QrCode, ShieldCheck, XCircle } from "lucide-react";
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
import { formatVnd } from "@/modules/catalog/catalog.schemas";
import type { PublicOrderRecord } from "@/modules/orders/order.service";

export interface SerializedPublicOrder
  extends Omit<
    PublicOrderRecord,
    "expiresAt" | "paidAt" | "cancelledAt" | "expiredAt" | "createdAt"
  > {
  expiresAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  expiredAt: string | null;
  createdAt: string;
}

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
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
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
        const body = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        if (response.status === 409) {
          await refreshOrder();
        }
        setError(body.error ?? t("cancelFailed"));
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
            {order.items.map((item) => (
              <li
                key={item.id}
                data-testid={`order-item-${item.buyerIgn}`}
                className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-foreground">
                      {item.cardTitleSnapshot}
                    </span>
                    <Badge variant="default">{item.gameServer}</Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("buyerIgnLabel")}:{" "}
                    <span className="font-medium text-foreground">
                      {item.buyerIgn}
                    </span>
                  </p>
                </div>

                <span className="text-sm font-semibold text-foreground">
                  {formatVnd(item.unitPrice)}
                </span>
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
