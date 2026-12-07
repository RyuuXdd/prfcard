import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { getVietQrWebhookSecret } from "@/shared/env/env";
import {
  verifyVietQrWebhookSignature,
  type VietQrWebhookPayloadInput,
} from "./payment.schemas";
import { PaymentError, type PaymentService } from "./payment.service";

export async function handleVietQrWebhookRequest(
  request: Request,
  paymentService: PaymentService,
  env: Record<string, string | undefined> = process.env,
): Promise<NextResponse> {
  try {
    const rawBody = await request.text();
    const signatureHeader = request.headers.get("x-vietqr-signature");
    const secret = getVietQrWebhookSecret(env);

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

    const result = await paymentService.processVietQrWebhook(payload);
    return NextResponse.json(result, { status: 200 });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
