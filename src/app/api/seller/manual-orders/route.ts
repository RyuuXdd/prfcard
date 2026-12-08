import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createManualOrderService } from "@/modules/orders/manual-order.factory";
import type { CreateManualOrderInput } from "@/modules/orders/manual-order.schemas";
import { serializeSellerOrder } from "@/modules/orders/order.serializer";

export async function POST(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const body = (await request.json()) as CreateManualOrderInput;
    const order = await createManualOrderService().createManualOrder(body);
    return NextResponse.json(
      { order: serializeSellerOrder(order) },
      { status: 201 },
    );
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
