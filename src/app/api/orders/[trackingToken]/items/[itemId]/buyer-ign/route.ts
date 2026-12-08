import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createOrderService } from "@/modules/orders/order.factory";
import type { UpdateBuyerIgnInput } from "@/modules/orders/order.schemas";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ trackingToken: string; itemId: string }> },
) {
  try {
    const { trackingToken, itemId } = await context.params;
    const body = (await request.json()) as UpdateBuyerIgnInput;
    const order =
      await createOrderService().updateOrderItemBuyerIgnByTrackingToken(
        trackingToken,
        itemId,
        body,
      );
    return NextResponse.json({ order });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
