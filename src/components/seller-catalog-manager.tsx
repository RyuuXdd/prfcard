"use client";

import * as React from "react";
import {
  AlertCircle,
  Archive,
  Check,
  ExternalLink,
  Layers,
  Pencil,
  Plus,
  RefreshCw,
  RotateCcw,
  Search,
  SearchX,
  Tag as TagIcon,
  Trash2,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { PriceDisplay } from "@/components/price-display";
import {
  SellerCardFormDialog,
  type CardFormDialogMode,
} from "@/components/seller-card-form-dialog";
import { SellerHoldersManager } from "@/components/seller-holders-manager";
import {
  SELLER_WORKSPACE_TABS,
  type SellerWorkspaceTab,
} from "@/components/seller-workspace-tabs";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Link } from "@/i18n/navigation";
import { readApiErrorMessage } from "@/lib/http-client";
import { cn } from "@/lib/utils";
import type {
  CatalogSort,
  CatalogStockFilter,
} from "@/modules/catalog/catalog.schemas";
import type {
  ProfileCardRecord,
  TagRecord,
} from "@/modules/catalog/catalog.service";
import type { HolderAccountRecord } from "@/modules/inventory/inventory.service";
import {
  GAME_SERVERS,
  getAvailableServers,
  getTotalServerStock,
  type GameServer,
} from "@/shared/domain/game-server";

export type { SellerWorkspaceTab };

type VisibilityFilter = "all" | "active" | "archived";

export interface SellerCatalogManagerProps {
  initialCards: ProfileCardRecord[];
  initialTags: TagRecord[];
  initialHolderAccounts: HolderAccountRecord[];
  initialTab?: SellerWorkspaceTab;
}

const readResponseError = readApiErrorMessage;

