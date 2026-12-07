import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createPaymentService } from "@/modules/payments/payment.factory";

export async function GET(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const url = new URL(request.url);
    const includeResolved = url.searchParams.get("includeResolved") === "true";
    const orders = await createPaymentService().listPaymentReviewOrders({
      includeResolved,
    });
    return NextResponse.json({ orders });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
