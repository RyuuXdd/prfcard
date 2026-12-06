import { z } from "zod";

export function slugify(raw: string): string {
  return raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "d")
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export const tagNameSchema = z
  .string()
  .trim()
  .min(1, "Tag name is required")
  .max(40, "Tag name must be 40 characters or fewer")
  .refine((value) => slugify(value).length > 0, {
    message: "Tag name must include letters or numbers",
  });

export const createTagSchema = z.object({
  name: tagNameSchema,
});

export const updateTagSchema = z.object({
  name: tagNameSchema,
});

const trimmedTagNameArray = z
  .array(tagNameSchema)
  .max(20)
  .optional()
  .default([]);

export const createProfileCardSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Profile Card title is required")
    .max(120, "Title must be 120 characters or fewer"),
  description: z
    .string()
    .trim()
    .max(2000, "Description must be 2000 characters or fewer")
    .optional()
    .default(""),
  priceUsdCents: z
    .number()
    .int("USD price must be an integer number of cents")
    .positive("International USD price must be greater than 0")
    .max(10_000_000),
  priceVnd: z
    .number()
    .int("VietQR VND price must be a whole number")
    .positive("VietQR VND price must be greater than 0")
    .max(500_000_000),
  tagIds: z.array(z.string().trim().min(1)).max(20).optional().default([]),
  newTagNames: trimmedTagNameArray,
});

export const updateProfileCardSchema = createProfileCardSchema;

export const catalogQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .max(100)
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined)),
  tagSlug: z
    .string()
    .trim()
    .max(60)
    .optional()
    .transform((v) => (v && v.length > 0 ? slugify(v) : undefined)),
});

export type CreateTagInput = z.input<typeof createTagSchema>;
export type UpdateTagInput = z.input<typeof updateTagSchema>;
export type CreateProfileCardInput = z.input<typeof createProfileCardSchema>;
export type UpdateProfileCardInput = z.input<typeof updateProfileCardSchema>;
export type CatalogQueryInput = z.input<typeof catalogQuerySchema>;

export function parseUsdToCents(raw: string): number {
  const normalized = raw.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) {
    throw new Error("International USD price must be a positive number with up to 2 decimals.");
  }
  const cents = Math.round(Number.parseFloat(normalized) * 100);
  if (!Number.isSafeInteger(cents) || cents <= 0) {
    throw new Error("International USD price must be greater than 0.");
  }
  return cents;
}

export function formatUsdCents(cents: number): string {
  const dollars = cents / 100;
  if (cents % 100 === 0) {
    return `$${dollars.toFixed(0)}`;
  }
  return `$${dollars.toFixed(2)}`;
}

export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(amount)} VND`;
}
