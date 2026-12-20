"use client";

import * as React from "react";
import { Layers, Search, SearchX, Sparkles, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { PriceDisplay } from "@/components/price-display";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import type {
  CatalogSort,
  CatalogStockFilter,
} from "@/modules/catalog/catalog.schemas";
import type {
  ProfileCardRecord,
  TagRecord,
} from "@/modules/catalog/catalog.service";
import {
  GAME_SERVERS,
  getAvailableServers,
  getTotalServerStock,
  type GameServer,
} from "@/shared/domain/game-server";

export interface CatalogBrowserPagination {
  page: number;
  limit: number;
  total: number;
  totalPages: number;
  hasMore: boolean;
}

export interface CatalogBrowserProps {
  cards: ProfileCardRecord[];
  tags: TagRecord[];
  initialQuery: string;
  initialTagSlug: string;
  initialServer: GameServer | "";
  initialStock?: CatalogStockFilter;
  initialSort?: CatalogSort;
  pagination?: CatalogBrowserPagination;
}

export function CatalogBrowser({
  cards,
  tags,
  initialQuery,
  initialTagSlug,
  initialServer,
  initialStock = "all",
  initialSort = "newest",
  pagination,
}: CatalogBrowserProps) {
  const t = useTranslations("catalog");
  const router = useRouter();
  const [query, setQuery] = React.useState(initialQuery);

  React.useEffect(() => {
    setQuery(initialQuery);
  }, [initialQuery]);

  const navigateWithFilters = (
    nextQuery: string,
    nextTagSlug: string,
    nextServer: GameServer | "",
    nextStock: CatalogStockFilter,
    nextSort: CatalogSort,
    nextPage = 1,
  ) => {
    const params = new URLSearchParams();
    if (nextQuery.trim().length > 0) {
      params.set("q", nextQuery.trim());
    }
    if (nextTagSlug.trim().length > 0) {
      params.set("tag", nextTagSlug.trim());
    }
    if (nextServer.length > 0) {
      params.set("server", nextServer);
    }
    if (nextStock !== "all") {
      params.set("stock", nextStock);
    }
    if (nextSort !== "newest") {
      params.set("sort", nextSort);
    }
    if (nextPage > 1) {
      params.set("page", String(nextPage));
    }
    const qs = params.toString();
    router.push(qs ? `/?${qs}` : "/", { scroll: false });
  };

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    navigateWithFilters(
      query,
      initialTagSlug,
      initialServer,
      initialStock,
      initialSort,
    );
  };

  const handleClearFilters = () => {
    setQuery("");
    navigateWithFilters("", "", "", "all", "newest");
  };

  const hasFilters =
    initialQuery.length > 0 ||
    initialTagSlug.length > 0 ||
    initialServer.length > 0 ||
    initialStock !== "all" ||
    initialSort !== "newest";

  const isInStockForCurrentView = (card: ProfileCardRecord): boolean =>
    initialServer
      ? card.serverStock[initialServer] > 0
      : getTotalServerStock(card.serverStock) > 0;

  const inStockCards = cards.filter(isInStockForCurrentView);
  const outOfStockCards = cards.filter((card) => !isInStockForCurrentView(card));

  const renderCardTile = (card: ProfileCardRecord, outOfStock: boolean) => {
    const availableServers = getAvailableServers(card.serverStock);
    return (
      <Link
        key={card.id}
        href={`/cards/${card.slug}`}
        data-testid={`catalog-card-${card.slug}`}
        className={cn(
          "group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
          outOfStock && "opacity-85 transition-opacity duration-200 hover:opacity-100",
        )}
      >
        <Card
          className={cn(
            "flex h-full flex-col overflow-hidden transition-all duration-150 ease-out group-hover:border-primary/60 group-hover:shadow-[var(--shadow-glow)]",
            outOfStock && "border-border/70 bg-card/75",
          )}
        >
          <div className="relative aspect-[1821/2685] w-full overflow-hidden bg-muted">
            <img
              src={card.previewImageUrl}
              alt={card.title}
              className={cn(
                "h-full w-full object-cover transition-all duration-200 ease-out group-hover:scale-[1.02]",
                outOfStock &&
                  "grayscale-[65%] contrast-[0.95] group-hover:grayscale-0",
              )}
            />
            {outOfStock ? (
              <div
                className="pointer-events-none absolute inset-x-0 top-0 flex justify-end p-2"
                data-testid={`out-of-stock-overlay-${card.slug}`}
              >
                <span className="rounded-full border border-white/15 bg-black/75 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-white shadow-sm backdrop-blur-xs">
                  {t("outOfStock")}
                </span>
              </div>
            ) : null}
          </div>

          <CardHeader className="flex-1 space-y-2 p-3 pb-2">
            <CardTitle className="line-clamp-1 font-display text-base transition-colors duration-150 group-hover:text-primary">
              {card.title}
            </CardTitle>

            <div
              className="flex flex-wrap gap-1"
              aria-label={t("availableServersLabel")}
              data-testid={`card-servers-${card.slug}`}
            >
              {availableServers.length > 0 ? (
                availableServers.map((server) => (
                  <StatusBadge
                    key={server}
                    tone="primary"
                    data-testid={`card-server-badge-${card.slug}-${server.toLowerCase()}`}
                    className="px-1.5 py-0.5 text-[10px] tabular-nums"
                  >
                    {server} ({card.serverStock[server]})
                  </StatusBadge>
                ))
              ) : (
                <StatusBadge
                  tone="neutral"
                  className="px-1.5 py-0.5 text-[10px]"
                >
                  {t("outOfStock")}
                </StatusBadge>
              )}
            </div>

            {card.tags.length > 0 ? (
              <div className="flex flex-wrap gap-1">
                {card.tags.map((tag) => (
                  <Badge
                    key={tag.id}
                    variant="outline"
                    className="px-1.5 py-0.5 text-[10px]"
                  >
                    {tag.name}
                  </Badge>
                ))}
              </div>
            ) : null}
          </CardHeader>

          <CardContent className="border-t border-border p-3 pt-2.5">
            <PriceDisplay
              priceUsdCents={card.priceUsdCents}
              priceVnd={card.priceVnd}
              internationalLabel={t("internationalLabel")}
              vndLabel={t("vndLabel")}
            />
          </CardContent>
        </Card>
      </Link>
    );
  };

  return (
    <section className="space-y-6" aria-labelledby="catalog-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1.5">
          <h1
            id="catalog-heading"
            className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
          >
            {t("sectionTitle")}
          </h1>
          <p
            className="inline-flex items-center gap-1.5 text-sm font-medium text-highlight"
            data-testid="handcrafted-attribution"
          >
            <Sparkles className="size-3.5 shrink-0" aria-hidden="true" />
            <span>{t("handcraftedNote")}</span>
          </p>
          <p
            aria-live="polite"
            className="text-xs text-muted-foreground tabular-nums"
          >
            {t("showingCount", { count: cards.length })}
          </p>
        </div>

        {hasFilters ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleClearFilters}
            data-testid="catalog-clear-filters"
          >
            <X className="size-3.5" aria-hidden="true" />
            <span>{t("clearFilters")}</span>
          </Button>
        ) : null}
      </div>

      <div
        className="rounded-xl border border-border bg-card p-3"
        data-testid="catalog-filter-bar"
      >
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <form
            onSubmit={handleSearchSubmit}
            className="relative sm:col-span-2 lg:col-span-1"
            role="search"
          >
            <button
              type="submit"
              aria-label={t("searchButton")}
              data-testid="catalog-search-btn"
              className="absolute left-1.5 top-1/2 inline-flex size-8 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <Search className="size-4" aria-hidden="true" />
            </button>
            <Input
              type="search"
              maxLength={100}
              value={query}
              onChange={(event) => {
                const nextValue = event.target.value;
                setQuery(nextValue);
                if (nextValue.length === 0 && initialQuery.length > 0) {
                  navigateWithFilters(
                    "",
                    initialTagSlug,
                    initialServer,
                    initialStock,
                    initialSort,
                  );
                }
              }}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              data-testid="catalog-search-input"
              className="pl-10"
            />
          </form>

          <Select
            aria-label={t("stockFilterLabel")}
            data-testid="catalog-stock-select"
            value={initialStock}
            onChange={(event) =>
              navigateWithFilters(
                query,
                initialTagSlug,
                initialServer,
                event.target.value as CatalogStockFilter,
                initialSort,
              )
            }
          >
            <option value="all">{t("stockAll")}</option>
            <option value="in_stock">{t("stockInStock")}</option>
            <option value="out_of_stock">{t("stockOutOfStock")}</option>
          </Select>

          <Select
            aria-label={t("serversFilterLabel")}
            data-testid="catalog-server-select"
            value={initialServer}
            onChange={(event) =>
              navigateWithFilters(
                query,
                initialTagSlug,
                event.target.value as GameServer | "",
                initialStock,
                initialSort,
              )
            }
          >
            <option value="">{t("allServers")}</option>
            {GAME_SERVERS.map((server) => (
              <option key={server} value={server}>
                {server}
              </option>
            ))}
          </Select>

          <Select
            aria-label={t("tagsLabel")}
            data-testid="catalog-tag-select"
            value={initialTagSlug}
            onChange={(event) =>
              navigateWithFilters(
                query,
                event.target.value,
                initialServer,
                initialStock,
                initialSort,
              )
            }
          >
            <option value="">{t("allTags")}</option>
            {tags.map((tag) => (
              <option key={tag.id} value={tag.slug}>
                {tag.name}
              </option>
            ))}
          </Select>

          <Select
            aria-label={t("sortLabel")}
            data-testid="catalog-sort-select"
            value={initialSort}
            onChange={(event) =>
              navigateWithFilters(
                query,
                initialTagSlug,
                initialServer,
                initialStock,
                event.target.value as CatalogSort,
              )
            }
          >
            <option value="newest">{t("sortNewest")}</option>
            <option value="oldest">{t("sortOldest")}</option>
            <option value="price_asc">{t("sortPriceAsc")}</option>
            <option value="price_desc">{t("sortPriceDesc")}</option>
          </Select>
        </div>
      </div>

      {cards.length === 0 ? (
        <EmptyState
          icon={
            hasFilters ? (
              <SearchX className="size-7" />
            ) : (
              <Layers className="size-7" />
            )
          }
          title={hasFilters ? t("emptyTitle") : t("emptyStoreTitle")}
          description={hasFilters ? t("emptyBody") : t("emptyStoreBody")}
          action={
            hasFilters ? (
              <Button
                type="button"
                variant="outline"
                onClick={handleClearFilters}
              >
                <X className="size-4" aria-hidden="true" />
                <span>{t("clearFilters")}</span>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <div className="space-y-10" data-testid="catalog-grid">
          {inStockCards.length > 0 ? (
            <div
              className="space-y-4"
              data-testid="catalog-instock-section"
            >
              <div className="flex items-center gap-2.5">
                <h2 className="font-display text-lg font-bold text-foreground">
                  {t("inStockSectionTitle")}
                </h2>
                <StatusBadge tone="success" className="tabular-nums">
                  {inStockCards.length}
                </StatusBadge>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                {inStockCards.map((card) => renderCardTile(card, false))}
              </div>
            </div>
          ) : null}

          {inStockCards.length > 0 && outOfStockCards.length > 0 ? (
            <Separator />
          ) : null}

          {outOfStockCards.length > 0 ? (
            <div
              className="space-y-4"
              data-testid="catalog-outofstock-section"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <h2 className="font-display text-lg font-bold text-muted-foreground">
                    {t("outOfStockSectionTitle")}
                  </h2>
                  <StatusBadge tone="neutral" className="tabular-nums">
                    {outOfStockCards.length}
                  </StatusBadge>
                </div>
                <p className="text-xs text-muted-foreground">
                  {t("outOfStockSectionHint")}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                {outOfStockCards.map((card) => renderCardTile(card, true))}
              </div>
            </div>
          ) : null}

          {pagination && pagination.totalPages > 1 ? (
            <nav
              aria-label={t("pagination.label")}
              className="flex items-center justify-center gap-4 pt-2"
              data-testid="catalog-pagination"
            >
              <Button
                type="button"
                variant="outline"
                disabled={pagination.page <= 1}
                onClick={() =>
                  navigateWithFilters(
                    initialQuery,
                    initialTagSlug,
                    initialServer,
                    initialStock,
                    initialSort,
                    pagination.page - 1,
                  )
                }
              >
                {t("pagination.previous")}
              </Button>
              <span className="text-sm tabular-nums text-muted-foreground">
                {t("pagination.pageOf", {
                  page: pagination.page,
                  totalPages: pagination.totalPages,
                })}
              </span>
              <Button
                type="button"
                variant="outline"
                disabled={!pagination.hasMore}
                onClick={() =>
                  navigateWithFilters(
                    initialQuery,
                    initialTagSlug,
                    initialServer,
                    initialStock,
                    initialSort,
                    pagination.page + 1,
                  )
                }
              >
                {t("pagination.next")}
              </Button>
            </nav>
          ) : null}
        </div>
      )}
    </section>
  );
}
