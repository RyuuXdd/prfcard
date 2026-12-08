import {
  ArrowLeft,
  ExternalLink,
  Gift,
  Images,
  MessageSquare,
  Server,
  UserCheck,
} from "lucide-react";
import { notFound } from "next/navigation";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { PageShell } from "@/components/layout/page-shell";
import { PriceDisplay } from "@/components/price-display";
import { ServerSelector } from "@/components/server-selector";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { cn } from "@/lib/utils";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import {
  getPublicDiscordContactUrl,
  getPublicDiscordGalleryUrl,
} from "@/shared/env/env";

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
  const galleryUrl = getPublicDiscordGalleryUrl(process.env);

  const deliverySteps = [
    {
      icon: Server,
      title: t("step1Title"),
      body: t("step1Body"),
    },
    {
      icon: UserCheck,
      title: t("step2Title"),
      body: t("step2Body"),
    },
    {
      icon: Gift,
      title: t("step3Title"),
      body: t("step3Body"),
    },
  ];

  return (
    <PageShell maxWidth="5xl" discordUrl={discordUrl} galleryUrl={galleryUrl}>
      <div>
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg pr-2 text-sm font-medium text-muted-foreground transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          <span>{t("backToCatalog")}</span>
        </Link>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        <div className="space-y-6 lg:col-span-7">
          <Card className="overflow-hidden">
            <div className="aspect-[16/9] w-full bg-muted">
              <img
                src={card.previewImageUrl}
                alt={card.title}
                data-testid="detail-preview-image"
                className="h-full w-full object-cover"
              />
            </div>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">{t("sellerNotesTitle")}</CardTitle>
              <CardDescription className="whitespace-pre-line text-sm text-foreground/90">
                {card.description || t("noDescription")}
              </CardDescription>
            </CardHeader>
          </Card>

          <Card>
            <CardHeader className="pb-4">
              <CardTitle className="text-base">{t("deliveryHeading")}</CardTitle>
            </CardHeader>
            <CardContent>
              <ol className="space-y-4">
                {deliverySteps.map((step, index) => {
                  const Icon = step.icon;
                  return (
                    <li key={step.title} className="flex items-start gap-3">
                      <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-primary/30 bg-primary/15 text-primary">
                        <Icon className="size-4" aria-hidden="true" />
                      </span>
                      <div className="space-y-0.5">
                        <p className="text-sm font-semibold text-foreground">
                          {index + 1}. {step.title}
                        </p>
                        <p className="text-xs leading-relaxed text-muted-foreground">
                          {step.body}
                        </p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardHeader className="space-y-3">
              <h1 className="font-display text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                {card.title}
              </h1>

              {card.tags.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {card.tags.map((tag) => (
                    <Link
                      key={tag.id}
                      href={`/?tag=${encodeURIComponent(tag.slug)}`}
                      className="rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <Badge variant="highlight">{tag.name}</Badge>
                    </Link>
                  ))}
                </div>
              ) : null}
            </CardHeader>

            <CardContent className="space-y-5 border-t border-border pt-5">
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

              <div className="border-t border-border pt-5">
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

              <div className="flex flex-wrap gap-2.5">
                <a
                  href={discordUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={cn(
                    buttonVariants({ variant: "secondary" }),
                    "flex-1",
                  )}
                >
                  <MessageSquare className="size-4" aria-hidden="true" />
                  <span>{t("internationalCta")}</span>
                  <ExternalLink className="size-4" aria-hidden="true" />
                </a>
                <a
                  href={galleryUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="detail-discord-gallery-link"
                  className={cn(buttonVariants({ variant: "outline" }))}
                >
                  <Images className="size-4" aria-hidden="true" />
                  <span>{t("galleryCta")}</span>
                  <ExternalLink className="size-4" aria-hidden="true" />
                </a>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </PageShell>
  );
}
