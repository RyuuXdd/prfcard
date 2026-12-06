"use client";

import * as React from "react";
import { ShoppingBag } from "lucide-react";
import { useTranslations } from "next-intl";
import { useCartOptional } from "@/components/cart/cart-provider";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";

export function CartButton({ count }: { count?: number }) {
  const t = useTranslations("header");
  const cart = useCartOptional();
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const resolvedCount = count ?? cart?.totalCopies ?? 0;
  const displayCount = mounted ? resolvedCount : 0;

  return (
    <Link
      href="/cart"
      aria-label={t("cartWithCount", { count: displayCount })}
      data-testid="header-cart-link"
      className={cn(
        buttonVariants({ variant: "outline", size: "sm" }),
        "relative size-11 px-0",
      )}
    >
      <ShoppingBag className="size-5" aria-hidden="true" />
      {mounted && displayCount > 0 ? (
        <span
          aria-hidden="true"
          className="absolute -right-1.5 -top-1.5 inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 py-0.5 text-[11px] font-bold leading-none text-primary-foreground tabular-nums shadow-sm"
        >
          {displayCount > 99 ? "99+" : displayCount}
        </span>
      ) : null}
    </Link>
  );
}
