import { headers } from "next/headers";
import { ArrowLeft } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CartCheckoutClient } from "@/components/cart-checkout-client";
import { StorefrontHeader } from "@/components/storefront-header";
import { Link } from "@/i18n/navigation";
import { createBuyerAuthService } from "@/modules/identity/auth";

export const dynamic = "force-dynamic";

export default async function CartPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const requestHeaders = await headers();
  const verifiedBuyer =
    await createBuyerAuthService().getAuthenticatedBuyer(requestHeaders);
  const t = await getTranslations("cart");
  const tCatalog = await getTranslations("catalog");

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.2),_transparent_55%)]">
      <StorefrontHeader />

      <main
        id="main-content"
        className="mx-auto flex max-w-6xl flex-col gap-6 px-4 py-10 sm:px-6"
      >
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{tCatalog("backToCatalog")}</span>
          </Link>
        </div>

        <div className="space-y-2">
          <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-foreground">
            {t("title")}
          </h1>
          <p className="text-sm text-muted-foreground">{t("subtitle")}</p>
        </div>

        <CartCheckoutClient
          authenticatedBuyer={
            verifiedBuyer
              ? {
                  name: verifiedBuyer.buyer.name,
                  email: verifiedBuyer.buyer.email,
                  emailVerified: verifiedBuyer.buyer.emailVerified,
                }
              : null
          }
        />
      </main>
    </div>
  );
}
