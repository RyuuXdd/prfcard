import { headers } from "next/headers";
import { ShieldCheck } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SellerSignOutButton } from "@/components/seller-signout-button";
import { StorefrontHeader } from "@/components/storefront-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { redirect } from "@/i18n/navigation";
import { createSellerAuthService } from "@/modules/identity/auth";

export const dynamic = "force-dynamic";

export default async function SellerBackofficePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const requestHeaders = await headers();
  const verified =
    await createSellerAuthService().getAuthenticatedSeller(requestHeaders);

  if (!verified) {
    redirect({ href: "/seller/login", locale });
    return null;
  }

  const t = await getTranslations("seller");

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.18),_transparent_55%)]">
      <StorefrontHeader />

      <main className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-12 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <Badge>
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("dashboardBadge")}</span>
            </Badge>
            <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-foreground">
              {t("dashboardTitle")}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t("dashboardSubtitle")}
            </p>
          </div>

          <SellerSignOutButton />
        </div>

        <Card>
          <CardHeader>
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
            <Badge variant="outline" data-testid="seller-role">
              {verified.seller.role}
            </Badge>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("nextSlicesTitle")}</CardTitle>
            <CardDescription>{t("nextSlicesBody")}</CardDescription>
          </CardHeader>
        </Card>
      </main>
    </div>
  );
}
