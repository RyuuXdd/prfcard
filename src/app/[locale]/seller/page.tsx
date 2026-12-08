import { headers } from "next/headers";
import { ShieldCheck } from "lucide-react";
import { getTranslations, setRequestLocale } from "next-intl/server";
import {
  SellerCatalogManager,
  type SellerWorkspaceTab,
} from "@/components/seller-catalog-manager";
import { SellerSignOutButton } from "@/components/seller-signout-button";
import { StorefrontHeader } from "@/components/storefront-header";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { redirect } from "@/i18n/navigation";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createInventoryService } from "@/modules/inventory/inventory.factory";
import { createSellerNotificationService } from "@/modules/notifications/notification.factory";
import { serializeSellerNotification } from "@/modules/notifications/notification.serializer";
import { createOrderService } from "@/modules/orders/order.factory";
import { serializeSellerOrder } from "@/modules/orders/order.serializer";
import { createPaymentService } from "@/modules/payments/payment.factory";
import { createRevenueReportingService } from "@/modules/reporting/revenue.factory";
import { serializeRevenueReport } from "@/modules/reporting/revenue.serializer";

export const dynamic = "force-dynamic";

const VALID_SELLER_TABS: ReadonlySet<SellerWorkspaceTab> = new Set([
  "cards",
  "inventory",
  "orders",
  "paymentReview",
  "notifications",
  "revenue",
  "tags",
]);

export default async function SellerBackofficePage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams?: Promise<{ tab?: string }>;
}) {
  const { locale } = await params;
  const resolvedSearchParams = searchParams ? await searchParams : undefined;
  const requestedTab = resolvedSearchParams?.tab as
    | SellerWorkspaceTab
    | undefined;
  const initialTab: SellerWorkspaceTab =
    requestedTab && VALID_SELLER_TABS.has(requestedTab)
      ? requestedTab
      : "cards";
  setRequestLocale(locale);

  const requestHeaders = await headers();
  const verified =
    await createSellerAuthService().getAuthenticatedSeller(requestHeaders);

  if (!verified) {
    redirect({ href: "/seller/login", locale });
    return null;
  }

  const catalog = createCatalogService();
  const inventory = createInventoryService();
  const payments = createPaymentService();
  const orders = createOrderService();
  const reporting = createRevenueReportingService();
  const notificationsService = createSellerNotificationService();
  const [
    cards,
    tags,
    holderAccounts,
    cardInstances,
    paymentReviewOrders,
    sellerOrders,
    revenueReport,
    notificationList,
  ] = await Promise.all([
    catalog.listSellerProfileCards({ includeArchived: true }),
    catalog.listTags(),
    inventory.listHolderAccounts({ includeArchived: true }),
    inventory.listCardInstances({ includeArchived: true }),
    payments.listPaymentReviewOrders({ includeResolved: true }),
    orders.listSellerOrders(),
    reporting.getRevenueReport(),
    notificationsService.listNotifications(),
  ]);

  const serializedReviews = paymentReviewOrders.map((order) => ({
    ...order,
    expiresAt: order.expiresAt.toISOString(),
    paidAt: order.paidAt ? order.paidAt.toISOString() : null,
    createdAt: order.createdAt.toISOString(),
    paymentReviewResolvedAt: order.paymentReviewResolvedAt
      ? order.paymentReviewResolvedAt.toISOString()
      : null,
    transactions: order.transactions.map((tx) => ({
      ...tx,
      transactionDate: tx.transactionDate.toISOString(),
      receivedAt: tx.receivedAt.toISOString(),
    })),
  }));

  const serializedSellerOrders = sellerOrders.map(serializeSellerOrder);
  const serializedRevenueReport = serializeRevenueReport(revenueReport);
  const serializedNotifications = notificationList.notifications.map(
    serializeSellerNotification,
  );

  const t = await getTranslations("seller");

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.18),_transparent_55%)]">
      <StorefrontHeader />

      <main className="mx-auto flex max-w-5xl flex-col gap-6 px-4 py-10 sm:px-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-2">
            <Badge>
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{t("dashboardBadge")}</span>
            </Badge>
            <h1 className="font-[family-name:var(--font-display)] text-3xl font-bold tracking-tight text-foreground">
              {t("dashboardTitle")}
            </h1>
            <p className="text-sm text-muted-foreground">
              {t("dashboardSubtitle")}
            </p>
          </div>

          <SellerSignOutButton />
        </div>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle>{verified.seller.name}</CardTitle>
            <CardDescription>
              {t("signedInAs")}:{" "}
              <span
                className="font-medium text-foreground"
                data-testid="seller-email"
              >
                {verified.seller.email}
              </span>
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center gap-3 text-sm">
            <span className="text-muted-foreground">{t("roleLabel")}:</span>
            <Badge variant="outline" data-testid="seller-role">
              {verified.seller.role}
            </Badge>
          </CardContent>
        </Card>

        <SellerCatalogManager
          initialCards={cards}
          initialTags={tags}
          initialHolderAccounts={holderAccounts}
          initialCardInstances={cardInstances}
          initialPaymentReviewOrders={serializedReviews}
          initialSellerOrders={serializedSellerOrders}
          initialRevenueReport={serializedRevenueReport}
          initialNotifications={serializedNotifications}
          initialUnreadNotificationCount={notificationList.unreadCount}
          initialTab={initialTab}
        />
      </main>
    </div>
  );
}
