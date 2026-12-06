"use client";

import * as React from "react";
import { Search, Server, Tag as TagIcon, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { PriceDisplay } from "@/components/price-display";
import { Link, useRouter } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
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
}

export function CatalogBrowser({
  cards,
  tags,
  initialQuery,
  initialTagSlug,
  initialServer,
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
    const qs = params.toString();
    router.push(qs ? `/?${qs}` : "/");
  };

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    navigateWithFilters(query, initialTagSlug, initialServer);
  };

  const hasFilters =
    initialQuery.length > 0 ||
    initialTagSlug.length > 0 ||
    initialServer.length > 0;

  return (
    <section className="space-y-6" aria-labelledby="catalog-heading">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h2
            id="catalog-heading"
            className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-foreground sm:text-3xl"
          >
            {t("sectionTitle")}
          </h2>
        </div>

        <form
          onSubmit={handleSearchSubmit}
          className="flex w-full max-w-md items-center gap-2"
          role="search"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              type="search"
              maxLength={100}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder={t("searchPlaceholder")}
              aria-label={t("searchPlaceholder")}
              data-testid="catalog-search-input"
              className="pl-9"
            />
          </div>
          <Button type="submit" size="default" data-testid="catalog-search-btn">
            {t("searchButton")}
          </Button>
        </form>
      </div>

      <div className="space-y-3">
        <div
          className="flex flex-wrap items-center gap-2"
          role="group"
          aria-label={t("serversFilterLabel")}
        >
          <button
            type="button"
            onClick={() => navigateWithFilters(query, initialTagSlug, "")}
            aria-pressed={initialServer === ""}
            data-testid="server-filter-all"
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              initialServer === ""
                ? "border-primary bg-primary text-primary-foreground"
                : "border-border bg-card/70 text-muted-foreground hover:text-foreground",
            )}
          >
            <Server className="h-3 w-3" aria-hidden="true" />
            <span>{t("allServers")}</span>
          </button>

          {GAME_SERVERS.map((server) => {
            const active = initialServer === server;
            return (
              <button
                key={server}
                type="button"
                onClick={() =>
                  navigateWithFilters(
                    query,
                    initialTagSlug,
                    active ? "" : server,
                  )
                }
                aria-pressed={active}
                data-testid={`server-filter-${server.toLowerCase()}`}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-card/70 text-muted-foreground hover:text-foreground",
                )}
              >
                <span>{server}</span>
              </button>
            );
          })}
        </div>

        {tags.length > 0 || hasFilters ? (
          <div
            className="flex flex-wrap items-center gap-2"
            role="group"
            aria-label={t("tagsLabel")}
          >
            {tags.length > 0 ? (
              <>
                <button
                  type="button"
                  onClick={() => navigateWithFilters(query, "", initialServer)}
                  aria-pressed={initialTagSlug === ""}
                  data-testid="tag-filter-all"
                  className={cn(
                    "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    initialTagSlug === ""
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card/70 text-muted-foreground hover:text-foreground",
                  )}
                >
                  {t("allTags")}
                </button>

                {tags.map((tag) => {
                  const active = initialTagSlug === tag.slug;
                  return (
                    <button
                      key={tag.id}
                      type="button"
                      onClick={() =>
                        navigateWithFilters(
                          query,
                          active ? "" : tag.slug,
                          initialServer,
                        )
                      }
                      aria-pressed={active}
                      data-testid={`tag-filter-${tag.slug}`}
                      className={cn(
                        "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-primary bg-primary text-primary-foreground"
                          : "border-border bg-card/70 text-muted-foreground hover:text-foreground",
                      )}
                    >
                      <TagIcon className="h-3 w-3" aria-hidden="true" />
                      <span>{tag.name}</span>
                    </button>
                  );
                })}
              </>
            ) : null}

            {hasFilters ? (
              <button
                type="button"
                onClick={() => {
                  setQuery("");
                  navigateWithFilters("", "", "");
                }}
                data-testid="catalog-clear-filters"
                className="inline-flex cursor-pointer items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium text-muted-foreground hover:text-foreground"
              >
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("clearFilters")}</span>
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {cards.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>
              {hasFilters ? t("emptyTitle") : t("emptyStoreTitle")}
            </CardTitle>
            <p className="text-sm text-muted-foreground">
              {hasFilters ? t("emptyBody") : t("emptyStoreBody")}
            </p>
          </CardHeader>
        </Card>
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
                className="group block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Card className="flex h-full flex-col overflow-hidden transition-colors duration-200 group-hover:border-primary/80">
                  <div className="relative aspect-[16/9] w-full overflow-hidden bg-background/60">
                    <img
                      src={card.previewImageUrl}
                      alt={card.title}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                  </div>

                  <CardHeader className="flex-1 space-y-2.5 pb-3">
                    <CardTitle className="line-clamp-1 text-lg group-hover:text-secondary">
                      {card.title}
                    </CardTitle>

                    <div
                      className="flex flex-wrap gap-1.5"
                      aria-label={t("availableServersLabel")}
                      data-testid={`card-servers-${card.slug}`}
                    >
                      {availableServers.length > 0 ? (
                        availableServers.map((server) => (
                          <Badge
                            key={server}
                            variant="default"
                            data-testid={`card-server-badge-${card.slug}-${server.toLowerCase()}`}
                            className="px-2 py-0.5 text-[11px]"
                          >
                            {server} ({card.serverStock[server]})
                          </Badge>
                        ))
                      ) : (
                        <Badge
                          variant="outline"
                          className="px-2 py-0.5 text-[11px] opacity-70"
                        >
                          {t("outOfStock")}
                        </Badge>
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

                  <CardContent className="border-t border-border/40 pt-4">
                    <PriceDisplay
                      priceUsdCents={card.priceUsdCents}
                      priceVnd={card.priceVnd}
                      internationalLabel={t("internationalLabel")}
                      vietqrLabel={t("vietqrLabel")}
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
