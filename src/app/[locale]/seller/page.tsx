import type { Metadata } from "next";
import { headers } from "next/headers";
import { ShieldCheck } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageShell } from "@/components/layout/page-shell";
import { SellerCatalogManager } from "@/components/seller-catalog-manager";
import { SellerSecurityPanel } from "@/components/seller-security-panel";
import { SellerSignOutButton } from "@/components/seller-signout-button";
import {
  isSellerWorkspaceTab,
  type SellerWorkspaceTab,
} from "@/components/seller-workspace-tabs";
import { StatusBadge } from "@/components/shared/status-badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { redirect } from "@/i18n/navigation";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createInventoryService } from "@/modules/inventory/inventory.factory";
import { isSellerTwoFactorRequired } from "@/shared/env/env";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function SellerBackofficePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<{ tab?: string }>;
}) {
  const { locale } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const requestedTab = resolvedSearchParams?.tab;
  const initialTab: SellerWorkspaceTab = isSellerWorkspaceTab(requestedTab)
    ? requestedTab
    : "cards";
  setRequestLocale(locale);

  const requestHeaders = await headers();
  const verified = await createSellerAuthService().getAuthenticatedSeller(
    requestHeaders,
    { allowWithoutTwoFactor: true },
  );

  if (!verified) {
    redirect({ href: "/seller/login", locale });
    return null;
  }

  const twoFactorEnabled = Boolean(verified.seller.twoFactorEnabled);
  const twoFactorRequired = isSellerTwoFactorRequired(process.env);
  const twoFactorSetupRequired = twoFactorRequired && !twoFactorEnabled;

  const catalog = createCatalogService();
  const inventory = createInventoryService();
  const [cards, tags, holderAccounts] = twoFactorSetupRequired
    ? [[], [], []]
    : await Promise.all([
        catalog.listSellerProfileCards({ includeArchived: true }),
        catalog.listTags(),
        inventory.listHolderAccounts({ includeArchived: false }),
      ]);

  const t = await getTranslations("seller");

  return (
    <PageShell maxWidth="6xl" showFooter={false}>
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <StatusBadge
            tone="highlight"
            icon={<ShieldCheck className="size-3.5" />}
          >
            {t("dashboardBadge")}
          </StatusBadge>
          <h1 className="font-display text-3xl font-bold tracking-tight text-foreground">
            {t("dashboardTitle")}
          </h1>
          <p className="text-sm text-muted-foreground">
            {t("dashboardSubtitle")}
          </p>
        </div>

        <SellerSignOutButton />
      </div>

      <Card>
        <CardHeader className="pb-3">
          <CardTitle>{verified.seller.name}</CardTitle>
          <CardDescription>
            {t("signedInAs")}:{" "}
            <span
              className="font-medium text-foreground"
              data-testid="seller-email"
            >
              {verified.seller.email}
            </span>
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-3 text-sm">
          <span className="text-muted-foreground">{t("roleLabel")}:</span>
          <StatusBadge tone="neutral" data-testid="seller-role">
            {verified.seller.role}
          </StatusBadge>
        </CardContent>
      </Card>

      <SellerSecurityPanel
        twoFactorEnabled={twoFactorEnabled}
        twoFactorSetupRequired={twoFactorSetupRequired}
        twoFactorRequired={twoFactorRequired}
      />

      {!twoFactorSetupRequired ? (
        <SellerCatalogManager
          initialCards={cards}
          initialTags={tags}
          initialHolderAccounts={holderAccounts}
          initialTab={initialTab}
        />
      ) : null}
    </PageShell>
  );
}
