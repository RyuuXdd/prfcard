"use client";

import * as React from "react";
import {
  Check,
  Copy,
  ExternalLink,
  Images,
  MessageSquare,
  RefreshCw,
  Server,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import { DiscordSafetyNotice } from "@/components/discord-safety-notice";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  GAME_SERVERS,
  getAvailableServers,
  type GameServer,
  type ServerStockMap,
} from "@/shared/domain/game-server";
import {
  DEFAULT_DISCORD_CONTACT_URL,
  DEFAULT_DISCORD_GALLERY_URL,
} from "@/shared/env/env";

export interface ServerSelectorCardInfo {
  id: string;
  slug: string;
  title: string;
}

export interface ServerSelectorProps {
  card: ServerSelectorCardInfo;
  serverStock: ServerStockMap;
  discordUrl?: string;
  galleryUrl?: string;
}

export function buildDiscordInquiryMessage(params: {
  title: string;
  slug: string;
  selectedServer: GameServer | null;
  pageUrl?: string;
  requestRefill?: boolean;
}): string {
  const parts = [
    params.requestRefill
      ? `Request Refill — Profile Card: ${params.title}`
      : `Profile Card: ${params.title}`,
  ];
  if (params.selectedServer) {
    parts.push(`Server: ${params.selectedServer}`);
  }
  const referenceUrl =
    params.pageUrl && params.pageUrl.trim().length > 0
      ? params.pageUrl.trim()
      : `/cards/${params.slug}`;
  parts.push(`Link: ${referenceUrl}`);
  return parts.join(" | ");
}

export function ServerSelector({
  card,
  serverStock,
  discordUrl = DEFAULT_DISCORD_CONTACT_URL,
  galleryUrl = DEFAULT_DISCORD_GALLERY_URL,
}: ServerSelectorProps) {
  const t = useTranslations("catalog");
  const tSafety = useTranslations("safety");
  const availableServers = getAvailableServers(serverStock);
  const isOutOfStock = availableServers.length === 0;
  const [selectedServer, setSelectedServer] = React.useState<GameServer | null>(
    availableServers[0] ?? null,
  );
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!copied) {
      return;
    }
    const timer = window.setTimeout(() => setCopied(false), 2500);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const handleCopyCardDetails = async () => {
    const pageUrl =
      typeof window !== "undefined" ? window.location.href : undefined;
    const message = buildDiscordInquiryMessage({
      title: card.title,
      slug: card.slug,
      selectedServer,
      pageUrl,
      requestRefill: isOutOfStock,
    });

    try {
      if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(message);
      } else if (typeof document !== "undefined") {
        const textarea = document.createElement("textarea");
        textarea.value = message;
        textarea.setAttribute("readonly", "");
        textarea.style.position = "absolute";
        textarea.style.left = "-9999px";
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand("copy");
        document.body.removeChild(textarea);
      }
      setCopied(true);
      toast.success(t("copiedInquiryToast"), {
        description: selectedServer
          ? `${card.title} (${selectedServer})`
          : card.title,
      });
    } catch {
      toast.error(t("copyFailedToast"));
    }
  };

  return (
    <div className="space-y-4" data-testid="detail-server-selector">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Server className="size-4 text-highlight" aria-hidden="true" />
          <span>{t("selectServerTitle")}</span>
        </div>
        {selectedServer ? (
          <span
            className="text-xs font-semibold text-highlight"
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
                  setCopied(false);
                }
              }}
              className={cn(
                "flex min-h-14 flex-col items-start justify-between rounded-xl border px-3 py-2.5 text-left transition-all duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                inStock
                  ? isSelected
                    ? "cursor-pointer border-primary bg-primary/15 text-foreground shadow-[var(--shadow-glow)]"
                    : "cursor-pointer border-border bg-background text-foreground hover:border-primary/60 hover:bg-accent"
                  : "cursor-not-allowed border-border/50 bg-muted/50 text-muted-foreground opacity-55",
              )}
            >
              <span className="flex w-full items-center justify-between text-sm font-semibold">
                <span>{server}</span>
                {isSelected ? (
                  <Check
                    className="size-4 text-primary"
                    aria-hidden="true"
                  />
                ) : null}
              </span>
              <span className="mt-0.5 text-xs font-medium tabular-nums">
                {inStock
                  ? t("inStockCount", { count: stock })
                  : t("outOfStock")}
              </span>
            </button>
          );
        })}
      </div>

      {isOutOfStock ? (
        <p
          className="text-xs font-medium text-muted-foreground"
          data-testid="detail-out-of-stock-notice"
        >
          {t("noServerAvailable")}
        </p>
      ) : null}

      <div className="space-y-3 border-t border-border pt-4">
        <p className="text-xs leading-relaxed text-muted-foreground">
          {isOutOfStock ? t("requestRefillHint") : t("discordHint")}
        </p>

        <Button
          type="button"
          variant="outline"
          size="default"
          className="w-full"
          data-testid="copy-card-details-btn"
          onClick={() => void handleCopyCardDetails()}
        >
          {copied ? (
            <Check className="size-4 text-primary" aria-hidden="true" />
          ) : (
            <Copy className="size-4" aria-hidden="true" />
          )}
          <span>
            {copied ? t("copiedCardDetails") : t("copyCardDetails")}
          </span>
        </Button>

        <div className="flex flex-wrap gap-2.5">
          <a
            href={discordUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="detail-discord-contact-link"
            className={cn(
              buttonVariants({
                variant: isOutOfStock ? "secondary" : "default",
                size: "lg",
              }),
              "flex-1",
            )}
          >
            {isOutOfStock ? (
              <RefreshCw className="size-4" aria-hidden="true" />
            ) : (
              <MessageSquare className="size-4" aria-hidden="true" />
            )}
            <span>
              {isOutOfStock ? t("requestRefillCta") : t("discordContactCta")}
            </span>
            <ExternalLink className="size-4" aria-hidden="true" />
          </a>

          <a
            href={galleryUrl}
            target="_blank"
            rel="noopener noreferrer"
            data-testid="detail-discord-gallery-link"
            className={cn(buttonVariants({ variant: "outline", size: "lg" }))}
          >
            <Images className="size-4" aria-hidden="true" />
            <span>{t("galleryCta")}</span>
            <ExternalLink className="size-4" aria-hidden="true" />
          </a>
        </div>

        <DiscordSafetyNotice
          testId="detail-impersonation-warning"
          title={tSafety("impersonationTitle")}
          body={tSafety("impersonationBody")}
          safetyBefore={tSafety("impersonationSafetyBefore")}
          handle={tSafety("impersonationHandle")}
          safetyAfter={tSafety("impersonationSafetyAfter")}
        />
      </div>
    </div>
  );
}
