"use client";

import * as React from "react";
import {
  ChevronDown,
  ChevronUp,
  Layers,
  Search,
  SearchX,
  Server,
  Tag as TagIcon,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { PriceDisplay } from "@/components/price-display";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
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

const DEFAULT_VISIBLE_TAG_COUNT = 6;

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
  const [tagsExpanded, setTagsExpanded] = React.useState(false);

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
    router.push(qs ? `/?${qs}` : "/", { scroll: false });
  };

  const visibleTags = React.useMemo(() => {
    if (tagsExpanded || tags.length <= DEFAULT_VISIBLE_TAG_COUNT) {
      return tags;
    }
    const base = tags.slice(0, DEFAULT_VISIBLE_TAG_COUNT);
    if (
      initialTagSlug &&
      !base.some((tag) => tag.slug === initialTagSlug)
    ) {
      const activeTag = tags.find((tag) => tag.slug === initialTagSlug);
      if (activeTag) {
        return [...base, activeTag];
      }
    }
    return base;
  }, [tags, tagsExpanded, initialTagSlug]);

  const hiddenTagCount = Math.max(0, tags.length - visibleTags.length);
  const canToggleTags = tags.length > DEFAULT_VISIBLE_TAG_COUNT;

  const handleSearchSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    navigateWithFilters(query, initialTagSlug, initialServer);
  };

  const handleClearFilters = () => {
    setQuery("");
    navigateWithFilters("", "", "");
  };

  const hasFilters =
    initialQuery.length > 0 ||
    initialTagSlug.length > 0 ||
    initialServer.length > 0;

  return (
    <section className="space-y-6" aria-labelledby="catalog-heading">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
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

        <form
          onSubmit={handleSearchSubmit}
          className="flex w-full max-w-md items-center gap-2"
          role="search"
        >
          <div className="relative flex-1">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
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

      <div className="space-y-3 rounded-xl border border-border bg-card p-4">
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
              "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              initialServer === ""
                ? "border-primary bg-primary text-primary-foreground shadow-sm"
                : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
            )}
          >
            <Server className="size-3.5" aria-hidden="true" />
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
                  "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                  active
                    ? "border-primary bg-primary text-primary-foreground shadow-sm"
                    : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                )}
              >
                <span>{server}</span>
              </button>
            );
          })}
        </div>

        {tags.length > 0 || hasFilters ? (
          <div
            className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3"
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
                    "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    initialTagSlug === ""
                      ? "border-highlight bg-highlight/15 text-highlight"
                      : "border-border bg-background text-muted-foreground hover:border-highlight/40 hover:text-foreground",
                  )}
                >
                  {t("allTags")}
                </button>

                {visibleTags.map((tag) => {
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
                        "inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                        active
                          ? "border-highlight bg-highlight/15 text-highlight"
                          : "border-border bg-background text-muted-foreground hover:border-highlight/40 hover:text-foreground",
                      )}
                    >
                      <TagIcon className="size-3.5" aria-hidden="true" />
                      <span>{tag.name}</span>
                    </button>
                  );
                })}

                {canToggleTags ? (
                  <button
                    type="button"
                    onClick={() => setTagsExpanded((prev) => !prev)}
                    aria-expanded={tagsExpanded}
                    data-testid="tag-filter-toggle-expand"
                    className="inline-flex min-h-10 cursor-pointer items-center gap-1 rounded-full border border-dashed border-border bg-background px-3.5 py-1.5 text-xs font-semibold text-muted-foreground transition-colors duration-150 hover:border-highlight/40 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {tagsExpanded ? (
                      <>
                        <span>{t("showLessTags")}</span>
                        <ChevronUp className="size-3.5" aria-hidden="true" />
                      </>
                    ) : (
                      <>
                        <span>{t("showMoreTags", { count: hiddenTagCount })}</span>
                        <ChevronDown className="size-3.5" aria-hidden="true" />
                      </>
                    )}
                  </button>
                ) : null}
              </>
            ) : null}

            {hasFilters ? (
              <button
                type="button"
                onClick={handleClearFilters}
                data-testid="catalog-clear-filters"
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <X className="size-3.5" aria-hidden="true" />
                <span>{t("clearFilters")}</span>
              </button>
            ) : null}
          </div>
        ) : null}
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
