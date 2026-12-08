import { headers } from "next/headers";
import { ArrowLeft, UserCheck } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { OrderLookupClient } from "@/components/order-lookup-client";
import { StorefrontHeader } from "@/components/storefront-header";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { createBuyerAuthService } from "@/modules/identity/auth";

export const dynamic = "force-dynamic";

export default async function OrderLookupPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const requestHeaders = await headers();
  const verifiedBuyer =
    await createBuyerAuthService().getAuthenticatedBuyer(requestHeaders);
  const tCatalog = await getTranslations("catalog");
  const tBuyer = await getTranslations("buyerAccount");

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

        <Card>
          <CardHeader className="flex flex-col gap-3 pb-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="space-y-1">
              <CardTitle className="flex items-center gap-2 text-base">
                <UserCheck className="h-4 w-4 text-primary" aria-hidden="true" />
                <span>
                  {verifiedBuyer
                    ? tBuyer("ordersBannerSignedInTitle", {
                        name: verifiedBuyer.buyer.name,
                      })
                    : tBuyer("ordersBannerGuestTitle")}
                </span>
              </CardTitle>
              <CardDescription>
                {verifiedBuyer
                  ? tBuyer("ordersBannerSignedInBody", {
                      email: verifiedBuyer.buyer.email,
                    })
                  : tBuyer("ordersBannerGuestBody")}
              </CardDescription>
            </div>
            <CardContent className="flex flex-wrap gap-2 p-0">
              {verifiedBuyer ? (
                <Link
                  href="/account/orders"
                  data-testid="go-to-my-orders-link"
                  className={buttonVariants({ variant: "default", size: "sm" })}
                >
                  {tBuyer("myOrdersButton")}
                </Link>
              ) : (
                <>
                  <Link
                    href="/account/login"
                    data-testid="orders-page-buyer-login-link"
                    className={buttonVariants({ variant: "outline", size: "sm" })}
                  >
                    {tBuyer("signInLink")}
                  </Link>
                  <Link
                    href="/account/register"
                    data-testid="orders-page-buyer-register-link"
                    className={buttonVariants({ variant: "default", size: "sm" })}
                  >
                    {tBuyer("registerLink")}
                  </Link>
                </>
              )}
            </CardContent>
          </CardHeader>
        </Card>

        <OrderLookupClient />
      </main>
    </div>
  );
}
