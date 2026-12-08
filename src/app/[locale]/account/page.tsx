import { headers } from "next/headers";
import { setRequestLocale } from "next-intl/server";
import { redirect } from "@/i18n/navigation";
import { createBuyerAuthService } from "@/modules/identity/auth";

export const dynamic = "force-dynamic";

export default async function AccountIndexPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);

  const requestHeaders = await headers();
  const verified =
    await createBuyerAuthService().getAuthenticatedBuyer(requestHeaders);

  if (verified) {
    redirect({ href: "/account/orders", locale });
  } else {
    redirect({ href: "/account/login", locale });
  }
  return null;
}
