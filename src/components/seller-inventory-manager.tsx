"use client";

import * as React from "react";
import {
  AlertCircle,
  Archive,
  Check,
  Pencil,
  Plus,
  RefreshCw,
  Server,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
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
import { cn } from "@/lib/utils";
import type { ProfileCardRecord } from "@/modules/catalog/catalog.service";
import type {
  CardInstanceRecord,
  HolderAccountRecord,
} from "@/modules/inventory/inventory.service";
import {
  GAME_SERVERS,
  MAX_GIFTS_PER_CARD_INSTANCE,
  type GameServer,
} from "@/shared/domain/game-server";

export interface SellerInventoryManagerProps {
  cards: ProfileCardRecord[];
  initialHolderAccounts: HolderAccountRecord[];
  initialCardInstances: CardInstanceRecord[];
  onInventoryChanged?: () => Promise<void>;
}

async function readResponseError(
  response: Response,
  fallback: string,
): Promise<string> {
  const body = (await response.json().catch(() => ({}))) as { error?: string };
  return body.error ?? fallback;
}

export function SellerInventoryManager({
  cards,
  initialHolderAccounts,
  initialCardInstances,
  onInventoryChanged,
}: SellerInventoryManagerProps) {
  const t = useTranslations("seller");

  const [holders, setHolders] = React.useState<HolderAccountRecord[]>(
    initialHolderAccounts,
  );
  const [instances, setInstances] =
    React.useState<CardInstanceRecord[]>(initialCardInstances);
  const [error, setError] = React.useState<string | null>(null);

  // Holder Account create form
  const [newServer, setNewServer] = React.useState<GameServer>("Asia");
  const [newIgn, setNewIgn] = React.useState("");
  const [newNotes, setNewNotes] = React.useState("");

  // Holder Account inline edit
  const [editingHolderId, setEditingHolderId] = React.useState<string | null>(
    null,
  );
  const [editServer, setEditServer] = React.useState<GameServer>("Asia");
  const [editIgn, setEditIgn] = React.useState("");
  const [editNotes, setEditNotes] = React.useState("");

  // Card Instance upsert form
  const activeCards = React.useMemo(
    () => cards.filter((c) => c.archivedAt === null),
    [cards],
  );
  const activeHolders = React.useMemo(
    () => holders.filter((h) => h.archivedAt === null),
    [holders],
  );

  const [selectedCardId, setSelectedCardId] = React.useState<string>(
    activeCards[0]?.id ?? "",
  );
  const [selectedHolderId, setSelectedHolderId] = React.useState<string>(
    activeHolders[0]?.id ?? "",
  );
  const [remainingGifts, setRemainingGifts] = React.useState<string>(
    String(MAX_GIFTS_PER_CARD_INSTANCE),
  );

  // Per-instance stock edit state
  const [busyInstanceId, setBusyInstanceId] = React.useState<string | null>(
    null,
  );
  const [draftStock, setDraftStock] = React.useState<Record<string, string>>(
    () =>
      Object.fromEntries(
        initialCardInstances.map((inst) => [
          inst.id,
          String(inst.remainingGifts),
        ]),
      ),
  );

  React.useEffect(() => {
    if (
      activeCards.length > 0 &&
      !activeCards.some((c) => c.id === selectedCardId)
    ) {
      setSelectedCardId(activeCards[0]!.id);
    }
  }, [activeCards, selectedCardId]);

  React.useEffect(() => {
    if (
      activeHolders.length > 0 &&
      !activeHolders.some((h) => h.id === selectedHolderId)
    ) {
      setSelectedHolderId(activeHolders[0]!.id);
    }
  }, [activeHolders, selectedHolderId]);

  const refreshInventory = async () => {
    const [holdersRes, instancesRes] = await Promise.all([
      fetch("/api/seller/holder-accounts", { credentials: "include" }),
      fetch("/api/seller/card-instances", { credentials: "include" }),
    ]);
    if (holdersRes.ok) {
      const data = (await holdersRes.json()) as {
        holderAccounts: HolderAccountRecord[];
      };
      setHolders(data.holderAccounts);
    }
    if (instancesRes.ok) {
      const data = (await instancesRes.json()) as {
        cardInstances: CardInstanceRecord[];
      };
      setInstances(data.cardInstances);
      setDraftStock(
        Object.fromEntries(
          data.cardInstances.map((inst) => [
            inst.id,
            String(inst.remainingGifts),
          ]),
        ),
      );
    }
    if (onInventoryChanged) {
      await onInventoryChanged();
    }
  };

  const handleCreateHolder = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setError(null);

    const response = await fetch("/api/seller/holder-accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        gameServer: newServer,
        inGameName: newIgn,
        notes: newNotes,
      }),
      credentials: "include",
    });

    if (!response.ok) {
      setError(await readResponseError(response, t("errors.saveHolder")));
      return;
    }

    setNewIgn("");
    setNewNotes("");
    await refreshInventory();
  };

  const handleUpdateHolder = async (holderId: string) => {
    setError(null);
    const response = await fetch(`/api/seller/holder-accounts/${holderId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        gameServer: editServer,
        inGameName: editIgn,
        notes: editNotes,
      }),
      credentials: "include",
    });

    if (!response.ok) {
      setError(await readResponseError(response, t("errors.saveHolder")));
      return;
    }

    setEditingHolderId(null);
    await refreshInventory();
  };

  const handleArchiveHolder = async (holderId: string) => {
    setError(null);
    const response = await fetch(`/api/seller/holder-accounts/${holderId}`, {
      method: "DELETE",
      credentials: "include",
    });

    if (!response.ok) {
      setError(await readResponseError(response, t("errors.archiveHolder")));
      return;
    }

    await refreshInventory();
  };

  const handleUpsertInstance = async (
    event: React.FormEvent<HTMLFormElement>,
  ) => {
    event.preventDefault();
    setError(null);

    const response = await fetch("/api/seller/card-instances", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        profileCardId: selectedCardId,
        holderAccountId: selectedHolderId,
        remainingGifts: Number(remainingGifts),
      }),
      credentials: "include",
    });

    if (!response.ok) {
      setError(await readResponseError(response, t("errors.saveInstance")));
      return;
    }

    await refreshInventory();
  };

  const handleAdjustStock = async (instanceId: string) => {
    setError(null);
    setBusyInstanceId(instanceId);
    const value = Number(draftStock[instanceId]);

    try {
      const response = await fetch(`/api/seller/card-instances/${instanceId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ remainingGifts: value }),
        credentials: "include",
      });

      if (!response.ok) {
        setError(await readResponseError(response, t("errors.saveInstance")));
        return;
      }

      await refreshInventory();
    } finally {
      setBusyInstanceId(null);
    }
  };

  const handleRefill = async (instanceId: string) => {
    setError(null);
    setBusyInstanceId(instanceId);

    try {
      const response = await fetch(
        `/api/seller/card-instances/${instanceId}/refill`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ remainingGifts: MAX_GIFTS_PER_CARD_INSTANCE }),
          credentials: "include",
        },
      );

      if (!response.ok) {
        setError(await readResponseError(response, t("errors.refillInstance")));
        return;
      }

      await refreshInventory();
    } finally {
      setBusyInstanceId(null);
    }
  };

  return (
    <div className="space-y-8">
      {error ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-xl border border-destructive/60 bg-destructive/15 px-4 py-3 text-sm text-foreground"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0 text-destructive"
            aria-hidden="true"
          />
          <span>{error}</span>
        </div>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{t("inventory.holdersTitle")}</CardTitle>
          <CardDescription>{t("inventory.holdersSubtitle")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form
            onSubmit={handleCreateHolder}
            className="grid gap-3 md:grid-cols-12 md:items-end"
          >
            <div className="space-y-1.5 md:col-span-3">
              <Label htmlFor="holder-server">{t("inventory.serverLabel")}</Label>
              <select
                id="holder-server"
                value={newServer}
                onChange={(e) => setNewServer(e.target.value as GameServer)}
                data-testid="holder-server-select"
                className="flex h-10 w-full rounded-lg border border-border/80 bg-background/80 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {GAME_SERVERS.map((server) => (
                  <option key={server} value={server}>
                    {server}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 md:col-span-4">
              <Label htmlFor="holder-ign">{t("inventory.ignLabel")}</Label>
              <Input
                id="holder-ign"
                required
                value={newIgn}
                onChange={(e) => setNewIgn(e.target.value)}
                placeholder={t("inventory.ignPlaceholder")}
                data-testid="holder-ign-input"
              />
            </div>

            <div className="space-y-1.5 md:col-span-3">
              <Label htmlFor="holder-notes">{t("inventory.notesLabel")}</Label>
              <Input
                id="holder-notes"
                value={newNotes}
                onChange={(e) => setNewNotes(e.target.value)}
                data-testid="holder-notes-input"
              />
            </div>

            <div className="md:col-span-2">
              <Button
                type="submit"
                className="w-full"
                data-testid="add-holder-btn"
              >
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{t("inventory.addHolderButton")}</span>
              </Button>
            </div>
          </form>

          {holders.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("inventory.emptyHolders")}
            </p>
          ) : (
            <ul className="divide-y divide-border/50 rounded-xl border border-border/60 bg-background/40">
              {holders.map((holder) => {
                const archived = holder.archivedAt !== null;
                return (
                  <li
                    key={holder.id}
                    data-testid={`holder-row-${holder.inGameName}`}
                    className={cn(
                      "flex flex-wrap items-center justify-between gap-3 px-4 py-3",
                      archived && "opacity-60",
                    )}
                  >
                    {editingHolderId === holder.id ? (
                      <div className="flex flex-1 flex-wrap items-center gap-2">
                        <select
                          value={editServer}
                          onChange={(e) =>
                            setEditServer(e.target.value as GameServer)
                          }
                          aria-label={t("inventory.serverLabel")}
                          className="h-9 rounded-lg border border-border/80 bg-background/80 px-2.5 text-sm text-foreground"
                        >
                          {GAME_SERVERS.map((server) => (
                            <option key={server} value={server}>
                              {server}
                            </option>
                          ))}
                        </select>
                        <Input
                          value={editIgn}
                          onChange={(e) => setEditIgn(e.target.value)}
                          aria-label={t("inventory.ignLabel")}
                          className="h-9 max-w-[180px]"
                        />
                        <Input
                          value={editNotes}
                          onChange={(e) => setEditNotes(e.target.value)}
                          aria-label={t("inventory.notesLabel")}
                          className="h-9 max-w-[200px]"
                        />
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => handleUpdateHolder(holder.id)}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("inventory.saveHolderButton")}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="ghost"
                          onClick={() => setEditingHolderId(null)}
                        >
                          {t("inventory.cancelButton")}
                        </Button>
                      </div>
                    ) : (
                      <>
                        <div className="flex flex-wrap items-center gap-2.5">
                          <Badge variant="default">
                            <Server className="h-3 w-3" aria-hidden="true" />
                            <span>{holder.gameServer}</span>
                          </Badge>
                          <span className="font-semibold text-foreground">
                            {holder.inGameName}
                          </span>
                          {holder.notes ? (
                            <span className="text-xs text-muted-foreground">
                              — {holder.notes}
                            </span>
                          ) : null}
                          {archived ? (
                            <Badge variant="outline">
                              {t("cards.statusArchived")}
                            </Badge>
                          ) : null}
                        </div>

                        {!archived ? (
                          <div className="flex items-center gap-2">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditingHolderId(holder.id);
                                setEditServer(holder.gameServer);
                                setEditIgn(holder.inGameName);
                                setEditNotes(holder.notes);
                              }}
                            >
                              <Pencil
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>{t("inventory.editButton")}</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              data-testid={`archive-holder-${holder.inGameName}`}
                              onClick={() => handleArchiveHolder(holder.id)}
                            >
                              <Archive
                                className="h-3.5 w-3.5"
                                aria-hidden="true"
                              />
                              <span>{t("inventory.archiveButton")}</span>
                            </Button>
                          </div>
                        ) : null}
                      </>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{t("inventory.instancesTitle")}</CardTitle>
          <CardDescription>{t("inventory.instancesSubtitle")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <form
            onSubmit={handleUpsertInstance}
            className="grid gap-3 md:grid-cols-12 md:items-end"
          >
            <div className="space-y-1.5 md:col-span-4">
              <Label htmlFor="instance-card">{t("inventory.cardLabel")}</Label>
              <select
                id="instance-card"
                value={selectedCardId}
                onChange={(e) => setSelectedCardId(e.target.value)}
                data-testid="instance-card-select"
                className="flex h-10 w-full rounded-lg border border-border/80 bg-background/80 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {activeCards.map((card) => (
                  <option key={card.id} value={card.id}>
                    {card.title}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 md:col-span-4">
              <Label htmlFor="instance-holder">
                {t("inventory.holderLabel")}
              </Label>
              <select
                id="instance-holder"
                value={selectedHolderId}
                onChange={(e) => setSelectedHolderId(e.target.value)}
                data-testid="instance-holder-select"
                className="flex h-10 w-full rounded-lg border border-border/80 bg-background/80 px-3 text-sm text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {activeHolders.map((holder) => (
                  <option key={holder.id} value={holder.id}>
                    [{holder.gameServer}] {holder.inGameName}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="instance-gifts">
                {t("inventory.remainingGiftsLabel")}
              </Label>
              <Input
                id="instance-gifts"
                type="number"
                min={0}
                max={MAX_GIFTS_PER_CARD_INSTANCE}
                required
                value={remainingGifts}
                onChange={(e) => setRemainingGifts(e.target.value)}
                data-testid="instance-gifts-input"
              />
            </div>

            <div className="md:col-span-2">
              <Button
                type="submit"
                className="w-full"
                disabled={activeCards.length === 0 || activeHolders.length === 0}
                data-testid="save-instance-btn"
              >
                <span>{t("inventory.saveInstanceButton")}</span>
              </Button>
            </div>
          </form>

          {instances.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              {t("inventory.emptyInstances")}
            </p>
          ) : (
            <ul className="divide-y divide-border/50 rounded-xl border border-border/60 bg-background/40">
              {instances.map((inst) => (
                <li
                  key={inst.id}
                  data-testid={`instance-row-${inst.profileCardSlug}-${inst.holderInGameName}`}
                  className={cn(
                    "flex flex-wrap items-center justify-between gap-3 px-4 py-3",
                    inst.holderArchived && "opacity-60",
                  )}
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="default">{inst.gameServer}</Badge>
                      <span className="font-semibold text-foreground">
                        {inst.profileCardTitle}
                      </span>
                      <span className="text-xs text-muted-foreground">
                        @ {inst.holderInGameName}
                      </span>
                      {inst.holderArchived ? (
                        <Badge variant="outline">
                          {t("cards.statusArchived")}
                        </Badge>
                      ) : null}
                    </div>
                  </div>

                  {!inst.holderArchived ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Input
                        type="number"
                        min={0}
                        max={MAX_GIFTS_PER_CARD_INSTANCE}
                        aria-label={t("inventory.remainingGiftsLabel")}
                        value={draftStock[inst.id] ?? String(inst.remainingGifts)}
                        onChange={(e) =>
                          setDraftStock((prev) => ({
                            ...prev,
                            [inst.id]: e.target.value,
                          }))
                        }
                        data-testid={`instance-stock-input-${inst.holderInGameName}`}
                        className="h-9 w-20"
                      />
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={busyInstanceId === inst.id}
                        data-testid={`instance-update-btn-${inst.holderInGameName}`}
                        onClick={() => handleAdjustStock(inst.id)}
                      >
                        {t("inventory.updateStockButton")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={busyInstanceId === inst.id}
                        data-testid={`instance-refill-btn-${inst.holderInGameName}`}
                        onClick={() => handleRefill(inst.id)}
                      >
                        <RefreshCw
                          className="h-3.5 w-3.5"
                          aria-hidden="true"
                        />
                        <span>{t("inventory.refillButton")}</span>
                      </Button>
                    </div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
