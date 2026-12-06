import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { createOrderService } from "@/modules/orders/order.factory";

export async function GET(
  _request: Request,
  context: { params: Promise<{ trackingToken: string }> },
) {
  try {
    const { trackingToken } = await context.params;
    const order =
      await createOrderService().getOrderByTrackingToken(trackingToken);
    if (!order) {
      return NextResponse.json(
        { code: "ORDER_NOT_FOUND", error: "Order not found." },
        { status: 404 },
      );
    }
    return NextResponse.json({ order });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
