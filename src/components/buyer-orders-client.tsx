"use client";

import * as React from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  LogOut,
  Mail,
  Package,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { getBuyerOrdersCallbackUrl } from "@/components/buyer-auth-form";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Link, useRouter } from "@/i18n/navigation";
import { formatCurrencyAmount } from "@/modules/catalog/catalog.schemas";
import { authClient } from "@/modules/identity/auth-client";
import type { SerializedPublicOrder } from "@/modules/orders/order.serializer";

export interface BuyerOrdersClientProps {
  buyer: {
    id: string;
    name: string;
    email: string;
    emailVerified: boolean;
  };
  orders: SerializedPublicOrder[];
}

export function BuyerOrdersClient({ buyer, orders }: BuyerOrdersClientProps) {
  const t = useTranslations("buyerAccount");
  const tOrder = useTranslations("order");
  const tCommon = useTranslations("common");
  const locale = useLocale();
  const router = useRouter();

  const [signingOut, setSigningOut] = React.useState(false);
  const [resending, setResending] = React.useState(false);
  const [resendNotice, setResendNotice] = React.useState<string | null>(null);

  const callbackURL = getBuyerOrdersCallbackUrl(locale);

  const handleSignOut = async () => {
    setSigningOut(true);
    try {
      await authClient.signOut();
      router.push("/account/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  };

  const handleResendVerification = async () => {
    setResending(true);
    setResendNotice(null);
    try {
      const result = await authClient.sendVerificationEmail({
        email: buyer.email,
        callbackURL,
      });
      if (result.error) {
        setResendNotice(result.error.message ?? t("resendFailed"));
      } else {
        setResendNotice(t("resendSuccess"));
      }
    } catch {
      setResendNotice(t("resendFailed"));
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="space-y-6" data-testid="buyer-orders-page">
      <Card>
        <CardHeader className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle>{buyer.name}</CardTitle>
              <Badge
                variant={buyer.emailVerified ? "default" : "outline"}
                data-testid="buyer-email-verified-badge"
              >
                {buyer.emailVerified ? (
                  <>
                    <CheckCircle2
                      className="mr-1 h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    <span>{t("statusVerified")}</span>
                  </>
                ) : (
                  <>
                    <AlertTriangle
                      className="mr-1 h-3.5 w-3.5"
                      aria-hidden="true"
                    />
                    <span>{t("statusUnverified")}</span>
                  </>
                )}
              </Badge>
            </div>
            <CardDescription>
              <span data-testid="buyer-account-email">{buyer.email}</span>
            </CardDescription>
          </div>

          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={signingOut}
            onClick={() => void handleSignOut()}
            data-testid="buyer-signout-btn"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            <span>{signingOut ? t("signingOut") : t("signOutButton")}</span>
          </Button>
        </CardHeader>

        {!buyer.emailVerified ? (
          <CardContent>
            <div
              data-testid="buyer-unverified-banner"
              className="flex flex-col gap-3 rounded-xl border border-amber-500/50 bg-amber-500/10 p-4 text-sm sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="space-y-1">
                <p className="font-semibold text-foreground">
                  {t("unverifiedTitle")}
                </p>
                <p className="text-muted-foreground">{t("unverifiedBody")}</p>
                {resendNotice ? (
                  <p
                    className="text-xs font-medium text-foreground"
                    data-testid="resend-verification-notice"
                  >
                    {resendNotice}
                  </p>
                ) : null}
              </div>

              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={resending}
                onClick={() => void handleResendVerification()}
                data-testid="resend-verification-btn"
                className="shrink-0"
              >
                <Mail className="h-4 w-4" aria-hidden="true" />
                <span>
                  {resending ? t("resending") : t("resendVerificationButton")}
                </span>
              </Button>
            </div>
          </CardContent>
        ) : null}
      </Card>

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-[family-name:var(--font-display)] text-2xl font-bold text-foreground">
            {t("myOrdersTitle")}
          </h2>
          <Link
            href="/"
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {tCommon("browseCards")}
          </Link>
        </div>

        {orders.length === 0 ? (
          <Card data-testid="buyer-orders-empty">
            <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
              <Package
                className="h-8 w-8 text-muted-foreground"
                aria-hidden="true"
              />
              <p className="text-sm text-muted-foreground">
                {t("myOrdersEmpty")}
              </p>
            </CardContent>
          </Card>
        ) : (
          <ul className="space-y-4" data-testid="buyer-orders-list">
            {orders.map((order) => (
              <li
                key={order.id}
                data-testid={`buyer-order-card-${order.orderCode}`}
              >
                <Card>
                  <CardHeader className="flex flex-col gap-3 pb-3 sm:flex-row sm:items-start sm:justify-between">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="font-mono text-base">
                          {order.orderCode}
                        </CardTitle>
                        <Badge variant="outline">
                          {tOrder(`status.${order.status}`)}
                        </Badge>
                        <Badge variant="outline">{order.salesChannel}</Badge>
                      </div>
                      <CardDescription>
                        {new Date(order.createdAt).toLocaleString()} ·{" "}
                        {formatCurrencyAmount(order.totalAmount, order.currency)}
                      </CardDescription>
                    </div>

                    <Link
                      href={`/orders/${order.trackingToken}`}
                      data-testid={`buyer-order-link-${order.orderCode}`}
                      className={buttonVariants({
                        variant: "default",
                        size: "sm",
                      })}
                    >
                      <span>{t("openOrderButton")}</span>
                      <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
                    </Link>
                  </CardHeader>

                  <CardContent>
                    <ul className="divide-y divide-border/50 text-sm">
                      {order.items.map((item) => (
                        <li
                          key={item.id}
                          className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0"
                        >
                          <div>
                            <span className="font-medium text-foreground">
                              {item.cardTitleSnapshot}
                            </span>{" "}
                            <span className="text-xs text-muted-foreground">
                              ({item.gameServer} · {item.buyerIgn})
                            </span>
                          </div>
                          <Badge variant="outline" className="text-xs">
                            {tOrder(`itemStatus.${item.status}`)}
                          </Badge>
                        </li>
                      ))}
                    </ul>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
