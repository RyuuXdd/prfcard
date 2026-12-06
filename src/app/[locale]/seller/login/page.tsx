import { headers } from "next/headers";
import { ArrowLeft, Shield } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { SellerLoginForm } from "@/components/seller-login-form";
import { StorefrontHeader } from "@/components/storefront-header";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Link, redirect } from "@/i18n/navigation";
import { createSellerAuthService } from "@/modules/identity/auth";

export const dynamic = "force-dynamic";

export default async function SellerLoginPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  if (process.env["DATABASE_URL"]) {
    try {
      const requestHeaders = await headers();
      const verified =
        await createSellerAuthService().getAuthenticatedSeller(requestHeaders);
      if (verified) {
        redirect({ href: "/seller", locale });
      }
    } catch {
      // Allow rendering the login form if no session exists yet.
    }
  }

  const t = await getTranslations("seller");

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.18),_transparent_55%)]">
      <StorefrontHeader />

      <main className="mx-auto flex max-w-md flex-col gap-6 px-4 py-14 sm:px-6">
        <Card>
          <CardHeader>
            <div className="mb-2 flex h-11 w-11 items-center justify-center rounded-xl bg-primary/20 text-secondary">
              <Shield className="h-5 w-5" aria-hidden="true" />
            </div>
            <CardTitle>{t("loginTitle")}</CardTitle>
            <CardDescription>{t("loginSubtitle")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <SellerLoginForm />

            <div className="pt-2 text-center">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{t("backToStorefront")}</span>
              </Link>
            </div>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
