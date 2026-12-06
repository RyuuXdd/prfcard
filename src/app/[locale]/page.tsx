import { ExternalLink, MessageSquare, Server } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CatalogBrowser } from "@/components/catalog-browser";
import { StorefrontHeader } from "@/components/storefront-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { catalogQuerySchema } from "@/modules/catalog/catalog.schemas";
import { GAME_SERVERS } from "@/shared/domain/game-server";
import { getPublicDiscordContactUrl } from "@/shared/env/env";

export const dynamic = "force-dynamic";

export default async function StorefrontHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ q?: string; tag?: string; server?: string }>;
}) {
  const { locale } = await params;
  const resolvedSearch = await searchParams;
  setRequestLocale(locale);

  const rawQ =
    typeof resolvedSearch.q === "string"
      ? resolvedSearch.q.trim().slice(0, 100)
      : "";
  const rawTag =
    typeof resolvedSearch.tag === "string"
      ? resolvedSearch.tag.trim().slice(0, 60)
      : "";
  const rawServer =
    typeof resolvedSearch.server === "string"
      ? resolvedSearch.server.trim().slice(0, 20)
      : "";
  const parsedQuery = catalogQuerySchema.safeParse({
    q: rawQ,
    tagSlug: rawTag,
    server: rawServer,
  });
  const invalidServerFilter = rawServer.length > 0 && !parsedQuery.success;
  const q = parsedQuery.success ? (parsedQuery.data.q ?? "") : rawQ;
  const tagSlug = parsedQuery.success ? (parsedQuery.data.tagSlug ?? "") : "";
  const server = parsedQuery.success ? (parsedQuery.data.server ?? "") : "";

  const catalog = createCatalogService();
  const [cards, tags] = await Promise.all([
    invalidServerFilter
      ? Promise.resolve([])
      : catalog.listPublicProfileCards({
          q,
          tagSlug,
          server: server || undefined,
        }),
    catalog.listTags(),
  ]);

  const t = await getTranslations("home");
  const discordUrl = getPublicDiscordContactUrl(process.env);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.22),_transparent_55%)]">
      <StorefrontHeader />

      <main className="mx-auto flex max-w-6xl flex-col gap-10 px-4 py-10 sm:px-6 lg:py-14">
        <section className="relative overflow-hidden rounded-3xl border border-border/70 bg-card/70 p-7 shadow-2xl shadow-black/40 backdrop-blur-md sm:p-10">
          <div className="max-w-3xl space-y-5">
            <Badge>{t("badge")}</Badge>

            <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-5xl">
              {t("heroTitle")}
            </h1>

            <p className="text-base leading-relaxed text-muted-foreground sm:text-lg">
              {t("heroSubtitle")}
            </p>

            <div className="space-y-2 pt-1">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Server
                  className="h-3.5 w-3.5 text-secondary"
                  aria-hidden="true"
                />
                <span>{t("serversTitle")}</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {GAME_SERVERS.map((server) => (
                  <Badge key={server} variant="outline">
                    {server}
                  </Badge>
                ))}
              </div>
            </div>
          </div>
        </section>

        <CatalogBrowser
          cards={cards}
          tags={tags}
          initialQuery={q}
          initialTagSlug={tagSlug}
          initialServer={server}
        />

        <Card className="border-accent/40">
          <CardHeader>
            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-accent/20 text-accent">
              <MessageSquare className="h-5 w-5" aria-hidden="true" />
            </div>
            <CardTitle>{t("discordCardTitle")}</CardTitle>
            <CardDescription>{t("discordCardBody")}</CardDescription>
          </CardHeader>
          <CardContent>
            <a
              href={discordUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="discord-contact-link"
              className="inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-accent px-4 text-sm font-semibold text-accent-foreground shadow-md shadow-accent/25 transition-colors duration-200 hover:bg-accent/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
            >
              <span>{t("discordCta")}</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
