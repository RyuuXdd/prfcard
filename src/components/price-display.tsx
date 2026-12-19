import {
  formatUsdCents,
  formatVnd,
} from "@/modules/catalog/catalog.schemas";
import { cn } from "@/lib/utils";

export interface PriceDisplayProps {
  priceUsdCents: number;
  priceVnd: number;
  internationalLabel: string;
  vndLabel: string;
  size?: "sm" | "lg";
  className?: string;
}

export function PriceDisplay({
  priceUsdCents,
  priceVnd,
  internationalLabel,
  vndLabel,
  size = "sm",
  className,
}: PriceDisplayProps) {
  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className="flex items-baseline justify-between gap-2">
        <span
          className={cn(
            "font-display font-bold tracking-tight text-foreground tabular-nums",
            size === "lg" ? "text-3xl" : "text-xl",
          )}
          data-testid="price-usd"
        >
          {formatUsdCents(priceUsdCents)}
        </span>
        <span className="rounded-md border border-highlight/40 bg-highlight/15 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-highlight">
          {internationalLabel}
        </span>
      </div>

      <div className="flex items-baseline justify-between gap-2">
        <span
          className={cn(
            "font-medium text-muted-foreground tabular-nums",
            size === "lg" ? "text-base" : "text-sm",
          )}
          data-testid="price-vnd"
        >
          {formatVnd(priceVnd)}
        </span>
        <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
          {vndLabel}
        </span>
      </div>
    </div>
  );
}
