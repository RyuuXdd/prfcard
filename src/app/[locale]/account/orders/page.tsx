import { headers } from "next/headers";
import { ArrowLeft } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { BuyerOrdersClient } from "@/components/buyer-orders-client";
import { StorefrontHeader } from "@/components/storefront-header";
import { Link, redirect } from "@/i18n/navigation";
import { createBuyerAuthService } from "@/modules/identity/auth";
import { createOrderService } from "@/modules/orders/order.factory";
import { serializePublicOrder } from "@/modules/orders/order.serializer";

export const dynamic = "force-dynamic";

export default async function BuyerOrdersPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const requestHeaders = await headers();
  const verified =
    await createBuyerAuthService().getAuthenticatedBuyer(requestHeaders);

  if (!verified) {
    redirect({ href: "/account/login", locale });
    return null;
  }

  const orders = await createOrderService().listOrdersForBuyer(
    verified.buyer.id,
  );
  const serializedOrders = orders.map(serializePublicOrder);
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

        <BuyerOrdersClient
          buyer={{
            id: verified.buyer.id,
            name: verified.buyer.name,
            email: verified.buyer.email,
            emailVerified: verified.buyer.emailVerified,
          }}
          orders={serializedOrders}
        />
      </main>
    </div>
  );
}
