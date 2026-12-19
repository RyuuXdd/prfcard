"use client";

import * as React from "react";
import { Layers, Search, SearchX, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { PriceDisplay } from "@/components/price-display";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Link, useRouter } from "@/i18n/navigation";
import type { CatalogSort } from "@/modules/catalog/catalog.schemas";
import type {
  ProfileCardRecord,
  TagRecord,
} from "@/modules/catalog/catalog.service";
import {
  GAME_SERVERS,
  getAvailableServers,
  type GameServer,
} from "@/shared/domain/game-server";

export interface CatalogBrowserProps {
  cards: ProfileCardRecord[];
  tags: TagRecord[];
  initialQuery: string;
  initialTagSlug: string;
  initialServer: GameServer | "";
  initialSort?: CatalogSort;
}

export function CatalogBrowser({
  cards,
  tags,
  initialQuery,
  initialTagSlug,
  initialServer,
  initialSort = "newest",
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
    nextSort: CatalogSort,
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
    if (nextSort !== "newest") {
      params.set("sort", nextSort);
    }
    const qs = params.toString();
    router.push(qs ? `/?${qs}` : "/", { scroll: false });
  };

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    navigateWithFilters(query, initialTagSlug, initialServer, initialSort);
  };

  const handleClearFilters = () => {
    setQuery("");
    navigateWithFilters("", "", "", "newest");
  };

  const hasFilters =
    initialQuery.length > 0 ||
    initialTagSlug.length > 0 ||
    initialServer.length > 0 ||
    initialSort !== "newest";

  return (
    <section className="space-y-6" aria-labelledby="catalog-heading">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <h1
            id="catalog-heading"
            className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
          >
            {t("sectionTitle")}
          </h1>
          <p
            aria-live="polite"
            className="text-sm text-muted-foreground tabular-nums"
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
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <form
            onSubmit={handleSearchSubmit}
            className="relative"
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
            aria-label={t("serversFilterLabel")}
            data-testid="catalog-server-select"
            value={initialServer}
            onChange={(event) =>
              navigateWithFilters(
                query,
                initialTagSlug,
                event.target.value as GameServer | "",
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
        <div
          className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3"
          data-testid="catalog-grid"
        >
          {cards.map((card) => {
            const availableServers = getAvailableServers(card.serverStock);
            return (
              <Link
                key={card.id}
                href={`/cards/${card.slug}`}
                data-testid={`catalog-card-${card.slug}`}
                className="group block rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Card className="flex h-full flex-col overflow-hidden transition-all duration-150 ease-out group-hover:border-primary/60 group-hover:shadow-[var(--shadow-glow)]">
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-muted">
                    <img
                      src={card.previewImageUrl}
                      alt={card.title}
                      className="h-full w-full object-cover transition-transform duration-200 ease-out group-hover:scale-[1.02]"
                    />
                  </div>

                  <CardHeader className="flex-1 space-y-2.5 pb-3">
                    <CardTitle className="line-clamp-1 text-lg transition-colors duration-150 group-hover:text-primary">
                      {card.title}
                    </CardTitle>

                    <div
                      className="flex flex-wrap gap-1.5"
                      aria-label={t("availableServersLabel")}
                      data-testid={`card-servers-${card.slug}`}
                    >
                      {availableServers.length > 0 ? (
                        availableServers.map((server) => (
                          <StatusBadge
                            key={server}
                            tone="primary"
                            data-testid={`card-server-badge-${card.slug}-${server.toLowerCase()}`}
                            className="px-2 py-0.5 text-[11px] tabular-nums"
                          >
                            {server} ({card.serverStock[server]})
                          </StatusBadge>
                        ))
                      ) : (
                        <StatusBadge
                          tone="neutral"
                          className="px-2 py-0.5 text-[11px]"
                        >
                          {t("outOfStock")}
                        </StatusBadge>
                      )}
                    </div>

                    {card.tags.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {card.tags.map((tag) => (
                          <Badge
                            key={tag.id}
                            variant="outline"
                            className="px-2 py-0.5 text-[11px]"
                          >
                            {tag.name}
                          </Badge>
                        ))}
                      </div>
                    ) : null}
                  </CardHeader>

                  <CardContent className="border-t border-border pt-4">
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
          })}
        </div>
      )}
    </section>
  );
}
