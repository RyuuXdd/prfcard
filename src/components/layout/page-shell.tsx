import * as React from "react";
import { SiteFooter } from "@/components/layout/site-footer";
import { StorefrontHeader } from "@/components/storefront-header";
import { cn } from "@/lib/utils";

const MAX_WIDTH_CLASSES = {
  md: "max-w-md",
  "4xl": "max-w-4xl",
  "5xl": "max-w-5xl",
  "6xl": "max-w-6xl",
  "7xl": "max-w-7xl",
} as const;

export interface PageShellProps {
  children: React.ReactNode;
  maxWidth?: keyof typeof MAX_WIDTH_CLASSES;
  showFooter?: boolean;
  discordUrl?: string;
  galleryUrl?: string;
  mainClassName?: string;
}

export function PageShell({
  children,
  maxWidth = "6xl",
  showFooter = true,
  discordUrl,
  galleryUrl,
  mainClassName,
}: PageShellProps) {
  return (
    <div className="flex min-h-screen flex-col bg-[radial-gradient(ellipse_at_top,_color-mix(in_srgb,var(--primary)_9%,transparent),_transparent_55%)]">
      <StorefrontHeader />

      <main
        id="main-content"
        className={cn(
          "mx-auto flex w-full flex-1 flex-col gap-6 px-4 py-8 sm:px-6 lg:py-10",
          MAX_WIDTH_CLASSES[maxWidth],
          mainClassName,
        )}
      >
        {children}
      </main>

      {showFooter ? (
        <SiteFooter discordUrl={discordUrl} galleryUrl={galleryUrl} />
      ) : null}
    </div>
  );
}
