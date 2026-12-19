import { PageShell } from "@/components/layout/page-shell";
import { CatalogLoadingSkeleton } from "@/components/shared/page-skeleton";

export default function StorefrontHomeLoading() {
  return (
    <PageShell maxWidth="6xl" showFooter={false}>
      <CatalogLoadingSkeleton />
    </PageShell>
  );
}
