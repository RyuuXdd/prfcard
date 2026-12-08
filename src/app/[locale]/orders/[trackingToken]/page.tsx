import { notFound } from "next/navigation";
import { setRequestLocale } from "next-intl/server";
import { OrderPaymentClient } from "@/components/order-payment-client";
import { StorefrontHeader } from "@/components/storefront-header";
import { createOrderService } from "@/modules/orders/order.factory";
import { serializePublicOrder } from "@/modules/orders/order.serializer";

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

  const serialized = serializePublicOrder(order);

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