export function SellerCatalogManager({
  initialCards,
  initialTags,
  initialHolderAccounts,
  initialTab = "cards",
}: SellerCatalogManagerProps) {
  const t = useTranslations("seller");
  const tCatalog = useTranslations("catalog");
  const tCommon = useTranslations("common");

  const [activeTab, setActiveTab] =
    React.useState<SellerWorkspaceTab>(initialTab);
  const [cards, setCards] = React.useState<ProfileCardRecord[]>(initialCards);
  const [tags, setTags] = React.useState<TagRecord[]>(initialTags);
  const [holderAccounts, setHolderAccounts] = React.useState<
    HolderAccountRecord[]
  >(initialHolderAccounts);
  const [error, setError] = React.useState<string | null>(null);

  // Seller cards filter state (mirrors homepage dropdowns + visibility)
  const [searchQuery, setSearchQuery] = React.useState("");
  const [stockFilter, setStockFilter] =
    React.useState<CatalogStockFilter>("all");
  const [serverFilter, setServerFilter] = React.useState<GameServer | "">("");
  const [tagFilter, setTagFilter] = React.useState("");
  const [sortBy, setSortBy] = React.useState<CatalogSort>("newest");
  const [visibilityFilter, setVisibilityFilter] =
    React.useState<VisibilityFilter>("all");

  // Card Create / Edit / Refill Modal state (opens over current scroll position)
  const [dialogOpen, setDialogOpen] = React.useState(false);
  const [dialogMode, setDialogMode] =
    React.useState<CardFormDialogMode>("create");
  const [dialogCardId, setDialogCardId] = React.useState<string | null>(null);

  // Permanent Hard Delete confirmation dialog state
  const [deletingCard, setDeletingCard] =
    React.useState<ProfileCardRecord | null>(null);
  const [deletingInFlight, setDeletingInFlight] = React.useState(false);

  // Tag CRUD state
  const [newTagName, setNewTagName] = React.useState("");
  const [editingTagId, setEditingTagId] = React.useState<string | null>(null);
  const [editingTagName, setEditingTagName] = React.useState("");

  const fetchCards = async () => {
    const res = await fetch("/api/seller/cards", { credentials: "include" });
    if (res.ok) {
      const data = (await res.json()) as { cards: ProfileCardRecord[] };
      setCards(data.cards);
    }
  };
  const fetchTags = async () => {
    const res = await fetch("/api/seller/tags", { credentials: "include" });
    if (res.ok) {
      const data = (await res.json()) as { tags: TagRecord[] };
      setTags(data.tags);
    }
  };
  const fetchHolders = async () => {
    const res = await fetch("/api/seller/holder-accounts", {
      credentials: "include",
    });
    if (res.ok) {
      const data = (await res.json()) as {
        holderAccounts: HolderAccountRecord[];
      };
      setHolderAccounts(data.holderAccounts);
    }
  };

  const refreshAll = async () => {
    await Promise.all([fetchCards(), fetchTags(), fetchHolders()]);
  };

  const openCreateDialog = () => {
    setError(null);
    setDialogMode("create");
    setDialogCardId(null);
    setDialogOpen(true);
  };

  const openCardDialog = (cardId: string, mode: "edit" | "refill") => {
    setError(null);
    setDialogMode(mode);
    setDialogCardId(cardId);
    setDialogOpen(true);
  };

  const dialogCard = React.useMemo(
    () =>
      dialogCardId ? (cards.find((c) => c.id === dialogCardId) ?? null) : null,
    [cards, dialogCardId],
  );

  const handleArchiveCard = async (cardId: string) => {
    setError(null);
    const response = await fetch(`/api/seller/cards/${cardId}`, {
      method: "DELETE",
      credentials: "include",
    });
    if (!response.ok) {
      setError(await readResponseError(response, t("errors.archiveCard")));
      return;
    }
    await refreshAll();
  };

  const handleRestoreCard = async (cardId: string) => {
    setError(null);
    const response = await fetch(`/api/seller/cards/${cardId}/restore`, {
      method: "POST",
      credentials: "include",
    });
    if (!response.ok) {
      setError(await readResponseError(response, t("errors.restoreCard")));
      return;
    }
    await refreshAll();
  };

  const handleConfirmHardDelete = async () => {
    if (!deletingCard) {
      return;
    }
    setError(null);
    setDeletingInFlight(true);
    try {
      const response = await fetch(
        `/api/seller/cards/${deletingCard.id}?permanent=true`,
        {
          method: "DELETE",
          credentials: "include",
        },
      );
      if (!response.ok) {
        setError(await readResponseError(response, t("errors.deleteCard")));
        return;
      }
      setDeletingCard(null);
      await refreshAll();
    } finally {
      setDeletingInFlight(false);
    }
  };

  const handleCreateTag = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const response = await fetch("/api/seller/tags", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: newTagName }),
      credentials: "include",
    });

    if (!response.ok) {
      setError(await readResponseError(response, t("errors.createTag")));
      return;
    }

    setNewTagName("");
    await refreshAll();
  };

  const handleUpdateTag = async (tagId: string) => {
    setError(null);
    const response = await fetch(`/api/seller/tags/${tagId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: editingTagName }),
      credentials: "include",
    });

    if (!response.ok) {
      setError(await readResponseError(response, t("errors.updateTag")));
      return;
    }

    setEditingTagId(null);
    setEditingTagName("");
    await refreshAll();
  };

  const handleDeleteTag = async (tagId: string) => {
    setError(null);
    const response = await fetch(`/api/seller/tags/${tagId}`, {
      method: "DELETE",
      credentials: "include",
    });

    if (!response.ok) {
      setError(await readResponseError(response, t("errors.deleteTag")));
      return;
    }

    await refreshAll();
  };

  const isInStockForFilter = React.useCallback(
    (card: ProfileCardRecord): boolean =>
      serverFilter
        ? card.serverStock[serverFilter] > 0
        : getTotalServerStock(card.serverStock) > 0,
    [serverFilter],
  );

  const filteredCards = React.useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = cards.filter((card) => {
      if (visibilityFilter === "active" && card.archivedAt !== null) {
        return false;
      }
      if (visibilityFilter === "archived" && card.archivedAt === null) {
        return false;
      }
      if (tagFilter && !card.tags.some((tag) => tag.slug === tagFilter)) {
        return false;
      }
      if (serverFilter) {
        const hasInstanceOnServer = (card.instances ?? []).some(
          (inst) => inst.gameServer === serverFilter,
        );
        if (stockFilter === "in_stock" && card.serverStock[serverFilter] <= 0) {
          return false;
        }
        if (
          stockFilter === "out_of_stock" &&
          card.serverStock[serverFilter] > 0
        ) {
          return false;
        }
        if (stockFilter === "all" && !hasInstanceOnServer) {
          return false;
        }
      } else {
        const total = getTotalServerStock(card.serverStock);
        if (stockFilter === "in_stock" && total <= 0) {
          return false;
        }
        if (stockFilter === "out_of_stock" && total > 0) {
          return false;
        }
      }
      if (q.length > 0) {
        const matchesTitle = card.title.toLowerCase().includes(q);
        const matchesDesc = card.description.toLowerCase().includes(q);
        const matchesTag = card.tags.some((tag) =>
          tag.name.toLowerCase().includes(q),
        );
        const matchesHolder = (card.instances ?? []).some((inst) =>
          inst.holderInGameName.toLowerCase().includes(q),
        );
        if (!matchesTitle && !matchesDesc && !matchesTag && !matchesHolder) {
          return false;
        }
      }
      return true;
    });

    const sorted = [...list];
    sorted.sort((a, b) => {
      const aTime = new Date(a.createdAt).getTime();
      const bTime = new Date(b.createdAt).getTime();
      if (sortBy === "oldest") {
        return aTime - bTime;
      }
      if (sortBy === "price_asc") {
        return a.priceUsdCents - b.priceUsdCents || bTime - aTime;
      }
      if (sortBy === "price_desc") {
        return b.priceUsdCents - a.priceUsdCents || bTime - aTime;
      }
      return bTime - aTime;
    });

    return sorted;
  }, [
    cards,
    searchQuery,
    stockFilter,
    serverFilter,
    tagFilter,
    sortBy,
    visibilityFilter,
  ]);

  const inStockCards = filteredCards.filter(isInStockForFilter);
  const outOfStockCards = filteredCards.filter(
    (card) => !isInStockForFilter(card),
  );

  const hasCardFilters =
    searchQuery.trim().length > 0 ||
    stockFilter !== "all" ||
    serverFilter !== "" ||
    tagFilter !== "" ||
    sortBy !== "newest" ||
    visibilityFilter !== "all";

  const clearCardFilters = () => {
    setSearchQuery("");
    setStockFilter("all");
    setServerFilter("");
    setTagFilter("");
    setSortBy("newest");
    setVisibilityFilter("all");
  };

  const tabLabels: Record<SellerWorkspaceTab, string> = {
    cards: t("tabs.cards"),
    holders: t("tabs.holders"),
    tags: t("tabs.tags"),
  };

  const renderSellerCardTile = (card: ProfileCardRecord, outOfStock: boolean) => {
    const archived = card.archivedAt !== null;
    const availableServers = getAvailableServers(card.serverStock);
    return (
      <Card
        key={card.id}
        data-testid={`seller-card-${card.slug}`}
        className={cn(
          "flex h-full flex-col overflow-hidden",
          (archived || outOfStock) && "border-border/75",
          archived && "opacity-70",
        )}
      >
        <div className="relative aspect-[1821/2685] w-full overflow-hidden bg-muted">
          <img
            src={card.previewImageUrl}
            alt={card.title}
            className={cn(
              "h-full w-full object-cover transition-all duration-200",
              outOfStock && "grayscale-[65%] contrast-[0.95]",
            )}
          />
          <div className="pointer-events-none absolute inset-x-0 top-0 flex items-center justify-between gap-1.5 p-2">
            <StatusBadge
              tone={archived ? "neutral" : "success"}
              className="px-2 py-0.5 text-[10px] shadow-xs"
            >
              {archived ? t("cards.statusArchived") : t("cards.statusActive")}
            </StatusBadge>
            {outOfStock ? (
              <span className="rounded-full border border-white/15 bg-black/75 px-2 py-0.5 text-[10px] font-semibold text-white backdrop-blur-xs">
                {tCatalog("outOfStock")}
              </span>
            ) : null}
          </div>
        </div>

        <CardHeader className="flex-1 space-y-2 p-3 pb-2">
          <CardTitle className="font-display text-base">{card.title}</CardTitle>

          <div className="flex flex-wrap gap-1">
            {availableServers.length > 0 ? (
              availableServers.map((srv) => (
                <StatusBadge
                  key={srv}
                  tone="primary"
                  className="px-1.5 py-0.5 text-[10px] tabular-nums"
                >
                  {srv} ({card.serverStock[srv]})
                </StatusBadge>
              ))
            ) : (
              <StatusBadge tone="neutral" className="px-1.5 py-0.5 text-[10px]">
                {tCatalog("outOfStock")}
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

        <CardContent className="space-y-3 border-t border-border p-3 pt-2.5">
          <PriceDisplay
            priceUsdCents={card.priceUsdCents}
            priceVnd={card.priceVnd}
            internationalLabel={tCatalog("internationalLabel")}
            vndLabel={tCatalog("vndLabel")}
          />

          <div className="flex flex-wrap items-center gap-1.5 pt-1">
            {outOfStock && !archived ? (
              <Button
                type="button"
                size="sm"
                variant="default"
                data-testid={`refill-card-${card.slug}`}
                onClick={() => openCardDialog(card.id, "refill")}
                className="h-8 px-2.5 text-xs"
              >
                <RefreshCw className="size-3" aria-hidden="true" />
                <span>{t("cards.refillAction")}</span>
              </Button>
            ) : null}

            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid={`edit-card-${card.slug}`}
              onClick={() => openCardDialog(card.id, "edit")}
              className="h-8 px-2.5 text-xs"
            >
              <Pencil className="size-3" aria-hidden="true" />
              <span>{t("cards.editAction")}</span>
            </Button>

            {!archived ? (
              <>
                <Link
                  href={`/cards/${card.slug}`}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "sm" }),
                    "h-8 px-2.5 text-xs",
                  )}
                >
                  <ExternalLink className="size-3" aria-hidden="true" />
                  <span>{t("cards.viewAction")}</span>
                </Link>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid={`archive-card-${card.slug}`}
                  onClick={() => void handleArchiveCard(card.id)}
                  className="h-8 px-2.5 text-xs"
                >
                  <Archive className="size-3" aria-hidden="true" />
                  <span>{t("cards.archiveAction")}</span>
                </Button>
              </>
            ) : (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                data-testid={`restore-card-${card.slug}`}
                onClick={() => void handleRestoreCard(card.id)}
                className="h-8 px-2.5 text-xs"
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                <span>{t("cards.restoreAction")}</span>
              </Button>
            )}

            <Button
              type="button"
              size="sm"
              variant="destructive"
              data-testid={`delete-card-${card.slug}`}
              onClick={() => setDeletingCard(card)}
              className="h-8 px-2.5 text-xs"
            >
              <Trash2 className="size-3" aria-hidden="true" />
              <span>{t("cards.deleteAction")}</span>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  };

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label={t("tabs.ariaLabel")}
        className="flex w-full gap-1 overflow-x-auto rounded-xl border border-border bg-card p-1"
      >
        {SELLER_WORKSPACE_TABS.map((tab) => (
          <button
            key={tab}
            type="button"
            role="tab"
            aria-selected={activeTab === tab}
            data-testid={`seller-tab-${tab}`}
            onClick={() => {
              setActiveTab(tab);
              setError(null);
            }}
            className={cn(
              "inline-flex min-h-11 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-lg px-4 py-2 text-sm font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              activeTab === tab
                ? "bg-primary text-primary-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {tabLabels[tab]}
          </button>
        ))}
      </div>

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/50 bg-destructive/15 px-4 py-3 text-sm text-foreground"
        >
          <AlertCircle
            className="mt-0.5 size-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      ) : null}

      {activeTab === "holders" ? (
        <SellerHoldersManager
          holderAccounts={holderAccounts}
          onHoldersChanged={refreshAll}
          onOpenCardEdit={(profileCardId, mode) =>
            openCardDialog(profileCardId, mode)
          }
        />
      ) : activeTab === "tags" ? (
        <Card>
          <CardHeader>
            <CardTitle>{t("tags.title")}</CardTitle>
            <CardDescription>{t("tags.subtitle")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-6">
            <form onSubmit={handleCreateTag} className="flex flex-wrap gap-2">
              <Input
                value={newTagName}
                onChange={(event) => setNewTagName(event.target.value)}
                placeholder={t("tags.newTagPlaceholder")}
                aria-label={t("tags.newTagPlaceholder")}
                data-testid="new-tag-input"
                className="max-w-xs"
                required
              />
              <Button type="submit" data-testid="add-tag-btn">
                <Plus className="size-4" aria-hidden="true" />
                <span>{t("tags.addButton")}</span>
              </Button>
            </form>

            {tags.length === 0 ? (
              <EmptyState
                icon={<TagIcon className="size-7" />}
                title={t("tags.title")}
                description={t("tags.empty")}
              />
            ) : (
              <ul className="divide-y divide-border rounded-xl border border-border bg-muted/25">
                {tags.map((tag) => (
                  <li
                    key={tag.id}
                    data-testid={`tag-row-${tag.slug}`}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    {editingTagId === tag.id ? (
                      <div className="flex flex-1 flex-wrap items-center gap-2">
                        <Input
                          value={editingTagName}
                          onChange={(event) =>
                            setEditingTagName(event.target.value)
                          }
                          aria-label={t("tags.editButton")}
                          className="max-w-xs"
                        />
                        <Button
                          type="button"
                          size="default"
                          onClick={() => void handleUpdateTag(tag.id)}
                        >
                          <Check className="size-4" aria-hidden="true" />
                          <span>{t("tags.saveButton")}</span>
                        </Button>
                        <Button
                          type="button"
                          size="default"
                          variant="ghost"
                          onClick={() => setEditingTagId(null)}
                        >
                          {t("tags.cancelButton")}
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="flex items-center gap-2">
                          <TagIcon
                            className="size-4 text-highlight"
                            aria-hidden="true"
                          />
                          <span className="font-medium text-foreground">
                            {tag.name}
                          </span>
                          <span className="text-xs text-muted-foreground">
                            ({tag.slug})
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => {
                              setEditingTagId(tag.id);
                              setEditingTagName(tag.name);
                            }}
                          >
                            <Pencil className="size-3.5" aria-hidden="true" />
                            <span>{t("tags.editButton")}</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            onClick={() => void handleDeleteTag(tag.id)}
                          >
                            <Trash2 className="size-3.5" aria-hidden="true" />
                            <span>{t("tags.deleteButton")}</span>
                          </Button>
                        </div>
                      </>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : (
        <section className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <h2 className="font-display text-xl font-bold text-foreground tabular-nums">
                {t("cards.listTitle")} ({filteredCards.length})
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {hasCardFilters ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={clearCardFilters}
                  data-testid="seller-clear-filters"
                >
                  <X className="size-3.5" aria-hidden="true" />
                  <span>{tCatalog("clearFilters")}</span>
                </Button>
              ) : null}

              <Button
                type="button"
                onClick={openCreateDialog}
                data-testid="open-create-card-btn"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{t("cards.newCardButton")}</span>
              </Button>
            </div>
          </div>

          <div
            className="rounded-xl border border-border bg-card p-3"
            data-testid="seller-cards-filter-bar"
          >
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
              <div className="relative sm:col-span-2 lg:col-span-1">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(event) => setSearchQuery(event.target.value)}
                  placeholder={tCatalog("searchPlaceholder")}
                  aria-label={tCatalog("searchPlaceholder")}
                  data-testid="seller-search-input"
                  className="pl-9"
                />
              </div>

              <Select
                aria-label={tCatalog("stockFilterLabel")}
                data-testid="seller-stock-select"
                value={stockFilter}
                onChange={(event) =>
                  setStockFilter(event.target.value as CatalogStockFilter)
                }
              >
                <option value="all">{tCatalog("stockAll")}</option>
                <option value="in_stock">{tCatalog("stockInStock")}</option>
                <option value="out_of_stock">
                  {tCatalog("stockOutOfStock")}
                </option>
              </Select>

              <Select
                aria-label={tCatalog("serversFilterLabel")}
                data-testid="seller-server-select"
                value={serverFilter}
                onChange={(event) =>
                  setServerFilter(event.target.value as GameServer | "")
                }
              >
                <option value="">{tCatalog("allServers")}</option>
                {GAME_SERVERS.map((server) => (
                  <option key={server} value={server}>
                    {server}
                  </option>
                ))}
              </Select>

              <Select
                aria-label={tCatalog("tagsLabel")}
                data-testid="seller-tag-select"
                value={tagFilter}
                onChange={(event) => setTagFilter(event.target.value)}
              >
                <option value="">{tCatalog("allTags")}</option>
                {tags.map((tag) => (
                  <option key={tag.id} value={tag.slug}>
                    {tag.name}
                  </option>
                ))}
              </Select>

              <Select
                aria-label={tCatalog("sortLabel")}
                data-testid="seller-sort-select"
                value={sortBy}
                onChange={(event) =>
                  setSortBy(event.target.value as CatalogSort)
                }
              >
                <option value="newest">{tCatalog("sortNewest")}</option>
                <option value="oldest">{tCatalog("sortOldest")}</option>
                <option value="price_asc">{tCatalog("sortPriceAsc")}</option>
                <option value="price_desc">{tCatalog("sortPriceDesc")}</option>
              </Select>

              <Select
                aria-label={t("cards.visibilityLabel")}
                data-testid="seller-visibility-select"
                value={visibilityFilter}
                onChange={(event) =>
                  setVisibilityFilter(event.target.value as VisibilityFilter)
                }
              >
                <option value="all">{t("cards.visibilityAll")}</option>
                <option value="active">{t("cards.visibilityActive")}</option>
                <option value="archived">
                  {t("cards.visibilityArchived")}
                </option>
              </Select>
            </div>
          </div>

          {filteredCards.length === 0 ? (
            <EmptyState
              icon={
                hasCardFilters ? (
                  <SearchX className="size-7" />
                ) : (
                  <Layers className="size-7" />
                )
              }
              title={t("cards.listTitle")}
              description={
                cards.length === 0 ? t("cards.emptyAll") : t("cards.empty")
              }
              action={
                hasCardFilters ? (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={clearCardFilters}
                  >
                    <X className="size-4" aria-hidden="true" />
                    <span>{tCatalog("clearFilters")}</span>
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="space-y-8">
              {inStockCards.length > 0 ? (
                <div
                  className="space-y-3"
                  data-testid="seller-instock-section"
                >
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-base font-bold text-foreground">
                      {tCatalog("inStockSectionTitle")}
                    </h3>
                    <StatusBadge tone="success" className="tabular-nums">
                      {inStockCards.length}
                    </StatusBadge>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                    {inStockCards.map((card) =>
                      renderSellerCardTile(card, false),
                    )}
                  </div>
                </div>
              ) : null}

              {inStockCards.length > 0 && outOfStockCards.length > 0 ? (
                <Separator />
              ) : null}

              {outOfStockCards.length > 0 ? (
                <div
                  className="space-y-3"
                  data-testid="seller-outofstock-section"
                >
                  <div className="flex items-center gap-2">
                    <h3 className="font-display text-base font-bold text-muted-foreground">
                      {tCatalog("outOfStockSectionTitle")}
                    </h3>
                    <StatusBadge tone="neutral" className="tabular-nums">
                      {outOfStockCards.length}
                    </StatusBadge>
                  </div>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
                    {outOfStockCards.map((card) =>
                      renderSellerCardTile(card, true),
                    )}
                  </div>
                </div>
              ) : null}
            </div>
          )}
        </section>
      )}

      <SellerCardFormDialog
        open={dialogOpen}
        mode={dialogMode}
        card={dialogCard}
        tags={tags}
        holderAccounts={holderAccounts}
        onOpenChange={setDialogOpen}
        onSaved={refreshAll}
      />

      <Dialog
        open={deletingCard !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen && !deletingInFlight) {
            setDeletingCard(null);
          }
        }}
      >
        <DialogContent
          closeLabel={tCommon("close")}
          data-testid="delete-card-confirm-dialog"
          className="max-w-md"
        >
          {deletingCard ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {t("cards.deleteConfirmTitle", { code: deletingCard.title })}
                </DialogTitle>
                <DialogDescription>
                  {t("cards.deleteConfirmBody", { code: deletingCard.title })}
                </DialogDescription>
              </DialogHeader>
              <DialogFooter>
                <Button
                  type="button"
                  variant="outline"
                  disabled={deletingInFlight}
                  onClick={() => setDeletingCard(null)}
                >
                  {t("cards.cancelButton")}
                </Button>
                <Button
                  type="button"
                  variant="destructive"
                  disabled={deletingInFlight}
                  data-testid="confirm-delete-card-btn"
                  onClick={() => void handleConfirmHardDelete()}
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                  <span>
                    {deletingInFlight
                      ? t("cards.deleting")
                      : t("cards.deleteConfirmButton")}
                  </span>
                </Button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
