"use client";

import * as React from "react";
import { AlertCircle, Plus, PlusCircle } from "lucide-react";
import { useTranslations } from "next-intl";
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
import {
  isZeroDecimalCurrency,
  usdPriceStringSchema,
} from "@/modules/catalog/catalog.schemas";
import type { ProfileCardRecord } from "@/modules/catalog/catalog.service";
import { GAME_SERVERS, type GameServer } from "@/shared/domain/game-server";

export interface SellerManualOrderFormProps {
  cards: ProfileCardRecord[];
  onCreated: () => Promise<void>;
}

export function SellerManualOrderForm({
  cards,
  onCreated,
}: SellerManualOrderFormProps) {
  const t = useTranslations("seller.manualOrders");
  const activeCards = React.useMemo(
    () => cards.filter((card) => card.archivedAt === null),
    [cards],
  );

  const [salesChannel, setSalesChannel] = React.useState<"DISCORD" | "OTHER">(
    "DISCORD",
  );
  const [buyerName, setBuyerName] = React.useState("");
  const [buyerDiscordId, setBuyerDiscordId] = React.useState("");
  const [buyerEmail, setBuyerEmail] = React.useState("");
  const [profileCardId, setProfileCardId] = React.useState(
    activeCards[0]?.id ?? "",
  );
  const [gameServer, setGameServer] = React.useState<GameServer>("Asia");
  const [quantity, setQuantity] = React.useState(1);
  const [buyerIgns, setBuyerIgns] = React.useState<string[]>([""]);
  const [currency, setCurrency] = React.useState("USD");
  const [unitPriceInput, setUnitPriceInput] = React.useState(() =>
    activeCards[0] ? (activeCards[0].priceUsdCents / 100).toFixed(2) : "",
  );
  const [paymentMethod, setPaymentMethod] = React.useState("PayPal");
  const [notes, setNotes] = React.useState("");
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!profileCardId && activeCards[0]) {
      setProfileCardId(activeCards[0].id);
    }
  }, [activeCards, profileCardId]);

  const selectedCard = activeCards.find((c) => c.id === profileCardId) ?? null;

  const handleCardOrCurrencyPreset = (
    nextCardId: string,
    nextCurrency: string,
  ) => {
    const card = activeCards.find((c) => c.id === nextCardId);
    if (!card) {
      return;
    }
    if (nextCurrency === "USD") {
      setUnitPriceInput((card.priceUsdCents / 100).toFixed(2));
    } else if (nextCurrency === "VND") {
      setUnitPriceInput(String(card.priceVnd));
    }
  };

  const handleQuantityChange = (nextQty: number) => {
    const clamped = Math.max(1, Math.min(30, nextQty));
    setQuantity(clamped);
    setBuyerIgns((prev) => {
      if (clamped === prev.length) {
        return prev;
      }
      if (clamped > prev.length) {
        return [...prev, ...Array<string>(clamped - prev.length).fill("")];
      }
      return prev.slice(0, clamped);
    });
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);

    const normalizedCurrency = currency.trim().toUpperCase();
    let unitPriceInt: number;
    if (isZeroDecimalCurrency(normalizedCurrency)) {
      const num = Number(unitPriceInput.trim());
      if (!Number.isInteger(num) || num <= 0) {
        setError(t("invalidIntegerPrice"));
        return;
      }
      unitPriceInt = num;
    } else {
      const parsedMinor = usdPriceStringSchema.safeParse(unitPriceInput);
      if (!parsedMinor.success) {
        setError(t("invalidUsdPrice"));
        return;
      }
      unitPriceInt = parsedMinor.data;
    }

    setSubmitting(true);
    try {
      const response = await fetch("/api/seller/manual-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          salesChannel,
          buyerName,
          buyerDiscordId,
          buyerEmail,
          profileCardId,
          gameServer,
          buyerIgns,
          unitPrice: unitPriceInt,
          currency: normalizedCurrency,
          paymentMethod,
          notes,
        }),
      });

      if (!response.ok) {
        setError(await readApiErrorMessage(response, t("createFailed")));
        return;
      }

      setBuyerName("");
      setBuyerDiscordId("");
      setBuyerEmail("");
      setQuantity(1);
      setBuyerIgns([""]);
      setNotes("");
      await onCreated();
    } catch {
      setError(t("createFailed"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Card data-testid="manual-order-form-card">
      <CardHeader>
        <div className="flex items-center gap-2">
          <PlusCircle className="h-5 w-5 text-secondary" aria-hidden="true" />
          <CardTitle>{t("title")}</CardTitle>
        </div>
        <CardDescription>{t("subtitle")}</CardDescription>
      </CardHeader>
      <CardContent>
        {activeCards.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("noActiveCards")}</p>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            {error ? (
              <div
                role="alert"
                data-testid="manual-order-error"
                className="flex items-start gap-2.5 rounded-xl border border-destructive/60 bg-destructive/15 px-4 py-3 text-sm text-foreground"
              >
                <AlertCircle
                  className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
                  aria-hidden="true"
                />
                <span>{error}</span>
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5">
                <Label htmlFor="manual-channel">{t("salesChannelLabel")}</Label>
                <select
                  id="manual-channel"
                  value={salesChannel}
                  onChange={(e) =>
                    setSalesChannel(e.target.value as "DISCORD" | "OTHER")
                  }
                  data-testid="manual-channel-select"
                  className="flex h-10 w-full rounded-lg border border-border bg-background/80 px-3 text-sm text-foreground"
                >
                  <option value="DISCORD">DISCORD</option>
                  <option value="OTHER">OTHER</option>
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-buyer-name">{t("buyerNameLabel")}</Label>
                <Input
                  id="manual-buyer-name"
                  required
                  value={buyerName}
                  onChange={(e) => setBuyerName(e.target.value)}
                  placeholder={t("buyerNamePlaceholder")}
                  data-testid="manual-buyer-name-input"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-discord-id">
                  {t("buyerDiscordIdLabel")}
                </Label>
                <Input
                  id="manual-discord-id"
                  required
                  value={buyerDiscordId}
                  onChange={(e) => setBuyerDiscordId(e.target.value)}
                  placeholder={t("buyerDiscordIdPlaceholder")}
                  data-testid="manual-discord-id-input"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-buyer-email">
                  {t("buyerEmailLabel")}
                </Label>
                <Input
                  id="manual-buyer-email"
                  type="email"
                  value={buyerEmail}
                  onChange={(e) => setBuyerEmail(e.target.value)}
                  placeholder={t("buyerEmailPlaceholder")}
                  data-testid="manual-buyer-email-input"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="manual-card">{t("profileCardLabel")}</Label>
                <select
                  id="manual-card"
                  value={profileCardId}
                  onChange={(e) => {
                    setProfileCardId(e.target.value);
                    handleCardOrCurrencyPreset(e.target.value, currency);
                  }}
                  data-testid="manual-card-select"
                  className="flex h-10 w-full rounded-lg border border-border bg-background/80 px-3 text-sm text-foreground"
                >
                  {activeCards.map((card) => (
                    <option key={card.id} value={card.id}>
                      {card.title}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-server">{t("gameServerLabel")}</Label>
                <select
                  id="manual-server"
                  value={gameServer}
                  onChange={(e) => setGameServer(e.target.value as GameServer)}
                  data-testid="manual-server-select"
                  className="flex h-10 w-full rounded-lg border border-border bg-background/80 px-3 text-sm text-foreground"
                >
                  {GAME_SERVERS.map((server) => (
                    <option key={server} value={server}>
                      {server}
                      {selectedCard
                        ? ` (${selectedCard.serverStock[server]})`
                        : ""}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-quantity">{t("quantityLabel")}</Label>
                <Input
                  id="manual-quantity"
                  type="number"
                  min={1}
                  max={30}
                  required
                  value={quantity}
                  onChange={(e) =>
                    handleQuantityChange(Number(e.target.value) || 1)
                  }
                  data-testid="manual-quantity-input"
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="manual-currency">{t("currencyLabel")}</Label>
                <Input
                  id="manual-currency"
                  required
                  maxLength={3}
                  value={currency}
                  onChange={(e) => {
                    const next = e.target.value.toUpperCase();
                    setCurrency(next);
                    handleCardOrCurrencyPreset(profileCardId, next);
                  }}
                  placeholder="USD"
                  data-testid="manual-currency-input"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-unit-price">
                  {isZeroDecimalCurrency(currency)
                    ? t("unitPriceLabel")
                    : t("unitPriceUsdLabel")}
                </Label>
                <Input
                  id="manual-unit-price"
                  required
                  value={unitPriceInput}
                  onChange={(e) => setUnitPriceInput(e.target.value)}
                  placeholder={
                    isZeroDecimalCurrency(currency) ? "250000" : "15.00"
                  }
                  data-testid="manual-unit-price-input"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="manual-payment-method">
                  {t("paymentMethodLabel")}
                </Label>
                <Input
                  id="manual-payment-method"
                  required
                  value={paymentMethod}
                  onChange={(e) => setPaymentMethod(e.target.value)}
                  placeholder={t("paymentMethodPlaceholder")}
                  data-testid="manual-payment-method-input"
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label>{t("buyerIgnsLabel")}</Label>
              <div className="grid gap-2 sm:grid-cols-2">
                {buyerIgns.map((ign, index) => (
                  <Input
                    key={index}
                    required
                    maxLength={60}
                    value={ign}
                    onChange={(e) =>
                      setBuyerIgns((prev) =>
                        prev.map((val, i) =>
                          i === index ? e.target.value : val,
                        ),
                      )
                    }
                    placeholder={t("buyerIgnPlaceholder", { index: index + 1 })}
                    aria-label={t("buyerIgnPlaceholder", { index: index + 1 })}
                    data-testid={`manual-ign-${index}`}
                  />
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="manual-notes">{t("notesLabel")}</Label>
              <Input
                id="manual-notes"
                maxLength={300}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={t("notesPlaceholder")}
                data-testid="manual-notes-input"
              />
            </div>

            <Button
              type="submit"
              disabled={submitting}
              data-testid="manual-order-submit-btn"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              <span>{submitting ? t("creating") : t("createButton")}</span>
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
