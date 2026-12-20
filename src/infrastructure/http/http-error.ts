import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { CatalogError } from "@/modules/catalog/catalog.service";
import { WatermarkError } from "@/modules/catalog/watermark.service";
import { SellerAuthorizationError } from "@/modules/identity/seller-auth.service";
import { InventoryError } from "@/modules/inventory/inventory.service";
import { EnvConfigurationError } from "@/shared/env/env";
import { CsrfOriginError } from "./csrf";

export function toHttpErrorResponse(error: unknown): NextResponse {
  if (error instanceof CsrfOriginError) {
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status: 403 },
    );
  }

  if (error instanceof SellerAuthorizationError) {
    const status =
      error.code === "FORBIDDEN" || error.code === "TWO_FACTOR_SETUP_REQUIRED"
        ? 403
        : 401;
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status },
    );
  }

  if (error instanceof CatalogError) {
    const status =
      error.code === "DUPLICATE_TAG" ||
      error.code === "HOLDER_CAPACITY_EXCEEDED" ||
      error.code === "DUPLICATE_ALLOCATION_HOLDER"
        ? 409
        : error.code === "TAG_NOT_FOUND" ||
            error.code === "CARD_NOT_FOUND" ||
            error.code === "HOLDER_ACCOUNT_NOT_FOUND"
          ? 404
          : 400;
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status },
    );
  }

  if (error instanceof InventoryError) {
    const status =
      error.code === "DUPLICATE_HOLDER_ACCOUNT" ||
      error.code === "HOLDER_CAPACITY_EXCEEDED"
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

  if (error instanceof WatermarkError) {
    const status = error.code === "IMAGE_TOO_LARGE" ? 413 : 400;
    return NextResponse.json(
      { code: error.code, error: error.message },
      { status },
    );
  }

  if (error instanceof EnvConfigurationError) {
    console.error(
      "[prfcard] Server environment configuration error:",
      error.message,
    );
    return NextResponse.json(
      { code: "INTERNAL_ERROR", error: "Unexpected error occurred." },
      { status: 500 },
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
