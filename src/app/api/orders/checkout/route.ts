import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { createOrderService } from "@/modules/orders/order.factory";
import type { GuestCheckoutInput } from "@/modules/orders/order.schemas";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as GuestCheckoutInput;
    const order = await createOrderService().createWebsiteGuestOrder(body);
    return NextResponse.json({ order }, { status: 201 });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
