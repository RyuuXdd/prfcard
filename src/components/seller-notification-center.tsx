"use client";

import * as React from "react";
import {
  AlertCircle,
  ArrowUpRight,
  Bell,
  Check,
  CheckCheck,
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
import { readApiErrorMessage } from "@/lib/http-client";
import { cn } from "@/lib/utils";
import type { SerializedSellerNotification } from "@/modules/notifications/notification.serializer";

export interface SellerNotificationCenterProps {
  notifications: SerializedSellerNotification[];
  unreadCount: number;
  onNotificationsChanged: () => Promise<void>;
  onOpenOrder: (
    orderCode: string,
    targetTab: "orders" | "paymentReview",
  ) => void;
}

export function SellerNotificationCenter({
  notifications,
  unreadCount,
  onNotificationsChanged,
  onOpenOrder,
}: SellerNotificationCenterProps) {
  const t = useTranslations("seller.notifications");
  const [filterMode, setFilterMode] = React.useState<"all" | "unread">("all");
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [markingAll, setMarkingAll] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const visibleNotifications =
    filterMode === "unread"
      ? notifications.filter((item) => !item.isRead)
      : notifications;

  const handleMarkRead = async (id: string) => {
    setBusyId(id);
    setError(null);
    try {
      const response = await fetch(`/api/seller/notifications/${id}/read`, {
        method: "PATCH",
        credentials: "include",
      });
      if (!response.ok) {
        setError(await readApiErrorMessage(response, t("markReadFailed")));
        return;
      }
      await onNotificationsChanged();
    } catch {
      setError(t("markReadFailed"));
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkAllRead = async () => {
    setMarkingAll(true);
    setError(null);
    try {
      const response = await fetch("/api/seller/notifications/mark-all-read", {
        method: "POST",
        credentials: "include",
      });
      if (!response.ok) {
        setError(await readApiErrorMessage(response, t("markAllReadFailed")));
        return;
      }
      await onNotificationsChanged();
    } catch {
      setError(t("markAllReadFailed"));
    } finally {
      setMarkingAll(false);
    }
  };

  const typeBadgeClass = (type: SerializedSellerNotification["type"]) => {
    switch (type) {
      case "ORDER_PAID":
        return "border-emerald-500/50 bg-emerald-500/15 text-emerald-300";
      case "ORDER_PAYMENT_REVIEW":
        return "border-amber-500/50 bg-amber-500/15 text-amber-300";
      case "BUYER_IGN_UPDATED":
        return "border-sky-500/50 bg-sky-500/15 text-sky-300";
    }
  };

  return (
    <Card data-testid="seller-notification-center">
      <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="space-y-1">
          <CardTitle className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-primary" aria-hidden="true" />
            <span>{t("title")}</span>
            <Badge
              variant={unreadCount > 0 ? "default" : "outline"}
              data-testid="notification-center-unread-count"
            >
              {t("unreadBadge", { count: unreadCount })}
            </Badge>
          </CardTitle>
          <CardDescription>{t("subtitle")}</CardDescription>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded-lg border border-border/60 bg-background/50 p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setFilterMode("all")}
              data-testid="notifications-filter-all"
              className={cn(
                "cursor-pointer rounded-md px-3 py-1.5 font-medium transition-colors",
                filterMode === "all"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t("filterAll")}
            </button>
            <button
              type="button"
              onClick={() => setFilterMode("unread")}
              data-testid="notifications-filter-unread"
              className={cn(
                "cursor-pointer rounded-md px-3 py-1.5 font-medium transition-colors",
                filterMode === "unread"
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {t("filterUnread")}
            </button>
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={unreadCount === 0 || markingAll}
            onClick={() => void handleMarkAllRead()}
            data-testid="mark-all-notifications-read-btn"
          >
            <CheckCheck className="h-4 w-4" aria-hidden="true" />
            <span>
              {markingAll ? t("markingAll") : t("markAllReadButton")}
            </span>
          </Button>
        </div>
      </CardHeader>

      <CardContent className="space-y-4">
        {error ? (
          <div
            role="alert"
            data-testid="notifications-error"
            className="flex items-start gap-2.5 rounded-xl border border-destructive/60 bg-destructive/15 px-4 py-3 text-sm text-foreground"
          >
            <AlertCircle
              className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
              aria-hidden="true"
            />
            <span>{error}</span>
          </div>
        ) : null}

        {visibleNotifications.length === 0 ? (
          <p
            className="py-8 text-center text-sm text-muted-foreground"
            data-testid="notifications-empty"
          >
            {filterMode === "unread" ? t("emptyUnread") : t("empty")}
          </p>
        ) : (
          <ul
            className="space-y-3"
            data-testid="seller-notifications-list"
          >
            {visibleNotifications.map((item) => {
              const targetTab =
                item.type === "ORDER_PAYMENT_REVIEW"
                  ? "paymentReview"
                  : "orders";
              return (
                <li
                  key={item.id}
                  data-testid={`seller-notification-${item.id}`}
                  data-notification-type={item.type}
                  data-order-code={item.orderCode}
                  data-is-read={item.isRead ? "true" : "false"}
                  className={cn(
                    "flex flex-col gap-3 rounded-xl border p-4 transition-colors sm:flex-row sm:items-start sm:justify-between",
                    item.isRead
                      ? "border-border/50 bg-background/30 opacity-80"
                      : "border-primary/40 bg-primary/5",
                  )}
                >
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {!item.isRead ? (
                        <span
                          data-testid={`notification-unread-dot-${item.id}`}
                          className="inline-block h-2 w-2 rounded-full bg-primary"
                          aria-label={t("statusUnread")}
                        />
                      ) : null}
                      <Badge
                        variant="outline"
                        className={typeBadgeClass(item.type)}
                      >
                        {t(`types.${item.type}`)}
                      </Badge>
                      <span className="font-mono text-xs text-muted-foreground">
                        {item.orderCode}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        {new Date(item.createdAt).toLocaleString()}
                      </span>
                    </div>

                    <p className="text-sm font-semibold text-foreground">
                      {item.title}
                    </p>
                    <p className="text-sm text-muted-foreground">
                      {item.message}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      data-testid={`notification-open-order-${item.id}`}
                      onClick={() => onOpenOrder(item.orderCode, targetTab)}
                    >
                      <span>{t("viewOrderButton")}</span>
                      <ArrowUpRight className="h-3.5 w-3.5" aria-hidden="true" />
                    </Button>

                    {!item.isRead ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        disabled={busyId === item.id}
                        data-testid={`notification-mark-read-${item.id}`}
                        onClick={() => void handleMarkRead(item.id)}
                      >
                        <Check className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{t("markReadButton")}</span>
                      </Button>
                    ) : (
                      <Badge variant="outline" className="text-xs">
                        {t("statusRead")}
                      </Badge>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
