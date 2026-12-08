import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createOrderService } from "@/modules/orders/order.factory";

export async function GET(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const orders = await createOrderService().listSellerOrders();
    return NextResponse.json({ orders });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
