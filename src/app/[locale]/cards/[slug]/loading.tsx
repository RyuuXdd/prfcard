import { PageShell } from "@/components/layout/page-shell";
import { CardDetailLoadingSkeleton } from "@/components/shared/page-skeleton";

export default function ProfileCardDetailLoading() {
  return (
    <PageShell maxWidth="5xl" showFooter={false}>
      <CardDetailLoadingSkeleton />
    </PageShell>
  );
}
