import { ArrowLeft, ExternalLink, MessageSquare } from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PriceDisplay } from "@/components/price-display";
import { ServerSelector } from "@/components/server-selector";
import { StorefrontHeader } from "@/components/storefront-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { getPublicDiscordContactUrl } from "@/shared/env/env";

export const dynamic = "force-dynamic";

export default async function ProfileCardDetailPage({
  params,
}: {
  params: Promise<{ locale: string; slug: string }>;
}) {
  const { locale, slug } = await params;
  setRequestLocale(locale);

  const card = await createCatalogService().getPublicProfileCardBySlug(slug);
  if (!card) {
    notFound();
  }

  const t = await getTranslations("catalog");
  const discordUrl = getPublicDiscordContactUrl(process.env);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.2),_transparent_55%)]">
      <StorefrontHeader />

      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6">
        <div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            <span>{t("backToCatalog")}</span>
          </Link>
        </div>

        <div className="grid gap-8 lg:grid-cols-12">
          <div className="lg:col-span-7">
            <Card className="overflow-hidden">
              <div className="aspect-[16/9] w-full bg-background/60">
                <img
                  src={card.previewImageUrl}
                  alt={card.title}
                  data-testid="detail-preview-image"
                  className="h-full w-full object-cover"
                />
              </div>
            </Card>
          </div>

          <div className="space-y-6 lg:col-span-5">
            <Card>
              <CardHeader className="space-y-3">
                <h1 className="font-[family-name:var(--font-display)] text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  {card.title}
                </h1>

                {card.tags.length > 0 ? (
                  <div className="flex flex-wrap gap-2">
                    {card.tags.map((tag) => (
                      <Link
                        key={tag.id}
                        href={`/?tag=${encodeURIComponent(tag.slug)}`}
                      >
                        <Badge variant="outline">{tag.name}</Badge>
                      </Link>
                    ))}
                  </div>
                ) : null}
              </CardHeader>

              <CardContent className="space-y-5 border-t border-border/50 pt-5">
                <ServerSelector
                  card={{
                    id: card.id,
                    slug: card.slug,
                    title: card.title,
                    previewImageUrl: card.previewImageUrl,
                    priceVnd: card.priceVnd,
                    priceUsdCents: card.priceUsdCents,
                  }}
                  serverStock={card.serverStock}
                />

                <div className="border-t border-border/50 pt-5">
                  <PriceDisplay
                    priceUsdCents={card.priceUsdCents}
                    priceVnd={card.priceVnd}
                    internationalLabel={t("internationalLabel")}
                    vietqrLabel={t("vietqrLabel")}
                    size="lg"
                  />
                </div>

                <p className="text-xs leading-relaxed text-muted-foreground">
                  {t("pricingNote")}
                </p>

                <a
                  href={discordUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground shadow-md shadow-accent/25 transition-colors hover:bg-accent/90"
                >
                  <MessageSquare className="h-4 w-4" aria-hidden="true" />
                  <span>{t("internationalCta")}</span>
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                </a>
              </CardContent>
            </Card>

            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  {t("sellerNotesTitle")}
                </CardTitle>
                <CardDescription className="whitespace-pre-line text-sm text-foreground/90">
                  {card.description || t("noDescription")}
                </CardDescription>
              </CardHeader>
            </Card>
          </div>
        </div>
      </main>
    </div>
  );
}
