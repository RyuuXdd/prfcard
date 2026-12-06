import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { SellerAuthorizationError } from "@/modules/identity/seller-auth.service";
import {
  parseUsdToCents,
  type CreateProfileCardInput,
} from "./catalog.schemas";
import { CatalogError } from "./catalog.service";
import { WatermarkError } from "./watermark.service";

export function toHttpErrorResponse(error: unknown): NextResponse {
  if (error instanceof SellerAuthorizationError) {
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

  if (error instanceof Error) {
    return NextResponse.json(
      { code: "BAD_REQUEST", error: error.message },
      { status: 400 },
    );
  }

  return NextResponse.json(
    { code: "INTERNAL_ERROR", error: "Unexpected error occurred." },
    { status: 500 },
  );
}

export interface ParsedCardFormPayload {
  input: CreateProfileCardInput;
  imageBuffer: Buffer | null;
}

function parseCommaSeparated(raw: FormDataEntryValue | null): string[] {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return [];
  }
  return raw
    .split(",")
    .map((entry) => entry.trim())
    .filter((entry) => entry.length > 0);
}

export async function parseProfileCardFormData(
  formData: FormData,
): Promise<ParsedCardFormPayload> {
  const title = String(formData.get("title") ?? "");
  const description = String(formData.get("description") ?? "");

  const priceUsdRaw = formData.get("priceUsd");
  const priceUsdCentsRaw = formData.get("priceUsdCents");
  const priceUsdCents =
    typeof priceUsdRaw === "string" && priceUsdRaw.trim().length > 0
      ? parseUsdToCents(priceUsdRaw)
      : Number(priceUsdCentsRaw);

  const priceVnd = Number(String(formData.get("priceVnd") ?? "").trim());

  const tagIds = formData
    .getAll("tagIds")
    .filter((v): v is string => typeof v === "string" && v.trim().length > 0);

  const newTagNames = [
    ...formData
      .getAll("newTagNames")
      .flatMap((entry) => parseCommaSeparated(entry)),
  ];

  const fileEntry = formData.get("image");
  let imageBuffer: Buffer | null = null;
  if (fileEntry instanceof File && fileEntry.size > 0) {
    const arrayBuffer = await fileEntry.arrayBuffer();
    imageBuffer = Buffer.from(arrayBuffer);
  }

  return {
    input: {
      title,
      description,
      priceUsdCents,
      priceVnd,
      tagIds,
      newTagNames,
    },
    imageBuffer,
  };
}
