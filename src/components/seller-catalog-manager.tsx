"use client";

import * as React from "react";
import {
  AlertCircle,
  Archive,
  Check,
  ExternalLink,
  Pencil,
  Plus,
  Tag as TagIcon,
  Trash2,
  Upload,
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
import { PriceDisplay } from "@/components/price-display";
import { SellerInventoryManager } from "@/components/seller-inventory-manager";
import { SellerNotificationCenter } from "@/components/seller-notification-center";
import {
  SellerOrdersManager,
  type SerializedSellerOrder,
} from "@/components/seller-orders-manager";
import {
  SellerPaymentReviewManager,
  type SerializedPaymentReviewOrder,
} from "@/components/seller-payment-review-manager";
import { SellerRevenueDashboard } from "@/components/seller-revenue-dashboard";
import {
  SELLER_WORKSPACE_TABS,
  type SellerWorkspaceTab,
} from "@/components/seller-workspace-tabs";
import { Link } from "@/i18n/navigation";
import { readApiErrorMessage } from "@/lib/http-client";
import { cn } from "@/lib/utils";
import type {
  ProfileCardRecord,
  TagRecord,
} from "@/modules/catalog/catalog.service";
import type {
  CardInstanceRecord,
  HolderAccountRecord,
} from "@/modules/inventory/inventory.service";
import type { SerializedSellerNotification } from "@/modules/notifications/notification.serializer";
import type { SerializedRevenueReport } from "@/modules/reporting/revenue.serializer";
import { getAvailableServers } from "@/shared/domain/game-server";

export type { SellerWorkspaceTab };

export interface SellerCatalogManagerProps {
  initialCards: ProfileCardRecord[];
  initialTags: TagRecord[];
  initialHolderAccounts: HolderAccountRecord[];
  initialCardInstances: CardInstanceRecord[];
  initialPaymentReviewOrders: SerializedPaymentReviewOrder[];
  initialSellerOrders: SerializedSellerOrder[];
  initialRevenueReport: SerializedRevenueReport;
  initialNotifications: SerializedSellerNotification[];
  initialUnreadNotificationCount: number;
  initialTab?: SellerWorkspaceTab;
  initialOrderCode?: string;
}

const readResponseError = readApiErrorMessage;

function scrollOrderIntoView(
  orderCode: string,
  targetTab: "orders" | "paymentReview",
) {
  if (typeof window === "undefined") {
    return;
  }
  const safeCode = orderCode.replace(/[^A-Za-z0-9_-]/g, "");
  if (!safeCode) {
    return;
  }
  window.setTimeout(() => {
    const selector =
      targetTab === "paymentReview"
        ? `[data-testid="payment-review-order-${safeCode}"], [data-testid="resolved-review-order-${safeCode}"]`
        : `[data-testid="seller-order-${safeCode}"]`;
    document
      .querySelector(selector)
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, 60);
}

export function SellerCatalogManager({
  initialCards,
  initialTags,
  initialHolderAccounts,
  initialCardInstances,
  initialPaymentReviewOrders,
  initialSellerOrders,
  initialRevenueReport,
  initialNotifications,
  initialUnreadNotificationCount,
  initialTab = "cards",
  initialOrderCode,
}: SellerCatalogManagerProps) {
  const t = useTranslations("seller");
  const tCatalog = useTranslations("catalog");

  const [activeTab, setActiveTab] =
    React.useState<SellerWorkspaceTab>(initialTab);
  const [cards, setCards] = React.useState<ProfileCardRecord[]>(initialCards);
  const [tags, setTags] = React.useState<TagRecord[]>(initialTags);
  const [holderAccounts, setHolderAccounts] = React.useState<
    HolderAccountRecord[]
  >(initialHolderAccounts);
  const [cardInstances, setCardInstances] =
    React.useState<CardInstanceRecord[]>(initialCardInstances);
  const [paymentReviewOrders, setPaymentReviewOrders] = React.useState<
    SerializedPaymentReviewOrder[]
  >(initialPaymentReviewOrders);
  const [sellerOrders, setSellerOrders] =
    React.useState<SerializedSellerOrder[]>(initialSellerOrders);
  const [revenueReport, setRevenueReport] =
    React.useState<SerializedRevenueReport>(initialRevenueReport);
  const [notifications, setNotifications] = React.useState<
    SerializedSellerNotification[]
  >(initialNotifications);
  const [unreadNotificationCount, setUnreadNotificationCount] =
    React.useState<number>(initialUnreadNotificationCount);
  const [notificationsUnreadOnly, setNotificationsUnreadOnly] =
    React.useState(false);

  React.useEffect(() => {
    if (
      initialOrderCode &&
      (initialTab === "orders" || initialTab === "paymentReview")
    ) {
      scrollOrderIntoView(initialOrderCode, initialTab);
    }
  }, [initialOrderCode, initialTab]);
  const [error, setError] = React.useState<string | null>(null);

  // Tag CRUD state
  const [newTagName, setNewTagName] = React.useState("");
  const [editingTagId, setEditingTagId] = React.useState<string | null>(null);
  const [editingTagName, setEditingTagName] = React.useState("");

  // Profile Card form state
  const [editingCardId, setEditingCardId] = React.useState<string | null>(null);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [priceUsd, setPriceUsd] = React.useState("");
  const [priceVnd, setPriceVnd] = React.useState("");
  const [selectedTagIds, setSelectedTagIds] = React.useState<string[]>([]);
  const [inlineTagNames, setInlineTagNames] = React.useState("");
  const [imageFile, setImageFile] = React.useState<File | null>(null);
  const [savingCard, setSavingCard] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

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
  const fetchInstances = async () => {
    const res = await fetch("/api/seller/card-instances", {
      credentials: "include",
    });
    if (res.ok) {
      const data = (await res.json()) as {
        cardInstances: CardInstanceRecord[];
      };
      setCardInstances(data.cardInstances);
    }
  };
  const fetchOrders = async () => {
    const res = await fetch("/api/seller/orders", { credentials: "include" });
    if (res.ok) {
      const data = (await res.json()) as { orders: SerializedSellerOrder[] };
      setSellerOrders(data.orders);
    }
  };
  const fetchPaymentReviews = async () => {
    const res = await fetch(
      "/api/seller/payment-reviews?includeResolved=true",
      { credentials: "include" },
    );
    if (res.ok) {
      const data = (await res.json()) as {
        orders: SerializedPaymentReviewOrder[];
      };
      setPaymentReviewOrders(data.orders);
    }
  };
  const fetchRevenue = async () => {
    const res = await fetch("/api/seller/revenue", { credentials: "include" });
    if (res.ok) {
      const data = (await res.json()) as { report: SerializedRevenueReport };
      setRevenueReport(data.report);
    }
  };
  const fetchNotifications = async (unreadOnly = notificationsUnreadOnly) => {
    const url = unreadOnly
      ? "/api/seller/notifications?unreadOnly=true"
      : "/api/seller/notifications";
    const res = await fetch(url, {
      credentials: "include",
    });
    if (res.ok) {
      const data = (await res.json()) as {
        unreadCount: number;
        notifications: SerializedSellerNotification[];
      };
      setNotifications(data.notifications);
      setUnreadNotificationCount(data.unreadCount);
    }
  };

  const handleNotificationFilterChange = async (nextUnreadOnly: boolean) => {
    setNotificationsUnreadOnly(nextUnreadOnly);
    await fetchNotifications(nextUnreadOnly);
  };

  const refreshCatalog = async () => {
    await Promise.all([fetchCards(), fetchTags(), fetchInstances()]);
  };

  const refreshInventory = async () => {
    await Promise.all([fetchCards(), fetchHolders(), fetchInstances()]);
  };

  const refreshOrders = async () => {
    await Promise.all([
      fetchCards(),
      fetchInstances(),
      fetchOrders(),
      fetchPaymentReviews(),
      fetchRevenue(),
      fetchNotifications(),
    ]);
  };

  const handleOpenOrderFromNotification = async (
    orderCode: string,
    targetTab: "orders" | "paymentReview",
  ) => {
    setActiveTab(targetTab);
    setError(null);
    if (targetTab === "paymentReview") {
      await fetchPaymentReviews();
    } else {
      await fetchOrders();
    }
    scrollOrderIntoView(orderCode, targetTab);
  };

  const refreshPaymentReviews = refreshOrders;

  const resetCardForm = () => {
    setEditingCardId(null);
    setTitle("");
    setDescription("");
    setPriceUsd("");
    setPriceVnd("");
    setSelectedTagIds([]);
    setInlineTagNames("");
    setImageFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const startEditCard = (card: ProfileCardRecord) => {
    setActiveTab("cards");
    setError(null);
    setEditingCardId(card.id);
    setTitle(card.title);
    setDescription(card.description);
    setPriceUsd(
      card.priceUsdCents % 100 === 0
        ? String(card.priceUsdCents / 100)
        : (card.priceUsdCents / 100).toFixed(2),
    );
    setPriceVnd(String(card.priceVnd));
    setSelectedTagIds(card.tags.map((tag) => tag.id));
    setInlineTagNames("");
    setImageFile(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  };

  const toggleSelectedTag = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((id) => id !== tagId)
        : [...prev, tagId],
    );
  };

  const handleCardSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSavingCard(true);

    try {
      const formData = new FormData();
      formData.set("title", title);
      formData.set("description", description);
      formData.set("priceUsd", priceUsd);
      formData.set("priceVnd", priceVnd);
      for (const tagId of selectedTagIds) {
        formData.append("tagIds", tagId);
      }
      if (inlineTagNames.trim().length > 0) {
        formData.set("newTagNames", inlineTagNames);
      }
      if (imageFile) {
        formData.set("image", imageFile);
      }

      const url = editingCardId
        ? `/api/seller/cards/${editingCardId}`
        : "/api/seller/cards";
      const method = editingCardId ? "PATCH" : "POST";

      const response = await fetch(url, {
        method,
        body: formData,
        credentials: "include",
      });

      if (!response.ok) {
        setError(await readResponseError(response, t("errors.saveCard")));
        return;
      }

      resetCardForm();
      await refreshCatalog();
    } finally {
      setSavingCard(false);
    }
  };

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
    if (editingCardId === cardId) {
      resetCardForm();
    }
    await refreshCatalog();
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
    await refreshCatalog();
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
    await refreshCatalog();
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

    setSelectedTagIds((prev) => prev.filter((id) => id !== tagId));
    await refreshCatalog();
  };

  const pendingReviewCount = paymentReviewOrders.filter(
    (order) => order.status === "PAYMENT_REVIEW",
  ).length;

  const tabLabels: Record<SellerWorkspaceTab, string> = {
    cards: t("tabs.cards"),
    inventory: t("tabs.inventory"),
    orders: t("tabs.orders"),
    paymentReview:
      pendingReviewCount > 0
        ? `${t("tabs.paymentReview")} (${pendingReviewCount})`
        : t("tabs.paymentReview"),
    notifications:
      unreadNotificationCount > 0
        ? `${t("tabs.notifications")} (${unreadNotificationCount})`
        : t("tabs.notifications"),
    revenue: t("tabs.revenue"),
    tags: t("tabs.tags"),
  };

  return (
    <div className="space-y-6">
      <div
        role="tablist"
        aria-label={t("tabs.ariaLabel")}
        className="inline-flex flex-wrap rounded-xl border border-border/70 bg-card/70 p-1"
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
                if (tab === "notifications") {
                  void fetchNotifications();
                }
              }}
              className={cn(
                "cursor-pointer rounded-lg px-4 py-2 text-sm font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                activeTab === tab
                  ? "bg-primary text-primary-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {tabLabels[tab]}
            </button>
          ),
        )}
      </div>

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

      {activeTab === "inventory" ? (
        <SellerInventoryManager
          cards={cards}
          holderAccounts={holderAccounts}
          cardInstances={cardInstances}
          onInventoryChanged={refreshInventory}
        />
      ) : activeTab === "orders" ? (
        <SellerOrdersManager
          cards={cards}
          orders={sellerOrders}
          onOrderChanged={refreshOrders}
        />
      ) : activeTab === "paymentReview" ? (
        <SellerPaymentReviewManager
          orders={paymentReviewOrders}
          onResolved={refreshPaymentReviews}
        />
      ) : activeTab === "notifications" ? (
        <SellerNotificationCenter
          notifications={notifications}
          unreadCount={unreadNotificationCount}
          unreadOnly={notificationsUnreadOnly}
          onFilterChange={handleNotificationFilterChange}
          onNotificationsChanged={() => fetchNotifications()}
          onOpenOrder={(code, targetTab) =>
            void handleOpenOrderFromNotification(code, targetTab)
          }
        />
      ) : activeTab === "revenue" ? (
        <SellerRevenueDashboard initialReport={revenueReport} />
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
                <Plus className="h-4 w-4" aria-hidden="true" />
                <span>{t("tags.addButton")}</span>
              </Button>
            </form>

            {tags.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("tags.empty")}</p>
            ) : (
              <ul className="divide-y divide-border/50 rounded-xl border border-border/60 bg-background/40">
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
                          size="sm"
                          onClick={() => handleUpdateTag(tag.id)}
                        >
                          <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>{t("tags.saveButton")}</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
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
                            className="h-4 w-4 text-secondary"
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
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t("tags.editButton")}</span>
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            variant="destructive"
                            onClick={() => handleDeleteTag(tag.id)}
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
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
        <div className="space-y-8">
          <Card>
            <CardHeader>
              <CardTitle>
                {editingCardId ? t("cards.editTitle") : t("cards.createTitle")}
              </CardTitle>
              <CardDescription>{t("cards.watermarkHint")}</CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleCardSubmit} className="space-y-5">
                <div className="grid gap-4 md:grid-cols-2">
                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="card-title">{t("cards.titleLabel")}</Label>
                    <Input
                      id="card-title"
                      required
                      value={title}
                      onChange={(event) => setTitle(event.target.value)}
                      data-testid="card-title-input"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="card-price-usd">
                      {t("cards.priceUsdLabel")}
                    </Label>
                    <Input
                      id="card-price-usd"
                      required
                      inputMode="decimal"
                      placeholder="15"
                      value={priceUsd}
                      onChange={(event) => setPriceUsd(event.target.value)}
                      data-testid="card-price-usd-input"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="card-price-vnd">
                      {t("cards.priceVndLabel")}
                    </Label>
                    <Input
                      id="card-price-vnd"
                      required
                      inputMode="numeric"
                      placeholder="250000"
                      value={priceVnd}
                      onChange={(event) => setPriceVnd(event.target.value)}
                      data-testid="card-price-vnd-input"
                    />
                  </div>

                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="card-description">
                      {t("cards.descriptionLabel")}
                    </Label>
                    <textarea
                      id="card-description"
                      rows={3}
                      value={description}
                      onChange={(event) => setDescription(event.target.value)}
                      data-testid="card-description-input"
                      className="flex w-full rounded-lg border border-border/80 bg-background/80 px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    />
                  </div>

                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="card-image">
                      {editingCardId
                        ? t("cards.imageOptionalLabel")
                        : t("cards.imageLabel")}
                    </Label>
                    <Input
                      ref={fileInputRef}
                      id="card-image"
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      required={!editingCardId}
                      onChange={(event) =>
                        setImageFile(event.target.files?.[0] ?? null)
                      }
                      data-testid="card-image-input"
                    />
                  </div>

                  {tags.length > 0 ? (
                    <div className="space-y-2 md:col-span-2">
                      <Label>{t("cards.existingTagsLabel")}</Label>
                      <div className="flex flex-wrap gap-2">
                        {tags.map((tag) => {
                          const checked = selectedTagIds.includes(tag.id);
                          return (
                            <button
                              key={tag.id}
                              type="button"
                              aria-pressed={checked}
                              onClick={() => toggleSelectedTag(tag.id)}
                              className={cn(
                                "cursor-pointer rounded-full border px-3 py-1 text-xs font-semibold transition-colors",
                                checked
                                  ? "border-primary bg-primary text-primary-foreground"
                                  : "border-border bg-background/60 text-muted-foreground hover:text-foreground",
                              )}
                            >
                              {tag.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  <div className="space-y-2 md:col-span-2">
                    <Label htmlFor="card-inline-tags">
                      {t("cards.inlineTagsLabel")}
                    </Label>
                    <Input
                      id="card-inline-tags"
                      value={inlineTagNames}
                      onChange={(event) => setInlineTagNames(event.target.value)}
                      placeholder={t("cards.inlineTagsPlaceholder")}
                      data-testid="card-inline-tags-input"
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <Button
                    type="submit"
                    disabled={savingCard}
                    data-testid="card-submit-btn"
                  >
                    <Upload className="h-4 w-4" aria-hidden="true" />
                    <span>
                      {savingCard
                        ? t("cards.saving")
                        : editingCardId
                          ? t("cards.updateButton")
                          : t("cards.createButton")}
                    </span>
                  </Button>
                  {editingCardId ? (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={resetCardForm}
                    >
                      {t("cards.cancelEdit")}
                    </Button>
                  ) : null}
                </div>
              </form>
            </CardContent>
          </Card>

          <section className="space-y-4">
            <h2 className="font-[family-name:var(--font-display)] text-xl font-bold text-foreground">
              {t("cards.listTitle")} ({cards.length})
            </h2>

            {cards.length === 0 ? (
              <Card>
                <CardContent className="pt-6 text-sm text-muted-foreground">
                  {t("cards.empty")}
                </CardContent>
              </Card>
            ) : (
              <div className="grid gap-4 md:grid-cols-2">
                {cards.map((card) => {
                  const archived = card.archivedAt !== null;
                  return (
                    <Card
                      key={card.id}
                      data-testid={`seller-card-${card.slug}`}
                      className={cn(archived && "opacity-65")}
                    >
                      <div className="aspect-[16/9] w-full overflow-hidden rounded-t-2xl bg-background/60">
                        <img
                          src={card.previewImageUrl}
                          alt={card.title}
                          className="h-full w-full object-cover"
                        />
                      </div>
                      <CardHeader className="pb-3">
                        <div className="flex items-start justify-between gap-2">
                          <CardTitle className="text-lg">{card.title}</CardTitle>
                          <Badge variant={archived ? "outline" : "default"}>
                            {archived
                              ? t("cards.statusArchived")
                              : t("cards.statusActive")}
                          </Badge>
                        </div>
                        <div className="flex flex-wrap gap-1.5 pt-1">
                          {getAvailableServers(card.serverStock).map((srv) => (
                            <Badge
                              key={srv}
                              variant="default"
                              className="px-2 py-0.5 text-[11px]"
                            >
                              {srv} ({card.serverStock[srv]})
                            </Badge>
                          ))}
                        </div>
                        {card.tags.length > 0 ? (
                          <div className="flex flex-wrap gap-1.5 pt-1">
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
                      <CardContent className="space-y-4">
                        <PriceDisplay
                          priceUsdCents={card.priceUsdCents}
                          priceVnd={card.priceVnd}
                          internationalLabel={tCatalog("internationalLabel")}
                          vietqrLabel={tCatalog("vietqrLabel")}
                        />
                        <div className="flex flex-wrap items-center gap-2 pt-2">
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            onClick={() => startEditCard(card)}
                          >
                            <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            <span>{t("cards.editAction")}</span>
                          </Button>
                          {!archived ? (
                            <>
                              <Link
                                href={`/cards/${card.slug}`}
                                className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card/70 px-3 text-xs font-semibold text-foreground hover:bg-muted"
                              >
                                <ExternalLink
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>{t("cards.viewAction")}</span>
                              </Link>
                              <Button
                                type="button"
                                size="sm"
                                variant="destructive"
                                data-testid={`archive-card-${card.slug}`}
                                onClick={() => handleArchiveCard(card.id)}
                              >
                                <Archive
                                  className="h-3.5 w-3.5"
                                  aria-hidden="true"
                                />
                                <span>{t("cards.archiveAction")}</span>
                              </Button>
                            </>
                          ) : null}
                        </div>
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
