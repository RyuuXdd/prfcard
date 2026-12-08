"use client";

import * as React from "react";
import {
  Globe,
  Menu,
  PackageSearch,
  ShieldCheck,
  Sparkles,
  UserCheck,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { CartButton } from "@/components/layout/cart-button";
import { PageContainer } from "@/components/layout/page-container";
import { ThemeToggle } from "@/components/layout/theme-toggle";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import type { AppLocale } from "@/i18n/routing";
import { cn } from "@/lib/utils";

export function StorefrontHeader() {
  const t = useTranslations();
  const locale = useLocale() as AppLocale;
  const pathname = usePathname();
  const router = useRouter();
  const [menuOpen, setMenuOpen] = React.useState(false);

  const handleLocaleChange = (nextLocale: AppLocale) => {
    if (nextLocale === locale) {
      return;
    }
    router.replace(pathname, { locale: nextLocale });
  };

  const navLinks = [
    {
      href: "/" as const,
      label: t("nav.catalog"),
      active: pathname === "/",
      testId: undefined,
      icon: Sparkles,
    },
    {
      href: "/orders" as const,
      label: t("nav.trackOrder"),
      active: pathname.startsWith("/orders"),
      testId: "header-track-order-link",
      icon: PackageSearch,
    },
    {
      href: "/account/orders" as const,
      label: t("nav.account"),
      active: pathname.startsWith("/account"),
      testId: "header-account-link",
      icon: UserCheck,
    },
  ];

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-background/85 backdrop-blur-md">
      <PageContainer className="flex min-h-16 items-center justify-between gap-2 py-2.5 sm:gap-3">
        <div className="flex min-w-0 items-center gap-2 lg:gap-4">
          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="shrink-0 lg:hidden"
                aria-label={t("header.openMenu")}
                data-testid="mobile-menu-trigger"
              >
                <Menu className="size-5" aria-hidden="true" />
              </Button>
            </SheetTrigger>
            <SheetContent side="left" closeLabel={t("common.close") ?? "Close"}>
              <SheetHeader>
                <SheetTitle>{t("header.menuTitle")}</SheetTitle>
                <SheetDescription>
                  {t("header.menuDescription")}
                </SheetDescription>
              </SheetHeader>
              <nav
                aria-label={t("header.primaryNav")}
                className="mt-6 flex flex-col gap-2"
              >
                {navLinks.map((item) => {
                  const Icon = item.icon;
                  return (
                    <SheetClose asChild key={item.href}>
                      <Link
                        href={item.href}
                        className={cn(
                          "inline-flex min-h-11 items-center gap-3 rounded-lg border px-3 text-sm font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          item.active
                            ? "border-primary/50 bg-primary/15 text-foreground"
                            : "border-transparent text-muted-foreground hover:bg-accent hover:text-accent-foreground",
                        )}
                      >
                        <Icon
                          className="size-4 text-primary"
                          aria-hidden="true"
                        />
                        <span>{item.label}</span>
                      </Link>
                    </SheetClose>
                  );
                })}

                <SheetClose asChild>
                  <Link
                    href="/seller"
                    className="mt-2 inline-flex min-h-11 items-center gap-3 rounded-lg border border-border bg-card px-3 text-sm font-semibold text-foreground transition-colors duration-150 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    <ShieldCheck
                      className="size-4 text-highlight"
                      aria-hidden="true"
                    />
                    <span>{t("nav.sellerPortal")}</span>
                  </Link>
                </SheetClose>
              </nav>
            </SheetContent>
          </Sheet>

          <Link
            href="/"
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg pr-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <span className="hidden size-9 items-center justify-center rounded-xl bg-primary text-primary-foreground shadow-sm min-[400px]:flex">
              <Sparkles className="size-5" aria-hidden="true" />
            </span>
            <span className="font-display text-lg font-bold tracking-wider text-foreground sm:text-xl">
              {t("brand.name")}
            </span>
          </Link>

          <Link
            href="/"
            className={cn(
              "hidden min-h-11 items-center whitespace-nowrap rounded-lg px-2.5 text-sm font-medium transition-colors duration-150 lg:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              pathname === "/"
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("nav.catalog")}
          </Link>

          <Link
            href="/orders"
            data-testid="header-track-order-link"
            className={cn(
              "hidden min-h-11 items-center whitespace-nowrap rounded-lg px-2.5 text-sm font-medium transition-colors duration-150 lg:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              pathname.startsWith("/orders")
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("nav.trackOrder")}
          </Link>

          <Link
            href="/account/orders"
            data-testid="header-account-link"
            className={cn(
              "hidden min-h-11 items-center whitespace-nowrap rounded-lg px-2.5 text-sm font-medium transition-colors duration-150 lg:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background",
              pathname.startsWith("/account")
                ? "text-foreground"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            {t("nav.account")}
          </Link>
        </div>

        <nav
          aria-label={t("header.primaryNav")}
          className="flex shrink-0 items-center gap-1.5 sm:gap-2"
        >
          <div
            role="group"
            aria-label={t("nav.languageLabel")}
            className="inline-flex h-11 items-center rounded-lg border border-border bg-card px-1"
          >
            <Globe
              className="mx-1.5 hidden size-4 text-muted-foreground sm:block"
              aria-hidden="true"
            />
            {(["en", "vi"] as const).map((code) => {
              const active = locale === code;
              return (
                <button
                  key={code}
                  type="button"
                  onClick={() => handleLocaleChange(code)}
                  aria-pressed={active}
                  data-testid={`locale-switch-${code}`}
                  className={cn(
                    "inline-flex h-9 min-w-8 cursor-pointer items-center justify-center rounded-md px-2 text-xs font-semibold transition-colors duration-150 sm:min-w-10 sm:px-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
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

          <ThemeToggle />
          <CartButton />

          <Link
            href="/seller"
            className="hidden h-11 items-center gap-1.5 whitespace-nowrap rounded-lg border border-border bg-card px-3 text-xs font-semibold text-foreground transition-colors duration-150 hover:bg-accent hover:text-accent-foreground lg:inline-flex focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
          >
            <ShieldCheck
              className="size-4 text-highlight"
              aria-hidden="true"
            />
            <span>{t("nav.sellerPortal")}</span>
          </Link>
        </nav>
      </PageContainer>
    </header>
  );
}
