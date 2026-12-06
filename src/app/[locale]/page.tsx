import { ExternalLink, Layers, MessageSquare, Server } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import { StorefrontHeader } from "@/components/storefront-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getPublicDiscordContactUrl } from "@/shared/env/env";

const GAME_SERVERS = [
  "Asia",
  "Global",
  "Japan",
  "Europe",
  "Korea",
  "Foundry",
] as const;

export default async function StorefrontHomePage({
  params,
}: {
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("home");
  const discordUrl = getPublicDiscordContactUrl(process.env);

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.22),_transparent_55%)]">
      <StorefrontHeader />

      <main className="mx-auto flex max-w-6xl flex-col gap-8 px-4 py-12 sm:px-6 lg:py-16">
        <section className="relative overflow-hidden rounded-3xl border border-border/70 bg-card/70 p-8 shadow-2xl shadow-black/40 backdrop-blur-md sm:p-12">
          <div className="max-w-3xl space-y-6">
            <Badge>{t("badge")}</Badge>

            <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold leading-tight tracking-tight text-foreground sm:text-5xl">
              {t("heroTitle")}
            </h1>

            <p className="text-base leading-relaxed text-muted-foreground sm:text-lg">
              {t("heroSubtitle")}
            </p>

            <div className="space-y-2.5 pt-2">
              <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                <Server className="h-3.5 w-3.5 text-secondary" aria-hidden="true" />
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

        <section className="grid gap-6 md:grid-cols-2">
          <Card>
            <CardHeader>
              <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-xl bg-primary/20 text-secondary">
                <Layers className="h-5 w-5" aria-hidden="true" />
              </div>
              <CardTitle>{t("catalogNoticeTitle")}</CardTitle>
              <CardDescription>{t("catalogNoticeBody")}</CardDescription>
            </CardHeader>
          </Card>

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
        </section>
      </main>
    </div>
  );
}
