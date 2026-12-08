import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createOrderService } from "@/modules/orders/order.factory";
import type { GuestOrderLookupInput } from "@/modules/orders/order.schemas";

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as GuestOrderLookupInput;
    const order = await createOrderService().lookupOrderByEmailAndCode(body);
    if (!order) {
      return NextResponse.json(
        {
          code: "ORDER_NOT_FOUND",
          error: "No Order matched that Email and Order Code.",
        },
        { status: 404 },
      );
    }
    return NextResponse.json({ order });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
