import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createManualOrderService } from "@/modules/orders/manual-order.factory";
import type { ExtendReservationInput } from "@/modules/orders/manual-order.schemas";
import { serializeSellerOrder } from "@/modules/orders/order.serializer";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const { orderId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as ExtendReservationInput;
    const order = await createManualOrderService().extendManualOrderReservation(
      orderId,
      body,
    );
    return NextResponse.json({ order: serializeSellerOrder(order) });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
