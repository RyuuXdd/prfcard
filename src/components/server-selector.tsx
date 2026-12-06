"use client";

import * as React from "react";
import { Check, Server } from "lucide-react";
import { useTranslations } from "next-intl";
import { cn } from "@/lib/utils";
import {
  GAME_SERVERS,
  getAvailableServers,
  type GameServer,
  type ServerStockMap,
} from "@/shared/domain/game-server";

export interface ServerSelectorProps {
  serverStock: ServerStockMap;
}

export function ServerSelector({ serverStock }: ServerSelectorProps) {
  const t = useTranslations("catalog");
  const availableServers = getAvailableServers(serverStock);
  const [selectedServer, setSelectedServer] = React.useState<GameServer | null>(
    availableServers[0] ?? null,
  );

  return (
    <div className="space-y-3" data-testid="detail-server-selector">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Server className="h-4 w-4 text-secondary" aria-hidden="true" />
          <span>{t("selectServerTitle")}</span>
        </div>
        {selectedServer ? (
          <span
            className="text-xs font-medium text-secondary"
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
                }
              }}
              className={cn(
                "flex flex-col items-start justify-between rounded-xl border px-3 py-2.5 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                inStock
                  ? isSelected
                    ? "cursor-pointer border-primary bg-primary/20 text-foreground shadow-sm"
                    : "cursor-pointer border-border/80 bg-background/60 text-foreground hover:border-primary/70 hover:bg-muted/60"
                  : "cursor-not-allowed border-border/40 bg-background/30 text-muted-foreground opacity-55",
              )}
            >
              <span className="flex w-full items-center justify-between text-sm font-semibold">
                <span>{server}</span>
                {isSelected ? (
                  <Check className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
                ) : null}
              </span>
              <span className="mt-0.5 text-[11px] font-medium">
                {inStock
                  ? t("inStockCount", { count: stock })
                  : t("outOfStock")}
              </span>
            </button>
          );
        })}
      </div>

      {availableServers.length === 0 ? (
        <p className="text-xs font-medium text-muted-foreground">
          {t("noServerAvailable")}
        </p>
      ) : null}
    </div>
  );
}
