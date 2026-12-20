import { randomUUID } from "node:crypto";
import {
  cardAllocationInputSchema,
  usdPriceStringSchema,
  type CardAllocationInput,
  type CreateProfileCardInput,
} from "@/modules/catalog/catalog.schemas";
import { WatermarkError } from "@/modules/catalog/watermark.service";
import { z } from "zod";

export { toHttpErrorResponse } from "./http-error";

export const MAX_PREVIEW_UPLOAD_BYTES = 8 * 1024 * 1024;
export const MAX_ORIGINAL_UPLOAD_BYTES = 20 * 1024 * 1024;
export const MAX_CARD_FORM_BODY_BYTES = 30 * 1024 * 1024;

const ALLOWED_UPLOAD_CONTENT_TYPES = [
  "image/png",
  "image/jpeg",
  "image/webp",
] as const;

export type AllowedUploadContentType =
  (typeof ALLOWED_UPLOAD_CONTENT_TYPES)[number];

const CONTENT_TYPE_TO_EXTENSION: Record<AllowedUploadContentType, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export const presignUploadRequestSchema = z
  .object({
    purpose: z.enum(["preview", "original"]),
    contentType: z.enum(ALLOWED_UPLOAD_CONTENT_TYPES),
    sizeBytes: z.number().int().positive("File size must be positive"),
  })
  .superRefine((data, ctx) => {
    const maxBytes =
      data.purpose === "original"
        ? MAX_ORIGINAL_UPLOAD_BYTES
        : MAX_PREVIEW_UPLOAD_BYTES;
    if (data.sizeBytes > maxBytes) {
      ctx.addIssue({
        code: "custom",
        path: ["sizeBytes"],
        message: `File exceeds maximum size of ${maxBytes} bytes for ${data.purpose}.`,
      });
    }
  });

export type PresignUploadRequest = z.infer<typeof presignUploadRequestSchema>;

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function buildSellerStagingKey(
  sellerId: string,
  contentType: AllowedUploadContentType,
): string {
  if (!/^[a-zA-Z0-9_-]+$/.test(sellerId)) {
    throw new Error("Invalid seller ID for staging key.");
  }
  const ext = CONTENT_TYPE_TO_EXTENSION[contentType];
  return `staging/${sellerId}/${randomUUID()}.${ext}`;
}

export function assertOwnedStagingKey(key: string, sellerId: string): string {
  const trimmed = key.trim();
  const pattern = new RegExp(
    `^staging/${escapeRegExp(sellerId)}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\\.(png|jpg|jpeg|webp)$`,
    "i",
  );
  if (!pattern.test(trimmed)) {
    throw new WatermarkError(
      "INVALID_IMAGE",
      "Invalid or unauthorized staged upload key.",
    );
  }
  return trimmed;
}

export function assertRequestBodySize(
  request: Request,
  maxBytes: number = MAX_CARD_FORM_BODY_BYTES,
): void {
  const rawLength = request.headers.get("content-length");
  if (!rawLength) {
    return;
  }
  const parsed = Number.parseInt(rawLength, 10);
  if (Number.isFinite(parsed) && parsed > maxBytes) {
    throw new WatermarkError(
      "IMAGE_TOO_LARGE",
      `Request body exceeds maximum allowed size of ${maxBytes} bytes.`,
    );
  }
}

export interface ParsedCardFormPayload {
  input: CreateProfileCardInput;
  imageBuffer: Buffer | null;
  originalImageBuffer: Buffer | null;
  stagedPreviewKey: string | null;
  stagedOriginalKey: string | null;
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

function parseAllocationsJson(
  raw: FormDataEntryValue | null,
): CardAllocationInput[] | undefined {
  if (typeof raw !== "string" || raw.trim().length === 0) {
    return undefined;
  }
  let decoded: unknown;
  try {
    decoded = JSON.parse(raw);
  } catch {
    throw new z.ZodError([
      {
        code: "custom",
        path: ["allocations"],
        message: "Invalid server allocations JSON payload.",
      },
    ]);
  }
  return z.array(cardAllocationInputSchema).parse(decoded);
}

export async function parseProfileCardFormData(
  formData: FormData,
): Promise<ParsedCardFormPayload> {
  const description = String(formData.get("description") ?? "");

  const priceUsdRaw = formData.get("priceUsd");
  const priceUsdCentsRaw = formData.get("priceUsdCents");
  const priceUsdCents =
    typeof priceUsdRaw === "string" && priceUsdRaw.trim().length > 0
      ? usdPriceStringSchema.parse(priceUsdRaw)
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

  const allocations = parseAllocationsJson(formData.get("allocations"));

  const fileEntry = formData.get("image");
  let imageBuffer: Buffer | null = null;
  if (fileEntry instanceof File && fileEntry.size > 0) {
    const arrayBuffer = await fileEntry.arrayBuffer();
    imageBuffer = Buffer.from(arrayBuffer);
  }

  const originalFileEntry = formData.get("originalImage");
  let originalImageBuffer: Buffer | null = null;
  if (originalFileEntry instanceof File && originalFileEntry.size > 0) {
    const arrayBuffer = await originalFileEntry.arrayBuffer();
    originalImageBuffer = Buffer.from(arrayBuffer);
  }

  const rawStagedPreview = formData.get("stagedPreviewKey");
  const stagedPreviewKey =
    typeof rawStagedPreview === "string" && rawStagedPreview.trim().length > 0
      ? rawStagedPreview.trim()
      : null;

  const rawStagedOriginal = formData.get("stagedOriginalKey");
  const stagedOriginalKey =
    typeof rawStagedOriginal === "string" && rawStagedOriginal.trim().length > 0
      ? rawStagedOriginal.trim()
      : null;

  return {
    input: {
      description,
      priceUsdCents,
      priceVnd,
      tagIds,
      newTagNames,
      ...(allocations !== undefined ? { allocations } : {}),
    },
    imageBuffer,
    originalImageBuffer,
    stagedPreviewKey,
    stagedOriginalKey,
  };
}
