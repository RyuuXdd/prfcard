import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createOrderService } from "@/modules/orders/order.factory";

export async function GET(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const { orderId } = await context.params;
    const order = await createOrderService().getSellerOrderById(orderId);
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
