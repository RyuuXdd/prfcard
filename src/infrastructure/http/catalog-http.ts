import {
  cardAllocationInputSchema,
  usdPriceStringSchema,
  type CardAllocationInput,
  type CreateProfileCardInput,
} from "@/modules/catalog/catalog.schemas";
import { z } from "zod";

export { toHttpErrorResponse } from "./http-error";

export interface ParsedCardFormPayload {
  input: CreateProfileCardInput;
  imageBuffer: Buffer | null;
  originalImageBuffer: Buffer | null;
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
  };
}
