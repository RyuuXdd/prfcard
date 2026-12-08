"use client";

import { Globe, ShieldCheck, Sparkles } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { CartButton } from "@/components/layout/cart-button";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { routing, type AppLocale } from "@/i18n/routing";
import { cn } from "@/lib/utils";

export function StorefrontHeader() {
  const t = useTranslations();
  const locale = useLocale() as AppLocale;
  const pathname = usePathname();
  const router = useRouter();

  const handleLocaleChange = (nextLocale: AppLocale) => {
    if (nextLocale === locale) {
      return;
    }
    router.replace(pathname, { locale: nextLocale });
  };

  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
        <div className="flex items-center gap-5">
          <Link
            href="/"
            className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-accent text-white shadow-md shadow-primary/30">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </span>
            <span className="font-[family-name:var(--font-display)] text-xl font-bold tracking-wider text-foreground">
              {t("brand.name")}
            </span>
          </Link>

          <Link
            href="/orders"
            data-testid="header-track-order-link"
            className={cn(
              "hidden rounded-lg px-2.5 py-1.5 text-sm font-medium transition-colors duration-150 sm:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              pathname === "/orders"
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("nav.trackOrder")}
          </Link>
        </div>

        <nav
          aria-label="Primary"
          className="flex flex-wrap items-center gap-2 sm:gap-3"
        >
          <div
            role="group"
            aria-label={t("nav.languageLabel")}
            className="inline-flex items-center rounded-lg border border-border/70 bg-card/80 p-1"
          >
            <Globe
              className="mx-1.5 h-4 w-4 text-muted-foreground"
              aria-hidden="true"
            />
            {routing.locales.map((code) => {
              const active = locale === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleLocaleChange(code)}
                  aria-pressed={active}
                  data-testid={`locale-switch-${code}`}
                  className={cn(
                    "cursor-pointer rounded-md px-2.5 py-1 text-xs font-semibold transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    active
                      ? "bg-primary text-primary-foreground shadow-sm"
                      : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {code === "en" ? t("nav.english") : t("nav.vietnamese")}
                </button>
              );
            })}
          </div>

          <CartButton />

          <Link
            href="/seller"
            className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border/70 bg-card/70 px-3 text-xs font-semibold text-foreground transition-colors duration-150 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ShieldCheck className="h-4 w-4 text-secondary" aria-hidden="true" />
            <span>{t("nav.sellerPortal")}</span>
          </Link>
        </nav>
      </div>
    </header>
  );
}
