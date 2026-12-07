import { createPaymentService } from "@/modules/payments/payment.factory";
import { handleVietQrWebhookRequest } from "@/modules/payments/webhook-handler";

export async function POST(request: Request) {
  return handleVietQrWebhookRequest(request, createPaymentService());
}
