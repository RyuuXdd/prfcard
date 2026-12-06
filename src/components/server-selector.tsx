"use client";

import * as React from "react";
import { Check, Minus, Plus, Server, ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCartOptional } from "@/components/cart/cart-provider";
import { Button, buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import {
  GAME_SERVERS,
  getAvailableServers,
  type GameServer,
  type ServerStockMap,
} from "@/shared/domain/game-server";

export interface ServerSelectorProps {
  profileCardId?: string;
  slug?: string;
  title?: string;
  previewImageUrl?: string;
  priceVnd?: number;
  priceUsdCents?: number;
  serverStock: ServerStockMap;
}

export function ServerSelector({
  profileCardId,
  slug,
  title,
  previewImageUrl,
  priceVnd,
  priceUsdCents,
  serverStock,
}: ServerSelectorProps) {
  const t = useTranslations("catalog");
  const cart = useCartOptional();
  const availableServers = getAvailableServers(serverStock);
  const [selectedServer, setSelectedServer] = React.useState<GameServer | null>(
    availableServers[0] ?? null,
  );
  const [quantity, setQuantity] = React.useState(1);
  const [justAdded, setJustAdded] = React.useState(false);

  const maxStock = selectedServer ? serverStock[selectedServer] : 0;

  React.useEffect(() => {
    if (quantity > maxStock && maxStock > 0) {
      setQuantity(maxStock);
    } else if (maxStock > 0 && quantity < 1) {
      setQuantity(1);
    }
  }, [maxStock, quantity]);

  const canAddToCart =
    Boolean(
      cart &&
        profileCardId &&
        slug &&
        title &&
        previewImageUrl &&
        priceVnd !== undefined &&
        priceUsdCents !== undefined &&
        selectedServer &&
        maxStock > 0,
    );

  const handleAddToCart = () => {
    if (
      !cart ||
      !profileCardId ||
      !slug ||
      !title ||
      !previewImageUrl ||
      priceVnd === undefined ||
      priceUsdCents === undefined ||
      !selectedServer ||
      maxStock <= 0
    ) {
      return;
    }

    cart.addItem({
      profileCardId,
      slug,
      title,
      previewImageUrl,
      gameServer: selectedServer,
      priceVnd,
      priceUsdCents,
      quantity,
      maxStock,
    });
    setJustAdded(true);
  };

  return (
    <div className="space-y-4" data-testid="detail-server-selector">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Server className="h-4 w-4 text-secondary" aria-hidden="true" />
          <span>{t("selectServerTitle")}</span>
        </div>
        {selectedServer ? (
          <span
            className="text-xs font-medium text-secondary"
            data-testid="selected-server-indicator"
          >
            {t("selectedServerLabel")}: {selectedServer}
          </span>
        ) : null}
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        {t("selectServerHint")}
      </p>

      <div
        role="group"
        aria-label={t("selectServerTitle")}
        className="grid grid-cols-2 gap-2 sm:grid-cols-3"
      >
        {GAME_SERVERS.map((server) => {
          const stock = serverStock[server];
          const inStock = stock > 0;
          const isSelected = selectedServer === server && inStock;

          return (
            <button
              key={server}
              type="button"
              disabled={!inStock}
              aria-pressed={isSelected}
              data-testid={`detail-server-${server.toLowerCase()}`}
              onClick={() => {
                if (inStock) {
                  setSelectedServer(server);
                  setQuantity(1);
                  setJustAdded(false);
                }
              }}
              className={cn(
                "flex flex-col items-start justify-between rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                inStock
                  ? isSelected
                    ? "cursor-pointer border-primary bg-primary/20 text-foreground shadow-sm"
                    : "cursor-pointer border-border/80 bg-background/60 text-foreground hover:border-primary/70 hover:bg-muted/60"
                  : "cursor-not-allowed border-border/40 bg-background/30 text-muted-foreground opacity-55",
              )}
            >
              <span className="flex w-full items-center justify-between text-sm font-semibold">
                <span>{server}</span>
                {isSelected ? (
                  <Check
                    className="h-3.5 w-3.5 text-secondary"
                    aria-hidden="true"
                  />
                ) : null}
              </span>
              <span className="mt-0.5 text-[11px] font-medium">
                {inStock
                  ? t("inStockCount", { count: stock })
                  : t("outOfStock")}
              </span>
            </button>
          );
        })}
      </div>

      {availableServers.length === 0 ? (
        <p className="text-xs font-medium text-muted-foreground">
          {t("noServerAvailable")}
        </p>
      ) : canAddToCart ? (
        <div className="space-y-3 border-t border-border/40 pt-4">
          <div className="flex items-center justify-between gap-3">
            <span className="text-sm font-medium text-foreground">
              {t("quantityLabel")}
            </span>
            <div className="inline-flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={quantity <= 1}
                aria-label="-"
                data-testid="detail-qty-dec"
                onClick={() => {
                  setQuantity((q) => Math.max(1, q - 1));
                  setJustAdded(false);
                }}
              >
                <Minus className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
              <span
                className="min-w-8 text-center text-sm font-semibold tabular-nums"
                data-testid="detail-qty-value"
              >
                {quantity}
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={quantity >= maxStock}
                aria-label="+"
                data-testid="detail-qty-inc"
                onClick={() => {
                  setQuantity((q) => Math.min(maxStock, q + 1));
                  setJustAdded(false);
                }}
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              </Button>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <Button
              type="button"
              size="lg"
              className="w-full"
              data-testid="add-to-cart-btn"
              onClick={handleAddToCart}
            >
              <ShoppingBag className="h-4 w-4" aria-hidden="true" />
              <span>{justAdded ? t("addedToCart") : t("addToCart")}</span>
            </Button>

            {justAdded ? (
              <Link
                href="/cart"
                data-testid="go-to-cart-link"
                className={cn(
                  buttonVariants({ variant: "outline", size: "default" }),
                  "w-full",
                )}
              >
                {t("viewCart")}
              </Link>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
