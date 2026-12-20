import { ExternalLink, Images, MessageSquare } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { CatalogBrowser } from "@/components/catalog-browser";
import { DiscordSafetyNotice } from "@/components/discord-safety-notice";
import { PageShell } from "@/components/layout/page-shell";
import { buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import {
  catalogQuerySchema,
  type CatalogSort,
  type CatalogStockFilter,
} from "@/modules/catalog/catalog.schemas";
import { OWNER_CONTACT } from "@/shared/domain/owner-contact";

export const dynamic = "force-dynamic";

export default async function StorefrontHomePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    q?: string;
    tag?: string;
    server?: string;
    stock?: string;
    sort?: string;
    page?: string;
  }>;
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
  const rawStock =
    typeof resolvedSearch.stock === "string"
      ? resolvedSearch.stock.trim().slice(0, 20)
      : "";
  const rawSort =
    typeof resolvedSearch.sort === "string"
      ? resolvedSearch.sort.trim().slice(0, 20)
      : "";
  const rawPage =
    typeof resolvedSearch.page === "string"
      ? resolvedSearch.page.trim().slice(0, 10)
      : "";

  const parsedQuery = catalogQuerySchema.safeParse({
    q: rawQ,
    tagSlug: rawTag,
    server: rawServer,
    stock: rawStock,
    sort: rawSort,
    page: rawPage,
  });
  const invalidServerFilter =
    rawServer.length > 0 &&
    !catalogQuerySchema.shape.server.safeParse(rawServer).success;
  const q = parsedQuery.success ? (parsedQuery.data.q ?? "") : rawQ;
  const tagSlug = parsedQuery.success ? (parsedQuery.data.tagSlug ?? "") : "";
  const server = parsedQuery.success ? (parsedQuery.data.server ?? "") : "";
  const stock: CatalogStockFilter = parsedQuery.success
    ? parsedQuery.data.stock
    : "all";
  const sort: CatalogSort = parsedQuery.success
    ? parsedQuery.data.sort
    : "newest";
  const page = parsedQuery.success ? parsedQuery.data.page : 1;

  const catalog = createCatalogService();
  const [pageResult, tags] = await Promise.all([
    invalidServerFilter
      ? Promise.resolve({
          cards: [],
          pagination: {
            page: 1,
            limit: 24,
            total: 0,
            totalPages: 1,
            hasMore: false,
          },
        })
      : catalog.listPublicProfileCardsPage({
          q,
          tagSlug,
          server: server || undefined,
          stock,
          sort,
          page,
        }),
    catalog.listTags(),
  ]);

  const cards = pageResult.cards;
  const pagination = pageResult.pagination;

  const t = await getTranslations("home");
  const tSafety = await getTranslations("safety");

  return (
    <PageShell maxWidth="6xl" mainClassName="gap-10">
      <CatalogBrowser
        cards={cards}
        tags={tags}
        initialQuery={q}
        initialTagSlug={tagSlug}
        initialServer={server}
        initialStock={stock}
        initialSort={sort}
        pagination={pagination}
      />

      <Card className="border-highlight/35">
        <CardHeader>
          <div className="mb-2 flex size-10 items-center justify-center rounded-xl border border-highlight/30 bg-highlight/15 text-highlight">
            <MessageSquare className="size-5" aria-hidden="true" />
          </div>
          <CardTitle>{t("discordCardTitle")}</CardTitle>
          <CardDescription>{t("discordCardBody")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <DiscordSafetyNotice
            testId="home-impersonation-warning"
            title={tSafety("impersonationTitle")}
            body={tSafety("impersonationBody")}
            safetyBefore={tSafety("impersonationSafetyBefore")}
            safetyAfter={tSafety("impersonationSafetyAfter")}
          />

          <div className="flex flex-wrap items-center gap-3">
            <a
              href={OWNER_CONTACT.discordContactUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="discord-contact-link"
              className={cn(buttonVariants({ variant: "default" }))}
            >
              <MessageSquare className="size-4" aria-hidden="true" />
              <span>{t("discordCta")}</span>
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>

            <a
              href={OWNER_CONTACT.discordGalleryUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="discord-gallery-link"
              className={cn(buttonVariants({ variant: "outline" }))}
            >
              <Images className="size-4" aria-hidden="true" />
              <span>{t("galleryCta")}</span>
              <ExternalLink className="size-4" aria-hidden="true" />
            </a>
          </div>
        </CardContent>
      </Card>
    </PageShell>
  );
}
