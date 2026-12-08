import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { CatalogError } from "@/modules/catalog/catalog.service";
import { WatermarkError } from "@/modules/catalog/watermark.service";
import { FulfillmentError } from "@/modules/fulfillment/fulfillment.service";
import { BuyerAuthorizationError } from "@/modules/identity/buyer-auth.service";
import { SellerAuthorizationError } from "@/modules/identity/seller-auth.service";
import { InventoryError } from "@/modules/inventory/inventory.service";
import { NotificationError } from "@/modules/notifications/notification.service";
import { OrderError } from "@/modules/orders/order.service";
import { PaymentError } from "@/modules/payments/payment.service";

export function toHttpErrorResponse(error: unknown): NextResponse {
  if (error instanceof SellerAuthorizationError) {
    const status = error.code === "FORBIDDEN" ? 403 : 401;
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status },
    );
  }

  if (error instanceof BuyerAuthorizationError) {
    const status = error.code === "FORBIDDEN" ? 403 : 401;
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status },
    );
  }

  if (error instanceof CatalogError) {
    const status =
      error.code === "DUPLICATE_TAG"
        ? 409
        : error.code === "TAG_NOT_FOUND" || error.code === "CARD_NOT_FOUND"
          ? 404
          : 400;
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status },
    );
  }

  if (error instanceof InventoryError) {
    const status =
      error.code === "DUPLICATE_HOLDER_ACCOUNT"
        ? 409
        : error.code === "HOLDER_ACCOUNT_NOT_FOUND" ||
            error.code === "PROFILE_CARD_NOT_FOUND" ||
            error.code === "CARD_INSTANCE_NOT_FOUND"
          ? 404
          : 400;
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status },
    );
  }

  if (error instanceof OrderError) {
    const status =
      error.code === "OUT_OF_STOCK" ||
      error.code === "ORDER_NOT_CANCELLABLE" ||
      error.code === "ORDER_NOT_PENDING_PAYMENT" ||
      error.code === "MANUAL_ORDER_REQUIRED" ||
      error.code === "BUYER_IGN_LOCKED"
        ? 409
        : error.code === "ORDER_NOT_FOUND" ||
            error.code === "ORDER_ITEM_NOT_FOUND" ||
            error.code === "PROFILE_CARD_NOT_FOUND"
          ? 404
          : 400;
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status },
    );
  }

  if (error instanceof PaymentError) {
    const status =
      error.code === "INVALID_WEBHOOK_SIGNATURE"
        ? 401
        : error.code === "ORDER_NOT_FOUND"
          ? 404
          : error.code === "ORDER_NOT_IN_PAYMENT_REVIEW" ||
              error.code === "OUT_OF_STOCK"
            ? 409
            : 400;
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status },
    );
  }

  if (error instanceof FulfillmentError) {
    const status =
      error.code === "ORDER_NOT_FOUND" || error.code === "ORDER_ITEM_NOT_FOUND"
        ? 404
        : 409;
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status },
    );
  }

  if (error instanceof NotificationError) {
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status: 404 },
    );
  }

  if (error instanceof WatermarkError) {
    const status = error.code === "IMAGE_TOO_LARGE" ? 413 : 400;
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status },
    );
  }

  if (error instanceof ZodError) {
    return NextResponse.json(
      {
        code: "VALIDATION_ERROR",
        error: error.issues[0]?.message ?? "Invalid request payload.",
        issues: error.issues,
      },
      { status: 400 },
    );
  }

  return NextResponse.json(
    { code: "INTERNAL_ERROR", error: "Unexpected error occurred." },
    { status: 500 },
  );
}
