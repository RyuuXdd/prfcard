"use client";

import * as React from "react";
import {
  AlertCircle,
  ArrowRight,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useCart } from "@/components/cart/cart-provider";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Link, useRouter } from "@/i18n/navigation";
import {
  formatUsdCents,
  formatVnd,
} from "@/modules/catalog/catalog.schemas";
import type { GameServer } from "@/shared/domain/game-server";

interface ExpandedCopySlot {
  slotKey: string;
  profileCardId: string;
  title: string;
  gameServer: GameServer;
  copyIndex: number;
}

export interface CartCheckoutClientProps {
  authenticatedBuyer?: {
    email: string;
  } | null;
}

export function CartCheckoutClient({
  authenticatedBuyer = null,
}: CartCheckoutClientProps) {
  const t = useTranslations("cart");
  const tCommon = useTranslations("common");
  const router = useRouter();
  const {
    entries,
    totalCopies,
    totalVnd,
    totalUsdCents,
    setQuantity,
    removeItem,
    clearCart,
  } = useCart();

  const [email, setEmail] = React.useState(authenticatedBuyer?.email ?? "");
  const [notes, setNotes] = React.useState("");
  const [buyerIgns, setBuyerIgns] = React.useState<Record<string, string>>({});
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const copySlots = React.useMemo<ExpandedCopySlot[]>(() => {
    const slots: ExpandedCopySlot[] = [];
    for (const entry of entries) {
      for (let i = 1; i <= entry.quantity; i += 1) {
        slots.push({
          slotKey: `${entry.profileCardId}:${entry.gameServer}:${i}`,
          profileCardId: entry.profileCardId,
          title: entry.title,
          gameServer: entry.gameServer,
          copyIndex: i,
        });
      }
    }
    return slots;
  }, [entries]);

  const handleCheckout = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSubmitting(true);

    try {
      const response = await fetch("/api/orders/checkout", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim(),
          notes,
          items: copySlots.map((slot) => ({
            profileCardId: slot.profileCardId,
            gameServer: slot.gameServer,
            buyerIgn: (buyerIgns[slot.slotKey] ?? "").trim(),
          })),
        }),
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        setError(body.error ?? t("checkoutFailed"));
        return;
      }

      const data = (await response.json()) as {
        order: { trackingToken: string };
      };
      clearCart();
      router.push(`/orders/${data.order.trackingToken}`);
    } catch {
      setError(t("checkoutFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  if (entries.length === 0) {
    return (
      <Card>
        <CardHeader className="items-center py-12 text-center">
          <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary/20 text-secondary">
            <ShoppingBag className="h-6 w-6" aria-hidden="true" />
          </div>
          <CardTitle>{t("emptyTitle")}</CardTitle>
          <CardDescription className="max-w-md">{t("emptyBody")}</CardDescription>
          <div className="pt-4">
            <Link href="/" className={buttonVariants({ variant: "default" })}>
              {tCommon("browseCards")}
            </Link>
          </div>
        </CardHeader>
      </Card>
    );
  }

  return (
    <div className="grid gap-8 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-5">
        <Card>
          <CardHeader>
            <CardTitle>{t("summaryTitle")}</CardTitle>
            <CardDescription>
              {t("copiesLabel", { count: totalCopies })}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <ul className="divide-y divide-border/50">
              {entries.map((entry) => (
                <li
                  key={`${entry.profileCardId}:${entry.gameServer}`}
                  data-testid={`cart-entry-${entry.slug}-${entry.gameServer.toLowerCase()}`}
                  className="flex items-start justify-between gap-3 py-3 first:pt-0"
                >
                  <div className="space-y-1">
                    <Link
                      href={`/cards/${entry.slug}`}
                      className="font-semibold text-foreground hover:text-secondary"
                    >
                      {entry.title}
                    </Link>
                    <div className="flex items-center gap-2">
                      <Badge variant="default">{entry.gameServer}</Badge>
                      <span className="text-xs text-muted-foreground">
                        {formatVnd(entry.priceVnd)}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      aria-label="-"
                      onClick={() =>
                        setQuantity(
                          entry.profileCardId,
                          entry.gameServer,
                          entry.quantity - 1,
                        )
                      }
                    >
                      <Minus className="h-3 w-3" aria-hidden="true" />
                    </Button>
                    <span className="min-w-6 text-center text-sm font-semibold tabular-nums">
                      {entry.quantity}
                    </span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={entry.quantity >= entry.maxStock}
                      aria-label="+"
                      onClick={() =>
                        setQuantity(
                          entry.profileCardId,
                          entry.gameServer,
                          entry.quantity + 1,
                        )
                      }
                    >
                      <Plus className="h-3 w-3" aria-hidden="true" />
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      aria-label={t("remove")}
                      onClick={() =>
                        removeItem(entry.profileCardId, entry.gameServer)
                      }
                    >
                      <Trash2
                        className="h-3.5 w-3.5 text-destructive"
                        aria-hidden="true"
                      />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>

            <div className="space-y-2 border-t border-border/60 pt-4">
              <div className="flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-muted-foreground">
                  {t("vietqrTotalLabel")}
                </span>
                <span
                  className="font-[family-name:var(--font-display)] text-2xl font-bold text-foreground"
                  data-testid="cart-total-vnd"
                >
                  {formatVnd(totalVnd)}
                </span>
              </div>
              <div className="flex items-baseline justify-between gap-2 text-xs text-muted-foreground">
                <span>{t("internationalRefLabel")}</span>
                <span>{formatUsdCents(totalUsdCents)}</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="lg:col-span-7">
        <Card>
          <CardHeader>
            <CardTitle>{t("checkoutTitle")}</CardTitle>
            <CardDescription>{t("subtitle")}</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCheckout} className="space-y-5">
              {error ? (
                <div
                  role="alert"
                  data-testid="checkout-error"
                  className="flex items-start gap-2.5 rounded-xl border border-destructive/60 bg-destructive/15 px-4 py-3 text-sm text-foreground"
                >
                  <AlertCircle
                    className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                    aria-hidden="true"
                  />
                  <span>{error}</span>
                </div>
              ) : null}

              {authenticatedBuyer ? (
                <div
                  data-testid="checkout-signed-in-banner"
                  className="rounded-xl border border-primary/40 bg-primary/10 px-4 py-3 text-xs text-foreground"
                >
                  {t("signedInBanner", { email: authenticatedBuyer.email })}
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/60 bg-background/40 px-4 py-2.5 text-xs text-muted-foreground">
                  <span>{t("guestAccountHint")}</span>
                  <Link
                    href="/account/login"
                    className="font-semibold text-primary hover:underline"
                  >
                    {t("guestAccountSignIn")}
                  </Link>
                </div>
              )}

              <div className="space-y-2">
                <Label htmlFor="checkout-email">{t("emailLabel")}</Label>
                <Input
                  id="checkout-email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="buyer@example.com"
                  data-testid="checkout-email-input"
                  disabled={submitting}
                />
                <p className="text-xs text-muted-foreground">{t("emailHint")}</p>
              </div>

              <div className="space-y-3">
                <Label>{t("ignsSectionTitle")}</Label>
                <div className="space-y-3">
                  {copySlots.map((slot, index) => (
                    <div key={slot.slotKey} className="space-y-1.5">
                      <Label
                        htmlFor={`checkout-ign-${index}`}
                        className="text-xs text-muted-foreground"
                      >
                        {t("ignItemLabel", {
                          title: slot.title,
                          server: slot.gameServer,
                          index: slot.copyIndex,
                        })}
                      </Label>
                      <Input
                        id={`checkout-ign-${index}`}
                        required
                        maxLength={60}
                        value={buyerIgns[slot.slotKey] ?? ""}
                        onChange={(e) =>
                          setBuyerIgns((prev) => ({
                            ...prev,
                            [slot.slotKey]: e.target.value,
                          }))
                        }
                        placeholder={t("ignPlaceholder")}
                        data-testid={`checkout-ign-${index}`}
                        disabled={submitting}
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="checkout-notes">{t("notesLabel")}</Label>
                <textarea
                  id="checkout-notes"
                  rows={3}
                  maxLength={300}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={t("notesPlaceholder")}
                  data-testid="checkout-notes-input"
                  disabled={submitting}
                  className="flex w-full rounded-lg border border-border/80 bg-background/80 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting}
                data-testid="checkout-submit-btn"
              >
                <span>
                  {submitting ? t("submitting") : t("submitButton")}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Button>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
