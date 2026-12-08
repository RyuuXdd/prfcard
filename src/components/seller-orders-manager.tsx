"use client";

import * as React from "react";
import { ClipboardList, History, UserCheck } from "lucide-react";
import { useTranslations } from "next-intl";
import type {
  SerializedIgnHistory,
  SerializedOrderEvent,
} from "@/components/order-payment-client";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { formatVnd } from "@/modules/catalog/catalog.schemas";
import type {
  SellerOrderItemRecord,
  SellerOrderRecord,
} from "@/modules/orders/order.service";

export interface SerializedSellerOrderItem
  extends Omit<SellerOrderItemRecord, "ignHistory"> {
  ignHistory: SerializedIgnHistory[];
}

export interface SerializedSellerOrder
  extends Omit<
    SellerOrderRecord,
    | "expiresAt"
    | "paidAt"
    | "cancelledAt"
    | "expiredAt"
    | "createdAt"
    | "items"
    | "events"
  > {
  expiresAt: string;
  paidAt: string | null;
  cancelledAt: string | null;
  expiredAt: string | null;
  createdAt: string;
  items: SerializedSellerOrderItem[];
  events: SerializedOrderEvent[];
}

export function SellerOrdersManager({
  orders,
}: {
  orders: SerializedSellerOrder[];
}) {
  const t = useTranslations("seller.orders");
  const tOrder = useTranslations("order");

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
        {orders.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          orders.map((order) => (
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
                    <Badge variant="default">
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

                <span className="text-sm font-bold text-foreground tabular-nums">
                  {order.currency === "VND"
                    ? formatVnd(order.totalAmount)
                    : `${order.totalAmount} ${order.currency}`}
                </span>
              </div>

              <ul className="divide-y divide-border/40 rounded-lg border border-border/50 bg-card/40 px-3">
                {order.items.map((item) => (
                  <li
                    key={item.id}
                    data-testid={`seller-order-item-${item.id}`}
                    className="space-y-2 py-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-foreground">
                          {item.cardTitleSnapshot}
                        </span>
                        <Badge variant="outline">{item.gameServer}</Badge>
                        <Badge variant="outline">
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

                    <p className="text-muted-foreground">
                      {t("buyerIgnLabel")}:{" "}
                      <strong
                        className="text-foreground"
                        data-testid={`seller-item-buyer-ign-${item.id}`}
                      >
                        {item.buyerIgn}
                      </strong>
                    </p>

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
                ))}
              </ul>
            </div>
          ))
        )}
      </CardContent>
    </Card>
  );
}
