import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createFulfillmentService } from "@/modules/fulfillment/fulfillment.factory";
import type { FulfillOrderItemInput } from "@/modules/fulfillment/fulfillment.schemas";
import { createSellerAuthService } from "@/modules/identity/auth";
import { serializeSellerOrder } from "@/modules/orders/order.serializer";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string; itemId: string }> },
) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const { orderId, itemId } = await context.params;
    const body = (await request.json()) as FulfillOrderItemInput;
    const order = await createFulfillmentService().transitionOrderItemStatus(
      orderId,
      itemId,
      body,
    );
    return NextResponse.json({ order: serializeSellerOrder(order) });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
