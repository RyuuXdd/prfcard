import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { createOrderService } from "@/modules/orders/order.factory";

export async function POST(
  _request: Request,
  context: { params: Promise<{ trackingToken: string }> },
) {
  try {
    const { trackingToken } = await context.params;
    const order =
      await createOrderService().cancelUnpaidOrderByTrackingToken(
        trackingToken,
      );
    return NextResponse.json({ order });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
