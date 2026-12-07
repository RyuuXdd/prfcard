import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createPaymentService } from "@/modules/payments/payment.factory";
import {
  verifyVietQrWebhookSignature,
  type VietQrWebhookPayloadInput,
} from "@/modules/payments/payment.schemas";
import { PaymentError } from "@/modules/payments/payment.service";
import { getVietQrWebhookSecret } from "@/shared/env/env";

export async function POST(request: Request) {
  try {
    const rawBody = await request.text();
    const signatureHeader = request.headers.get("x-vietqr-signature");
    const secret = getVietQrWebhookSecret(process.env);

    if (
      !verifyVietQrWebhookSignature({
        rawBody,
        signatureHeader,
        secret,
      })
    ) {
      throw new PaymentError(
        "INVALID_WEBHOOK_SIGNATURE",
        "Invalid or missing VietQR webhook signature.",
      );
    }

    let payload: VietQrWebhookPayloadInput;
    try {
      payload = JSON.parse(rawBody) as VietQrWebhookPayloadInput;
    } catch {
      return NextResponse.json(
        { code: "INVALID_JSON", error: "Webhook body must be valid JSON." },
        { status: 400 },
      );
    }

    const result = await createPaymentService().processVietQrWebhook(payload);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
