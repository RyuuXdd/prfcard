"use client";

import { ExternalLink, Images, MessageSquare, Sparkles } from "lucide-react";
import { useTranslations } from "next-intl";
import { PageContainer } from "@/components/layout/page-container";
import { Separator } from "@/components/ui/separator";
import {
  DEFAULT_DISCORD_CONTACT_URL,
  DEFAULT_DISCORD_GALLERY_URL,
} from "@/shared/env/env";

export function SiteFooter({
  discordUrl = DEFAULT_DISCORD_CONTACT_URL,
  galleryUrl = DEFAULT_DISCORD_GALLERY_URL,
}: {
  discordUrl?: string;
  galleryUrl?: string;
}) {
  const tBrand = useTranslations("brand");
  const tFooter = useTranslations("footer");

  return (
    <footer className="mt-16 border-t border-border bg-card/60">
      <PageContainer className="py-10">
        <div className="grid gap-8 md:grid-cols-2 md:items-start">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-2.5">
              <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
                <Sparkles className="size-4" aria-hidden="true" />
              </span>
              <span className="font-display text-lg font-bold tracking-wider text-foreground">
                {tBrand("name")}
              </span>
            </div>
            <p className="max-w-md text-sm text-muted-foreground">
              {tFooter("storefrontSummary")}
            </p>
            <p className="text-xs text-muted-foreground">
              {tFooter("privacyNote")}
            </p>
          </div>

          <div className="rounded-xl border border-border bg-card p-5 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <MessageSquare
                className="size-4 text-highlight"
                aria-hidden="true"
              />
              <span>{tFooter("internationalTitle")}</span>
            </div>
            <p className="text-sm text-muted-foreground">
              {tFooter("internationalBody")}
            </p>
            <div className="flex flex-wrap items-center gap-2.5">
              <a
                href={discordUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-secondary px-4 py-2 text-sm font-semibold text-secondary-foreground transition-colors duration-150 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <span>{tFooter("discordCta")}</span>
                <ExternalLink className="size-4" aria-hidden="true" />
              </a>
              <a
                href={galleryUrl}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="footer-discord-gallery-link"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-border bg-background px-4 py-2 text-sm font-semibold text-foreground transition-colors duration-150 hover:bg-accent hover:text-accent-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background"
              >
                <Images className="size-4" aria-hidden="true" />
                <span>{tFooter("galleryCta")}</span>
                <ExternalLink className="size-4" aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>

        <Separator className="my-6" />

        <div className="space-y-1.5 text-xs text-muted-foreground">
          <p className="font-medium text-foreground/85" data-testid="footer-copyright">
            {tFooter("copyrightLine")}
          </p>
          <p className="leading-relaxed" data-testid="footer-disclaimer">
            {tFooter("disclaimerLine")}
          </p>
        </div>
      </PageContainer>
    </footer>
  );
}
