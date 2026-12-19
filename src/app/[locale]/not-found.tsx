import { SearchX } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { PageContainer } from "@/components/layout/page-container";
import { SiteFooter } from "@/components/layout/site-footer";
import { EmptyState } from "@/components/shared/empty-state";
import { StorefrontHeader } from "@/components/storefront-header";
import { buttonVariants } from "@/components/ui/button";
import { Link } from "@/i18n/navigation";
import { getPublicDiscordContactUrl } from "@/shared/env/env";

export default async function LocaleNotFoundPage() {
  const tStates = await getTranslations("states");
  const tCommon = await getTranslations("common");
  const discordUrl = getPublicDiscordContactUrl(process.env);

  return (
    <div className="flex min-h-screen flex-col">
      <StorefrontHeader />
      <main id="main-content" className="flex-1 py-16">
        <PageContainer>
          <EmptyState
            icon={<SearchX className="size-7" />}
            title={tStates("notFoundTitle")}
            description={tStates("notFoundDescription")}
            action={
              <Link href="/" className={buttonVariants({ variant: "default" })}>
                {tCommon("browseCards")}
              </Link>
            }
          />
        </PageContainer>
      </main>
      <SiteFooter discordUrl={discordUrl} />
    </div>
  );
}
