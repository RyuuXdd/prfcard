import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createSellerNotificationService } from "@/modules/notifications/notification.factory";
import { serializeSellerNotification } from "@/modules/notifications/notification.serializer";

export async function GET(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);

    const { searchParams } = new URL(request.url);
    const unreadOnly = searchParams.get("unreadOnly") ?? undefined;
    const limit = searchParams.get("limit") ?? undefined;

    const result = await createSellerNotificationService().listNotifications({
      unreadOnly,
      limit,
    });

    return NextResponse.json({
      unreadCount: result.unreadCount,
      notifications: result.notifications.map(serializeSellerNotification),
    });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
