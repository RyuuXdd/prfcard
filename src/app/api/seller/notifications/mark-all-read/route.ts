import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createSellerNotificationService } from "@/modules/notifications/notification.factory";

export async function POST(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const result = await createSellerNotificationService().markAllAsRead();
    return NextResponse.json(result);
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
