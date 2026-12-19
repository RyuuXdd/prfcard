"use client";

import * as React from "react";
import {
  AlertCircle,
  Check,
  Eye,
  Pencil,
  Search,
  Server,
  Users,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { StatusBadge } from "@/components/shared/status-badge";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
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
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { readApiErrorMessage } from "@/lib/http-client";
import { cn } from "@/lib/utils";
import type { CatalogStockFilter } from "@/modules/catalog/catalog.schemas";
import type { HolderAccountRecord } from "@/modules/inventory/inventory.service";
import { GAME_SERVERS, type GameServer } from "@/shared/domain/game-server";

export interface SellerHoldersManagerProps {
  holderAccounts: HolderAccountRecord[];
  onHoldersChanged: () => Promise<void>;
  onOpenCardEdit: (profileCardId: string, mode: "edit" | "refill") => void;
}

export function SellerHoldersManager({
  holderAccounts,
  onHoldersChanged,
  onOpenCardEdit,
}: SellerHoldersManagerProps) {
  const t = useTranslations("seller");
  const tCatalog = useTranslations("catalog");
  const tCommon = useTranslations("common");

  const [query, setQuery] = React.useState("");
  const [serverFilter, setServerFilter] = React.useState<GameServer | "">("");
  const [stockFilter, setStockFilter] =
    React.useState<CatalogStockFilter>("all");
  const [error, setError] = React.useState<string | null>(null);

  const [editingHolderId, setEditingHolderId] = React.useState<string | null>(
    null,
  );
  const [editingIgn, setEditingIgn] = React.useState("");
  const [editingNotes, setEditingNotes] = React.useState("");
  const [savingEdit, setSavingEdit] = React.useState(false);

  const [inspectingHolderId, setInspectingHolderId] = React.useState<
    string | null
  >(null);

  const activeHolders = holderAccounts.filter(
    (holder) => holder.archivedAt === null,
  );

  const filteredHolders = activeHolders.filter((holder) => {
    if (serverFilter && holder.gameServer !== serverFilter) {
      return false;
    }
    if (stockFilter === "in_stock" && !holder.isInStock) {
      return false;
    }
    if (stockFilter === "out_of_stock" && holder.isInStock) {
      return false;
    }
    if (query.trim().length > 0) {
      const q = query.trim().toLowerCase();
      const matchesIgn = holder.inGameName.toLowerCase().includes(q);
      const matchesNotes = holder.notes.toLowerCase().includes(q);
      const matchesCard = holder.cards.some((c) =>
        c.title.toLowerCase().includes(q),
      );
      if (!matchesIgn && !matchesNotes && !matchesCard) {
        return false;
      }
    }
    return true;
  });

  const inspectingHolder =
    activeHolders.find((h) => h.id === inspectingHolderId) ?? null;

  const handleUpdateHolder = async (holder: HolderAccountRecord) => {
    setError(null);
    setSavingEdit(true);
    try {
      const response = await fetch(`/api/seller/holder-accounts/${holder.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          gameServer: holder.gameServer,
          inGameName: editingIgn,
          notes: editingNotes,
        }),
        credentials: "include",
      });

      if (!response.ok) {
        setError(await readApiErrorMessage(response, t("errors.saveHolder")));
        return;
      }

      setEditingHolderId(null);
      await onHoldersChanged();
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div className="space-y-6">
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

      <Card>
        <CardHeader className="space-y-1.5">
          <CardTitle className="inline-flex items-center gap-2">
            <Users className="size-5 text-highlight" aria-hidden="true" />
            <span>
              {t("holders.title")} ({activeHolders.length})
            </span>
          </CardTitle>
          <CardDescription>{t("holders.subtitle")}</CardDescription>
        </CardHeader>

        <CardContent className="space-y-5">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t("holders.searchPlaceholder")}
                aria-label={t("holders.searchPlaceholder")}
                data-testid="holders-search-input"
                className="pl-9"
              />
            </div>

            <Select
              aria-label={tCatalog("stockFilterLabel")}
              data-testid="holders-stock-select"
              value={stockFilter}
              onChange={(event) =>
                setStockFilter(event.target.value as CatalogStockFilter)
              }
            >
              <option value="all">{tCatalog("stockAll")}</option>
              <option value="in_stock">{tCatalog("stockInStock")}</option>
              <option value="out_of_stock">{tCatalog("stockOutOfStock")}</option>
            </Select>

            <Select
              aria-label={tCatalog("serversFilterLabel")}
              data-testid="holders-server-select"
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
          </div>

          {filteredHolders.length === 0 ? (
            <EmptyState
              icon={<Server className="size-7" />}
              title={t("holders.title")}
              description={
                activeHolders.length === 0
                  ? t("holders.emptyAll")
                  : t("holders.empty")
              }
            />
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filteredHolders.map((holder) => (
                <div
                  key={holder.id}
                  data-testid={`holder-row-${holder.inGameName}`}
                  className={cn(
                    "flex flex-col justify-between gap-3 rounded-xl border border-border bg-muted/25 p-4",
                    !holder.isInStock && "opacity-80",
                  )}
                >
                  {editingHolderId === holder.id ? (
                    <div className="space-y-3">
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground">
                          {t("holders.ignLabel")}
                        </label>
                        <Input
                          value={editingIgn}
                          onChange={(event) =>
                            setEditingIgn(event.target.value)
                          }
                          aria-label={t("holders.ignLabel")}
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-xs font-medium text-muted-foreground">
                          {t("holders.notesLabel")}
                        </label>
                        <Input
                          value={editingNotes}
                          onChange={(event) =>
                            setEditingNotes(event.target.value)
                          }
                          aria-label={t("holders.notesLabel")}
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          disabled={savingEdit}
                          onClick={() => void handleUpdateHolder(holder)}
                        >
                          <Check className="size-3.5" aria-hidden="true" />
                          <span>{t("holders.saveButton")}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingHolderId(null)}
                        >
                          {t("holders.cancelButton")}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <StatusBadge tone="primary">
                              {holder.gameServer}
                            </StatusBadge>
                            <span className="font-display text-base font-bold text-foreground">
                              {holder.inGameName}
                            </span>
                          </div>
                          <StatusBadge
                            tone={holder.isInStock ? "success" : "neutral"}
                            data-testid={`holder-status-${holder.inGameName}`}
                          >
                            {holder.isInStock
                              ? t("holders.statusInStock")
                              : t("holders.statusOutOfStock")}
                          </StatusBadge>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground tabular-nums">
                          <span className="font-semibold text-foreground">
                            {t("holders.capacity", {
                              count: holder.cardCount,
                              max: holder.maxCards,
                            })}
                          </span>
                          <span>·</span>
                          <span>
                            {t("holders.stockBreakdown", {
                              inStock: holder.inStockCount,
                              outOfStock: holder.outOfStockCount,
                            })}
                          </span>
                        </div>

                        {holder.notes ? (
                          <p className="text-xs text-muted-foreground">
                            {holder.notes}
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          data-testid={`view-holder-cards-${holder.inGameName}`}
                          onClick={() => setInspectingHolderId(holder.id)}
                        >
                          <Eye className="size-3.5" aria-hidden="true" />
                          <span>{t("holders.viewCardsButton")}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setEditingHolderId(holder.id);
                            setEditingIgn(holder.inGameName);
                            setEditingNotes(holder.notes);
                          }}
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                          <span>{t("holders.editButton")}</span>
                        </Button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Dialog
        open={inspectingHolder !== null}
        onOpenChange={(nextOpen) => {
          if (!nextOpen) {
            setInspectingHolderId(null);
          }
        }}
      >
        <DialogContent
          closeLabel={tCommon("close")}
          data-testid="holder-cards-detail-dialog"
          className="max-w-2xl"
        >
          {inspectingHolder ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {t("holders.cardsDetailTitle", {
                    ign: inspectingHolder.inGameName,
                  })}
                </DialogTitle>
                <DialogDescription>
                  {t("holders.cardsDetailSubtitle", {
                    server: inspectingHolder.gameServer,
                    count: inspectingHolder.cardCount,
                    max: inspectingHolder.maxCards,
                  })}
                </DialogDescription>
              </DialogHeader>

              <div className="mt-4 space-y-3">
                {inspectingHolder.cards.length === 0 ? (
                  <p className="text-sm text-muted-foreground">
                    {t("holders.noCardsInHolder")}
                  </p>
                ) : (
                  <ul className="divide-y divide-border rounded-xl border border-border bg-muted/20">
                    {inspectingHolder.cards.map((cardEntry) => (
                      <li
                        key={cardEntry.cardInstanceId}
                        data-testid={`holder-detail-card-${cardEntry.slug}`}
                        className="flex flex-wrap items-center justify-between gap-3 p-3"
                      >
                        <div className="flex items-center gap-3">
                          <div className="w-10 shrink-0 overflow-hidden rounded-md border border-border bg-muted">
                            <div className="aspect-[1821/2685]">
                              <img
                                src={cardEntry.previewImageUrl}
                                alt={cardEntry.title}
                                className={cn(
                                  "h-full w-full object-cover",
                                  !cardEntry.isInStock && "grayscale-[65%]",
                                )}
                              />
                            </div>
                          </div>
                          <div className="space-y-1">
                            <p className="font-display text-sm font-bold text-foreground">
                              {cardEntry.title}
                            </p>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <StatusBadge
                                tone={cardEntry.isInStock ? "success" : "neutral"}
                                className="px-2 py-0.5 text-[10px]"
                              >
                                {cardEntry.isInStock
                                  ? t("holders.statusInStock")
                                  : t("holders.statusOutOfStock")}
                              </StatusBadge>
                              <span className="text-xs text-muted-foreground tabular-nums">
                                {t("holders.giftsRemaining", {
                                  count: cardEntry.remainingGifts,
                                })}
                              </span>
                            </div>
                          </div>
                        </div>

                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => {
                            setInspectingHolderId(null);
                            onOpenCardEdit(
                              cardEntry.profileCardId,
                              cardEntry.isInStock ? "edit" : "refill",
                            );
                          }}
                        >
                          <Pencil className="size-3.5" aria-hidden="true" />
                          <span>{t("holders.editCardAction")}</span>
                        </Button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
