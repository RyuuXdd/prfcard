import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import {
  OrderPaymentClient,
  type SerializedPublicOrder,
} from "@/components/order-payment-client";
import { StorefrontHeader } from "@/components/storefront-header";
import { createOrderService } from "@/modules/orders/order.factory";

export const dynamic = "force-dynamic";

export default async function OrderTrackingPage({
  params,
}: {
  params: Promise<{ locale: string; trackingToken: string }>;
}) {
  const { locale, trackingToken } = await params;
  setRequestLocale(locale);

  const order =
    await createOrderService().getOrderByTrackingToken(trackingToken);

  if (!order) {
    notFound();
  }

  const serialized: SerializedPublicOrder = {
    ...order,
    expiresAt: order.expiresAt.toISOString(),
    paidAt: order.paidAt ? order.paidAt.toISOString() : null,
    cancelledAt: order.cancelledAt ? order.cancelledAt.toISOString() : null,
    expiredAt: order.expiredAt ? order.expiredAt.toISOString() : null,
    createdAt: order.createdAt.toISOString(),
    items: order.items.map((item) => ({
      ...item,
      ignHistory: item.ignHistory.map((entry) => ({
        ...entry,
        changedAt: entry.changedAt.toISOString(),
      })),
    })),
    events: order.events.map((event) => ({
      ...event,
      createdAt: event.createdAt.toISOString(),
    })),
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_rgba(124,58,237,0.2),_transparent_55%)]">
      <StorefrontHeader />

      <main
        id="main-content"
        className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-10 sm:px-6"
      >
        <OrderPaymentClient initialOrder={serialized} />
      </main>
    </div>
  );
}
