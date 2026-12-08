import { ArrowLeft } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { OrderLookupClient } from "@/components/order-lookup-client";
import { StorefrontHeader } from "@/components/storefront-header";
import { Link } from "@/i18n/navigation";

export const dynamic = "force-dynamic";

export default async function OrderLookupPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const tCatalog = await getTranslations("catalog");

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.2),_transparent_55%)]">
      <StorefrontHeader />

      <main
        id="main-content"
        className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10 sm:px-6"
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

        <OrderLookupClient />
      </main>
    </div>
  );
}
