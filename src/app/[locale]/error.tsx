"use client";

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { PageContainer } from "@/components/layout/page-container";
import { ErrorState } from "@/components/shared/error-state";
import { StorefrontHeader } from "@/components/storefront-header";

export default function LocaleErrorPage({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const tStates = useTranslations("states");
  const tCommon = useTranslations("common");

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="flex min-h-screen flex-col">
      <StorefrontHeader />
      <main id="main-content" className="flex-1 py-12">
        <PageContainer>
          <ErrorState
            title={tStates("errorTitle")}
            description={tStates("errorDescription")}
            retryLabel={tCommon("retry")}
            onRetry={reset}
          />
        </PageContainer>
      </main>
    </div>
  );
}
