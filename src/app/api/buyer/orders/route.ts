import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createBuyerAuthService } from "@/modules/identity/auth";
import { createOrderService } from "@/modules/orders/order.factory";
import { serializePublicOrder } from "@/modules/orders/order.serializer";

export async function GET(request: Request) {
  try {
    const verified = await createBuyerAuthService().requireBuyer(
      request.headers,
    );
    const orders = await createOrderService().listOrdersForBuyer(
      verified.buyer.id,
    );

    return NextResponse.json({
      buyer: {
        id: verified.buyer.id,
        email: verified.buyer.email,
        name: verified.buyer.name,
        role: verified.buyer.role,
        emailVerified: verified.buyer.emailVerified,
      },
      orders: orders.map(serializePublicOrder),
    });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
