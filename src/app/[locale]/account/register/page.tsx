import { BuyerAuthPageShell } from "@/components/buyer-auth-page-shell";

export const dynamic = "force-dynamic";

export default async function BuyerRegisterPage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  return <BuyerAuthPageShell locale={locale} mode="register" />;
}
