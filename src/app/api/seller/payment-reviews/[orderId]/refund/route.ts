import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createPaymentService } from "@/modules/payments/payment.factory";
import type { ResolvePaymentReviewInput } from "@/modules/payments/payment.schemas";

export async function POST(
  request: Request,
  context: { params: Promise<{ orderId: string }> },
) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const { orderId } = await context.params;
    const body = (await request.json().catch(() => ({}))) as ResolvePaymentReviewInput;
    const order = await createPaymentService().routePaymentReviewToRefund(
      orderId,
      body,
    );
    return NextResponse.json({ order });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
