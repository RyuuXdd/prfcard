export const SELLER_WORKSPACE_TABS = [
  "cards",
  "inventory",
  "orders",
  "paymentReview",
  "notifications",
  "revenue",
  "tags",
] as const;

export type SellerWorkspaceTab = (typeof SELLER_WORKSPACE_TABS)[number];

const VALID_SELLER_TABS: ReadonlySet<string> = new Set(SELLER_WORKSPACE_TABS);

export function isSellerWorkspaceTab(
  value: string | undefined,
): value is SellerWorkspaceTab {
  return value !== undefined && VALID_SELLER_TABS.has(value);
}
