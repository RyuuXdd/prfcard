import type { Metadata } from "next";
import { headers } from "next/headers";
import { ArrowLeft, Shield } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageShell } from "@/components/layout/page-shell";
import { SellerLoginForm } from "@/components/seller-login-form";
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

export const metadata: Metadata = {
  robots: {
    index: false,
    follow: false,
  },
};

export default async function SellerLoginPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const requestHeaders = await headers();
  const verified =
    await createSellerAuthService().getAuthenticatedSeller(requestHeaders);

  if (verified) {
    redirect({ href: "/seller", locale });
    return null;
  }

  const t = await getTranslations("seller");

  return (
    <PageShell maxWidth="md" showFooter={false} mainClassName="py-12">
      <Card>
        <CardHeader>
          <div className="mb-2 flex size-11 items-center justify-center rounded-xl border border-highlight/30 bg-highlight/15 text-highlight">
            <Shield className="size-5" aria-hidden="true" />
          </div>
          <CardTitle>{t("loginTitle")}</CardTitle>
          <CardDescription>{t("loginSubtitle")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <SellerLoginForm />

          <div className="pt-2 text-center">
            <Link
              href="/"
              className="inline-flex min-h-11 items-center gap-1.5 rounded-lg px-3 text-xs font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <ArrowLeft className="size-3.5" aria-hidden="true" />
              <span>{t("backToStorefront")}</span>
            </Link>
          </div>
        </CardContent>
      </Card>
    </PageShell>
  );
}
