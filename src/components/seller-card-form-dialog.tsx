"use client";

import * as React from "react";
import {
  AlertCircle,
  Crop,
  Minus,
  Plus,
  RefreshCw,
  Server,
  Tag as TagIcon,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { ImageCropDialog } from "@/components/image-crop-dialog";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { readApiErrorMessage } from "@/lib/http-client";
import { cn } from "@/lib/utils";
import { slugify } from "@/modules/catalog/catalog.schemas";
import type {
  ProfileCardRecord,
  TagRecord,
} from "@/modules/catalog/catalog.service";
import type { HolderAccountRecord } from "@/modules/inventory/inventory.service";
import {
  GAME_SERVERS,
  MAX_CARDS_PER_HOLDER_ACCOUNT,
  MAX_GIFTS_PER_CARD_INSTANCE,
  type GameServer,
} from "@/shared/domain/game-server";

export type CardFormDialogMode = "create" | "edit" | "refill";

interface AllocationRowDraft {
  key: string;
  gameServer: GameServer;
  holderSelection: string; // existing holderAccountId or "__new__"
  newHolderIgn: string;
  remainingGifts: number;
}

export interface SellerCardFormDialogProps {
  open: boolean;
  mode: CardFormDialogMode;
  card: ProfileCardRecord | null;
  tags: TagRecord[];
  holderAccounts: HolderAccountRecord[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void>;
}

const NEW_HOLDER_VALUE = "__new__";

function makeRowKey(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function buildInitialAllocations(
  card: ProfileCardRecord | null,
  mode: CardFormDialogMode,
): AllocationRowDraft[] {
  if (!card || !card.instances || card.instances.length === 0) {
    return [];
  }
  return card.instances.map((inst) => ({
    key: inst.id,
    gameServer: inst.gameServer,
    holderSelection: inst.holderAccountId,
    newHolderIgn: "",
    remainingGifts:
      mode === "refill" ? MAX_GIFTS_PER_CARD_INSTANCE : inst.remainingGifts,
  }));
}

export function SellerCardFormDialog({
  open,
  mode,
  card,
  tags,
  holderAccounts,
  onOpenChange,
  onSaved,
}: SellerCardFormDialogProps) {
  const t = useTranslations("seller");
  const tCommon = useTranslations("common");

  const [description, setDescription] = React.useState("");
  const [priceUsd, setPriceUsd] = React.useState("");
  const [priceVnd, setPriceVnd] = React.useState("");
  const [selectedTagIds, setSelectedTagIds] = React.useState<string[]>([]);
  const [pendingNewTags, setPendingNewTags] = React.useState<string[]>([]);
  const [inlineTagOpen, setInlineTagOpen] = React.useState(false);
  const [inlineTagDraft, setInlineTagDraft] = React.useState("");
  const [inlineTagNotice, setInlineTagNotice] = React.useState<string | null>(
    null,
  );
  const [allocations, setAllocations] = React.useState<AllocationRowDraft[]>(
    [],
  );
  const [originalImageFile, setOriginalImageFile] = React.useState<File | null>(
    null,
  );
  const [originalImageUrl, setOriginalImageUrl] = React.useState<string | null>(
    null,
  );
  const [resolvedCropUrl, setResolvedCropUrl] = React.useState<string | null>(
    null,
  );
  const [imageFile, setImageFile] = React.useState<File | null>(null);
  const [imagePreviewUrl, setImagePreviewUrl] = React.useState<string | null>(
    null,
  );
  const [cropDialogOpen, setCropDialogOpen] = React.useState(false);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const inlineTagInputRef = React.useRef<HTMLInputElement>(null);

  React.useEffect(() => {
    if (!open) {
      return;
    }
    setError(null);
    setInlineTagOpen(false);
    setInlineTagDraft("");
    setInlineTagNotice(null);
    setPendingNewTags([]);
    setOriginalImageFile(null);
    setOriginalImageUrl(null);
    setResolvedCropUrl(null);
    setImageFile(null);
    setCropDialogOpen(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }

    if (card && mode !== "create") {
      setDescription(card.description);
      setPriceUsd(
        card.priceUsdCents % 100 === 0
          ? String(card.priceUsdCents / 100)
          : (card.priceUsdCents / 100).toFixed(2),
      );
      setPriceVnd(String(card.priceVnd));
      setSelectedTagIds(card.tags.map((tag) => tag.id));
      setAllocations(buildInitialAllocations(card, mode));
      setImagePreviewUrl(card.previewImageUrl);
    } else {
      setDescription("");
      setPriceUsd("");
      setPriceVnd("");
      setSelectedTagIds([]);
      setAllocations([]);
      setImagePreviewUrl(null);
    }
  }, [open, card, mode]);

  React.useEffect(() => {
    if (!originalImageFile) {
      setOriginalImageUrl(null);
      return;
    }
    const objectUrl = URL.createObjectURL(originalImageFile);
    setOriginalImageUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [originalImageFile]);

  React.useEffect(() => {
    if (!imageFile) {
      return;
    }
    const objectUrl = URL.createObjectURL(imageFile);
    setImagePreviewUrl(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [imageFile]);

  React.useEffect(() => {
    if (inlineTagOpen) {
      inlineTagInputRef.current?.focus();
    }
  }, [inlineTagOpen]);

  const attachedHolderIdsOnCurrentCard = React.useMemo(
    () => new Set((card?.instances ?? []).map((inst) => inst.holderAccountId)),
    [card],
  );

  const toggleExistingTag = (tagId: string) => {
    setSelectedTagIds((prev) =>
      prev.includes(tagId)
        ? prev.filter((id) => id !== tagId)
        : [...prev, tagId],
    );
  };

  const commitInlineTag = (options?: { keepOpen?: boolean }): boolean => {
    const trimmed = inlineTagDraft.trim();
    if (trimmed.length === 0) {
      return false;
    }
    const candidateSlug = slugify(trimmed);
    if (candidateSlug.length === 0) {
      return false;
    }

    const existsInGlobal = tags.some((tag) => tag.slug === candidateSlug);
    const existsInPending = pendingNewTags.some(
      (name) => slugify(name) === candidateSlug,
    );

    if (existsInGlobal || existsInPending) {
      const msg = t("errors.duplicateInlineTag", { name: trimmed });
      setInlineTagNotice(msg);
      toast.warning(msg);
      setInlineTagDraft("");
      if (options?.keepOpen) {
        window.setTimeout(() => inlineTagInputRef.current?.focus(), 0);
      }
      return false;
    }

    setInlineTagNotice(null);
    setPendingNewTags((prev) => [...prev, trimmed]);
    setInlineTagDraft("");
    if (options?.keepOpen) {
      setInlineTagOpen(true);
      window.setTimeout(() => inlineTagInputRef.current?.focus(), 0);
    } else {
      setInlineTagOpen(false);
    }
    return true;
  };

  const canCommitInlineTag =
    inlineTagDraft.trim().length > 0 &&
    slugify(inlineTagDraft.trim()).length > 0;

  const handleInlineTagAddClick = () => {
    if (!inlineTagOpen) {
      setInlineTagOpen(true);
      window.setTimeout(() => inlineTagInputRef.current?.focus(), 0);
      return;
    }
    if (!canCommitInlineTag) {
      inlineTagInputRef.current?.focus();
      return;
    }
    commitInlineTag({ keepOpen: true });
  };

  const removePendingNewTag = (nameToRemove: string) => {
    setPendingNewTags((prev) => prev.filter((name) => name !== nameToRemove));
  };

  const enabledServers = React.useMemo(
    () => new Set(allocations.map((row) => row.gameServer)),
    [allocations],
  );

  const getServerHolders = (server: GameServer): HolderAccountRecord[] =>
    holderAccounts.filter(
      (holder) => holder.archivedAt === null && holder.gameServer === server,
    );

  const pickDefaultHolderSelection = (
    server: GameServer,
    alreadyChosenIds: Set<string>,
  ): string => {
    const serverHolders = getServerHolders(server);
    const candidate = serverHolders.find(
      (holder) =>
        !alreadyChosenIds.has(holder.id) &&
        (holder.cardCount < MAX_CARDS_PER_HOLDER_ACCOUNT ||
          attachedHolderIdsOnCurrentCard.has(holder.id)),
    );
    return candidate ? candidate.id : NEW_HOLDER_VALUE;
  };

  const toggleServer = (server: GameServer) => {
    if (enabledServers.has(server)) {
      setAllocations((prev) =>
        prev.filter((row) => row.gameServer !== server),
      );
      return;
    }
    const usedIds = new Set(
      allocations
        .filter((row) => row.holderSelection !== NEW_HOLDER_VALUE)
        .map((row) => row.holderSelection),
    );
    setAllocations((prev) => [
      ...prev,
      {
        key: makeRowKey(),
        gameServer: server,
        holderSelection: pickDefaultHolderSelection(server, usedIds),
        newHolderIgn: "",
        remainingGifts: MAX_GIFTS_PER_CARD_INSTANCE,
      },
    ]);
  };

  const addAnotherHolderRow = (server: GameServer) => {
    const usedIds = new Set(
      allocations
        .filter((row) => row.holderSelection !== NEW_HOLDER_VALUE)
        .map((row) => row.holderSelection),
    );
    setAllocations((prev) => [
      ...prev,
      {
        key: makeRowKey(),
        gameServer: server,
        holderSelection: pickDefaultHolderSelection(server, usedIds),
        newHolderIgn: "",
        remainingGifts: MAX_GIFTS_PER_CARD_INSTANCE,
      },
    ]);
  };

  const updateAllocationRow = (
    key: string,
    patch: Partial<AllocationRowDraft>,
  ) => {
    setAllocations((prev) =>
      prev.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    );
  };

  const removeAllocationRow = (key: string) => {
    setAllocations((prev) => prev.filter((row) => row.key !== key));
  };

  const clampGifts = (val: number): number =>
    Math.max(0, Math.min(MAX_GIFTS_PER_CARD_INSTANCE, Math.trunc(val)));

  React.useEffect(() => {
    if (!cropDialogOpen || originalImageUrl || !card || mode === "create") {
      setResolvedCropUrl(null);
      return;
    }
    const baseUrl = card.originalImageUrl;
    if (!baseUrl || baseUrl.startsWith("http")) {
      setResolvedCropUrl(null);
      return;
    }

    let cancelled = false;
    const separator = baseUrl.includes("?") ? "&" : "?";
    fetch(`${baseUrl}${separator}format=url`, {
      method: "GET",
      credentials: "include",
    })
      .then(async (res) => {
        if (!res.ok || cancelled) {
          return;
        }
        const payload = (await res.json()) as {
          mode?: string;
          url?: string;
        };
        if (
          !cancelled &&
          payload.mode === "presigned" &&
          typeof payload.url === "string"
        ) {
          setResolvedCropUrl(payload.url);
        }
      })
      .catch(() => undefined);

    return () => {
      cancelled = true;
    };
  }, [cropDialogOpen, originalImageUrl, card, mode]);

  const resolveUploadContentType = (
    file: File,
  ): "image/png" | "image/jpeg" | "image/webp" | null => {
    const mime = file.type.trim().toLowerCase();
    if (mime === "image/png") return "image/png";
    if (mime === "image/jpeg" || mime === "image/jpg") return "image/jpeg";
    if (mime === "image/webp") return "image/webp";

    const lowerName = file.name.trim().toLowerCase();
    if (lowerName.endsWith(".png")) return "image/png";
    if (lowerName.endsWith(".jpg") || lowerName.endsWith(".jpeg")) {
      return "image/jpeg";
    }
    if (lowerName.endsWith(".webp")) return "image/webp";
    return null;
  };

  const uploadViaPresignOrDirect = async (
    file: File,
    purpose: "preview" | "original",
  ): Promise<{ stagedKey: string } | { file: File }> => {
    const contentType = resolveUploadContentType(file);

    if (!contentType) {
      return { file };
    }

    const presignRes = await fetch("/api/seller/uploads/presign", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        purpose,
        contentType,
        sizeBytes: file.size,
      }),
    });

    if (!presignRes.ok) {
      throw new Error(await readApiErrorMessage(presignRes, t("errors.saveCard")));
    }

    const presignPayload = (await presignRes.json()) as
      | { mode: "direct" }
      | {
          mode: "presigned";
          uploadUrl: string;
          stagedKey: string;
          headers?: Record<string, string>;
        };

    if (presignPayload.mode !== "presigned") {
      return { file };
    }

    const uploadRes = await fetch(presignPayload.uploadUrl, {
      method: "PUT",
      headers: {
        "Content-Type": contentType,
        ...(presignPayload.headers ?? {}),
      },
      body: file,
    });

    if (!uploadRes.ok) {
      throw new Error(t("errors.saveCard"));
    }

    return { stagedKey: presignPayload.stagedKey };
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const payloadAllocations: Array<{
      gameServer: GameServer;
      holderAccountId?: string;
      holderInGameName?: string;
      remainingGifts: number;
    }> = [];

    for (const row of allocations) {
      if (row.holderSelection === NEW_HOLDER_VALUE) {
        const ign = row.newHolderIgn.trim();
        if (ign.length === 0) {
          setError(t("errors.missingHolderIgn", { server: row.gameServer }));
          return;
        }
        payloadAllocations.push({
          gameServer: row.gameServer,
          holderInGameName: ign,
          remainingGifts: clampGifts(row.remainingGifts),
        });
      } else {
        payloadAllocations.push({
          gameServer: row.gameServer,
          holderAccountId: row.holderSelection,
          remainingGifts: clampGifts(row.remainingGifts),
        });
      }
    }

    setSaving(true);
    try {
      const formData = new FormData();
      formData.set("description", description);
      formData.set("priceUsd", priceUsd);
      formData.set("priceVnd", priceVnd);
      for (const tagId of selectedTagIds) {
        formData.append("tagIds", tagId);
      }
      for (const newTagName of pendingNewTags) {
        formData.append("newTagNames", newTagName);
      }
      formData.set("allocations", JSON.stringify(payloadAllocations));
      if (imageFile) {
        const uploadedPreview = await uploadViaPresignOrDirect(
          imageFile,
          "preview",
        );
        if ("stagedKey" in uploadedPreview) {
          formData.set("stagedPreviewKey", uploadedPreview.stagedKey);
        } else {
          formData.set("image", uploadedPreview.file);
        }
      }
      if (originalImageFile) {
        const uploadedOriginal = await uploadViaPresignOrDirect(
          originalImageFile,
          "original",
        );
        if ("stagedKey" in uploadedOriginal) {
          formData.set("stagedOriginalKey", uploadedOriginal.stagedKey);
        } else {
          formData.set("originalImage", uploadedOriginal.file);
        }
      }

      const isEdit = mode !== "create" && card !== null;
      const url = isEdit ? `/api/seller/cards/${card.id}` : "/api/seller/cards";
      const method = isEdit ? "PATCH" : "POST";

      const response = await fetch(url, {
        method,
        body: formData,
        credentials: "include",
      });

      if (!response.ok) {
        setError(await readApiErrorMessage(response, t("errors.saveCard")));
        return;
      }

      await onSaved();
      onOpenChange(false);
    } catch (submitError) {
      setError(
        submitError instanceof Error
          ? submitError.message
          : t("errors.saveCard"),
      );
    } finally {
      setSaving(false);
    }
  };

  const dialogTitle =
    mode === "create"
      ? t("cards.createTitle")
      : mode === "refill" && card
        ? t("cards.refillTitle", { code: card.title })
        : card
          ? t("cards.editTitle", { code: card.title })
          : t("cards.createTitle");

  const activeServersInOrder = GAME_SERVERS.filter((server) =>
    enabledServers.has(server),
  );

  const cropSourceUrl =
    originalImageUrl ??
    resolvedCropUrl ??
    (card && mode !== "create"
      ? (card.originalImageUrl ?? card.previewImageUrl)
      : imagePreviewUrl);
  const cropSourceFileName =
    originalImageFile?.name ?? (card ? `${card.slug}.webp` : "preview.png");

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        closeLabel={tCommon("close")}
        data-testid="seller-card-form-dialog"
        className="max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>{dialogTitle}</DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? `${t("cards.autoCodeHint")} ${t("cards.watermarkHint")}`
              : t("cards.watermarkHint")}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {error ? (
            <div
              role="alert"
              data-testid="card-form-error"
              className="flex items-start gap-2.5 rounded-xl border border-destructive/50 bg-destructive/15 px-4 py-3 text-sm text-foreground"
            >
              <AlertCircle
                className="mt-0.5 size-4 shrink-0 text-destructive"
                aria-hidden="true"
              />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="grid gap-5 md:grid-cols-12">
            <div className="space-y-2 md:col-span-4">
              <div className="mx-auto max-w-[180px] overflow-hidden rounded-xl border border-border bg-muted md:max-w-none">
                <div className="aspect-[1821/2685] w-full">
                  {imagePreviewUrl ? (
                    <img
                      src={imagePreviewUrl}
                      alt={card?.title ?? "Preview"}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-4 text-center text-xs text-muted-foreground">
                      <Upload className="size-6 opacity-60" aria-hidden="true" />
                      <span>1821 × 2685</span>
                    </div>
                  )}
                </div>
              </div>
              <Label htmlFor="card-image" className="block text-xs">
                {mode === "create"
                  ? t("cards.imageLabel")
                  : t("cards.imageOptionalLabel")}
              </Label>
              <Input
                ref={fileInputRef}
                id="card-image"
                type="file"
                accept="image/png,image/jpeg,image/webp"
                required={mode === "create" && !imageFile}
                onChange={(event) => {
                  const picked = event.target.files?.[0] ?? null;
                  setOriginalImageFile(picked);
                  setImageFile(picked);
                  if (!picked) {
                    setImagePreviewUrl(
                      card && mode !== "create" ? card.previewImageUrl : null,
                    );
                  }
                }}
                data-testid="card-image-input"
              />
              {imagePreviewUrl ? (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setCropDialogOpen(true)}
                  data-testid="open-crop-preview-btn"
                  className="w-full"
                >
                  <Crop className="size-3.5" aria-hidden="true" />
                  <span>{t("cards.cropPreviewButton")}</span>
                </Button>
              ) : null}
            </div>

            <div className="space-y-4 md:col-span-8">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="card-price-usd">
                    {t("cards.priceUsdLabel")}
                  </Label>
                  <Input
                    id="card-price-usd"
                    required
                    inputMode="decimal"
                    placeholder="7"
                    value={priceUsd}
                    onChange={(event) => setPriceUsd(event.target.value)}
                    data-testid="card-price-usd-input"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="card-price-vnd">
                    {t("cards.priceVndLabel")}
                  </Label>
                  <Input
                    id="card-price-vnd"
                    required
                    inputMode="numeric"
                    placeholder="79000"
                    value={priceVnd}
                    onChange={(event) => setPriceVnd(event.target.value)}
                    data-testid="card-price-vnd-input"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="card-description">
                  {t("cards.descriptionLabel")}
                </Label>
                <textarea
                  id="card-description"
                  rows={3}
                  value={description}
                  onChange={(event) => setDescription(event.target.value)}
                  data-testid="card-description-input"
                  className="flex w-full rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label className="inline-flex items-center gap-1.5">
                    <TagIcon className="size-3.5 text-highlight" aria-hidden="true" />
                    <span>{t("cards.tagsSectionLabel")}</span>
                  </Label>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {tags.map((tag) => {
                    const checked = selectedTagIds.includes(tag.id);
                    return (
                      <button
                        key={tag.id}
                        type="button"
                        aria-pressed={checked}
                        data-testid={`card-form-tag-${tag.slug}`}
                        onClick={() => toggleExistingTag(tag.id)}
                        className={cn(
                          "inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3 py-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          checked
                            ? "border-primary bg-primary text-primary-foreground shadow-sm"
                            : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                        )}
                      >
                        {tag.name}
                      </button>
                    );
                  })}

                  {pendingNewTags.map((name) => {
                    const tagSlug = slugify(name);
                    return (
                      <span
                        key={tagSlug}
                        data-testid={`pending-inline-tag-${tagSlug}`}
                        className="inline-flex h-9 items-center gap-1.5 rounded-full border border-highlight/45 bg-highlight/15 pl-3 pr-1.5 text-xs font-semibold text-highlight"
                      >
                        <span className="leading-none">{name}</span>
                        <button
                          type="button"
                          aria-label={t("cards.removeInlineTagAria", { name })}
                          data-testid={`remove-inline-tag-${tagSlug}`}
                          onClick={() => removePendingNewTag(name)}
                          className="inline-flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full text-highlight/80 transition-colors hover:bg-highlight/25 hover:text-highlight focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <X className="size-3" aria-hidden="true" />
                        </button>
                      </span>
                    );
                  })}

                  {inlineTagOpen ? (
                    <div className="relative inline-flex items-center">
                      <Input
                        ref={inlineTagInputRef}
                        value={inlineTagDraft}
                        onChange={(event) => {
                          setInlineTagDraft(event.target.value);
                          setInlineTagNotice(null);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            commitInlineTag();
                          } else if (event.key === "Escape") {
                            event.preventDefault();
                            setInlineTagOpen(false);
                            setInlineTagDraft("");
                            setInlineTagNotice(null);
                          }
                        }}
                        placeholder={t("cards.inlineTagPlaceholder")}
                        aria-label={t("cards.inlineTagPlaceholder")}
                        data-testid="inline-tag-input"
                        className="h-9 w-52 rounded-full pl-3 pr-8 text-xs"
                      />
                      <button
                        type="button"
                        aria-label={t("cards.cancelButton")}
                        onClick={() => {
                          setInlineTagOpen(false);
                          setInlineTagDraft("");
                          setInlineTagNotice(null);
                        }}
                        className="absolute right-1.5 top-1/2 inline-flex size-6 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <X className="size-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  ) : null}

                  <button
                    type="button"
                    disabled={inlineTagOpen && !canCommitInlineTag}
                    onClick={handleInlineTagAddClick}
                    data-testid="inline-tag-add-btn"
                    className="inline-flex min-h-9 cursor-pointer items-center gap-1 rounded-full border border-dashed border-primary/50 bg-primary/5 px-3 py-1 text-xs font-semibold text-primary transition-colors duration-150 hover:bg-primary/15 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-45 disabled:hover:bg-primary/5"
                  >
                    <Plus className="size-3.5" aria-hidden="true" />
                    <span>{t("cards.addInlineTagButton")}</span>
                  </button>
                </div>

                {inlineTagNotice ? (
                  <p
                    role="status"
                    data-testid="inline-tag-duplicate-notice"
                    className="text-xs font-medium text-warning"
                  >
                    {inlineTagNotice}
                  </p>
                ) : null}
              </div>
            </div>
          </div>

          <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-4">
            <div className="space-y-1">
              <Label className="inline-flex items-center gap-1.5 text-sm font-semibold">
                <Server className="size-4 text-highlight" aria-hidden="true" />
                <span>{t("cards.serversSectionLabel")}</span>
              </Label>
              <p className="text-xs text-muted-foreground">
                {t("cards.serversSectionHint")}
              </p>
            </div>

            <div className="flex flex-wrap gap-2">
              {GAME_SERVERS.map((server) => {
                const active = enabledServers.has(server);
                return (
                  <button
                    key={server}
                    type="button"
                    aria-pressed={active}
                    data-testid={`card-server-toggle-${server.toLowerCase()}`}
                    onClick={() => toggleServer(server)}
                    className={cn(
                      "inline-flex min-h-9 cursor-pointer items-center rounded-full border px-3.5 py-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                      active
                        ? "border-primary bg-primary text-primary-foreground shadow-sm"
                        : "border-border bg-background text-muted-foreground hover:border-primary/40 hover:text-foreground",
                    )}
                  >
                    {server}
                  </button>
                );
              })}
            </div>

            {activeServersInOrder.length > 0 ? (
              <div className="space-y-3 pt-2">
                {activeServersInOrder.map((server) => {
                  const serverLower = server.toLowerCase();
                  const serverRows = allocations.filter(
                    (row) => row.gameServer === server,
                  );
                  const serverHolders = getServerHolders(server);

                  return (
                    <div
                      key={server}
                      data-testid={`card-server-panel-${serverLower}`}
                      className="space-y-2.5 rounded-xl border border-primary/35 bg-card p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold uppercase tracking-wider text-primary">
                          {server}
                        </span>
                        <button
                          type="button"
                          onClick={() => addAnotherHolderRow(server)}
                          data-testid={`alloc-add-holder-${serverLower}`}
                          className="cursor-pointer text-xs font-medium text-muted-foreground transition-colors hover:text-primary"
                        >
                          {t("cards.addAnotherHolder", { server })}
                        </button>
                      </div>

                      <div className="space-y-2.5">
                        {serverRows.map((row, idx) => (
                          <div
                            key={row.key}
                            className="grid gap-2.5 rounded-lg border border-border/80 bg-background/80 p-2.5 sm:grid-cols-12 sm:items-end"
                          >
                            <div className="space-y-1 sm:col-span-4">
                              <Label className="text-[11px] text-muted-foreground">
                                {t("cards.stockLabel")}
                              </Label>
                              <div className="flex items-center gap-1.5">
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="outline"
                                  disabled={row.remainingGifts <= 0}
                                  aria-label={t("cards.decreaseStock")}
                                  data-testid={`alloc-stock-dec-${serverLower}-${idx}`}
                                  onClick={() =>
                                    updateAllocationRow(row.key, {
                                      remainingGifts: clampGifts(
                                        row.remainingGifts - 1,
                                      ),
                                    })
                                  }
                                  className="size-9 shrink-0"
                                >
                                  <Minus className="size-3.5" aria-hidden="true" />
                                </Button>
                                <Input
                                  type="number"
                                  min={0}
                                  max={MAX_GIFTS_PER_CARD_INSTANCE}
                                  value={row.remainingGifts}
                                  aria-label={`${server} ${t("cards.stockLabel")}`}
                                  data-testid={`alloc-stock-input-${serverLower}-${idx}`}
                                  onChange={(event) => {
                                    const parsed = Number.parseInt(
                                      event.target.value,
                                      10,
                                    );
                                    updateAllocationRow(row.key, {
                                      remainingGifts: Number.isNaN(parsed)
                                        ? 0
                                        : clampGifts(parsed),
                                    });
                                  }}
                                  className="h-9 text-center tabular-nums"
                                />
                                <Button
                                  type="button"
                                  size="icon"
                                  variant="outline"
                                  disabled={
                                    row.remainingGifts >=
                                    MAX_GIFTS_PER_CARD_INSTANCE
                                  }
                                  aria-label={t("cards.increaseStock")}
                                  data-testid={`alloc-stock-inc-${serverLower}-${idx}`}
                                  onClick={() =>
                                    updateAllocationRow(row.key, {
                                      remainingGifts: clampGifts(
                                        row.remainingGifts + 1,
                                      ),
                                    })
                                  }
                                  className="size-9 shrink-0"
                                >
                                  <Plus className="size-3.5" aria-hidden="true" />
                                </Button>
                              </div>
                            </div>

                            <div className="space-y-1 sm:col-span-7">
                              <Label className="text-[11px] text-muted-foreground">
                                {t("cards.holderSelectLabel")}
                              </Label>
                              <div className="space-y-1.5">
                                <Select
                                  value={row.holderSelection}
                                  aria-label={`${server} ${t("cards.holderSelectLabel")}`}
                                  data-testid={`alloc-holder-select-${serverLower}-${idx}`}
                                  onChange={(event) =>
                                    updateAllocationRow(row.key, {
                                      holderSelection: event.target.value,
                                    })
                                  }
                                  className="h-9 text-xs"
                                >
                                  {serverHolders.map((holder) => {
                                    const isFull =
                                      holder.cardCount >=
                                        MAX_CARDS_PER_HOLDER_ACCOUNT &&
                                      !attachedHolderIdsOnCurrentCard.has(
                                        holder.id,
                                      );
                                    return (
                                      <option
                                        key={holder.id}
                                        value={holder.id}
                                        disabled={isFull}
                                      >
                                        {holder.inGameName} ({holder.cardCount}/
                                        {holder.maxCards})
                                        {isFull
                                          ? ` ${t("cards.holderFullSuffix")}`
                                          : ""}
                                      </option>
                                    );
                                  })}
                                  <option value={NEW_HOLDER_VALUE}>
                                    {t("cards.newHolderOption")}
                                  </option>
                                </Select>

                                {row.holderSelection === NEW_HOLDER_VALUE ? (
                                  <Input
                                    value={row.newHolderIgn}
                                    onChange={(event) =>
                                      updateAllocationRow(row.key, {
                                        newHolderIgn: event.target.value,
                                      })
                                    }
                                    placeholder={t("cards.newHolderPlaceholder")}
                                    aria-label={`${server} ${t("cards.newHolderPlaceholder")}`}
                                    data-testid={`alloc-holder-ign-${serverLower}-${idx}`}
                                    className="h-9 text-xs"
                                  />
                                ) : null}
                              </div>
                            </div>

                            <div className="flex justify-end sm:col-span-1">
                              <Button
                                type="button"
                                size="icon"
                                variant="ghost"
                                aria-label={t("cards.removeHolderRow")}
                                onClick={() => removeAllocationRow(row.key)}
                                className="size-9 text-muted-foreground hover:text-destructive"
                              >
                                <Trash2 className="size-4" aria-hidden="true" />
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </div>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              data-testid="card-form-cancel-btn"
            >
              {t("cards.cancelButton")}
            </Button>
            <Button
              type="submit"
              disabled={saving}
              aria-busy={saving}
              data-testid="card-submit-btn"
            >
              {mode === "refill" ? (
                <RefreshCw className="size-4" aria-hidden="true" />
              ) : (
                <Upload className="size-4" aria-hidden="true" />
              )}
              <span>
                {saving
                  ? t("cards.saving")
                  : mode === "create"
                    ? t("cards.createButton")
                    : mode === "refill"
                      ? t("cards.refillSaveButton")
                      : t("cards.updateButton")}
              </span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>

    <ImageCropDialog
      open={cropDialogOpen}
      imageSrc={cropSourceUrl}
      fileName={cropSourceFileName}
      onOpenChange={setCropDialogOpen}
      onApply={(croppedFile) => {
        setImageFile(croppedFile);
      }}
    />
    </>
  );
}
