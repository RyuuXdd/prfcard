import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createBuyerAuthService } from "@/modules/identity/auth";
import { createOrderService } from "@/modules/orders/order.factory";
import type { GuestCheckoutInput } from "@/modules/orders/order.schemas";
import { serializePublicOrder } from "@/modules/orders/order.serializer";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as GuestCheckoutInput;
    const verifiedBuyer =
      await createBuyerAuthService().getAuthenticatedBuyer(request.headers);

    const order = await createOrderService().createWebsiteGuestOrder(body, {
      buyerUserId: verifiedBuyer?.buyer.id ?? null,
    });
    return NextResponse.json(
      { order: serializePublicOrder(order) },
      { status: 201 },
    );
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
