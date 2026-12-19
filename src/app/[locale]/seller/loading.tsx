import { PageShell } from "@/components/layout/page-shell";
import { WorkspaceLoadingSkeleton } from "@/components/shared/page-skeleton";

export default function SellerBackofficeLoading() {
  return (
    <PageShell maxWidth="5xl" showFooter={false}>
      <WorkspaceLoadingSkeleton />
    </PageShell>
  );
}
