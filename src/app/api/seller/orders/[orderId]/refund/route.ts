import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createFulfillmentService } from "@/modules/fulfillment/fulfillment.factory";
import type { RefundOrderInput } from "@/modules/fulfillment/fulfillment.schemas";
import { createSellerAuthService } from "@/modules/identity/auth";
import { serializeSellerOrder } from "@/modules/orders/order.serializer";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const { orderId } = await context.params;
    const body = (await request.json()) as RefundOrderInput;
    const { order, refundRecord } =
      await createFulfillmentService().processRefund(orderId, body);
    return NextResponse.json({
      order: serializeSellerOrder(order),
      refundRecord: {
        ...refundRecord,
        createdAt: refundRecord.createdAt.toISOString(),
      },
    });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
