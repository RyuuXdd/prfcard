import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createSellerNotificationService } from "@/modules/notifications/notification.factory";
import { serializeSellerNotification } from "@/modules/notifications/notification.serializer";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const { id } = await context.params;
    const result = await createSellerNotificationService().markAsRead(id);

    return NextResponse.json({
      notification: serializeSellerNotification(result.notification),
      unreadCount: result.unreadCount,
    });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
