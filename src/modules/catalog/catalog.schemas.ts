import { z } from "zod";
import {
  gameServerSchema,
  MAX_GIFTS_PER_CARD_INSTANCE,
} from "@/shared/domain/game-server";
import { entityIdSchema } from "@/shared/validation/id.schema";

export { entityIdSchema };

export const PROFILE_CARD_CODE_PREFIX = "XDD";

export function formatProfileCardCode(codeNumber: number): string {
  const normalized = Math.max(1, Math.trunc(codeNumber));
  return `${PROFILE_CARD_CODE_PREFIX}-${String(normalized).padStart(3, "0")}`;
}

export function formatProfileCardSlug(codeNumber: number): string {
  return formatProfileCardCode(codeNumber).toLowerCase();
}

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

export const cardSlugSchema = z
  .string()
  .trim()
  .min(1, "Profile Card slug is required")
  .max(140, "Profile Card slug is too long")
  .regex(/^[a-z0-9-]+$/, "Invalid Profile Card slug format");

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

export const usdPriceStringSchema = z
  .string()
  .trim()
  .regex(
    /^\d+(\.\d{1,2})?$/,
    "International USD price must be a positive number with up to 2 decimals.",
  )
  .transform((raw) => Math.round(Number.parseFloat(raw) * 100))
  .refine((cents) => Number.isSafeInteger(cents) && cents > 0, {
    message: "International USD price must be greater than 0.",
  });

const trimmedTagNameArray = z
  .array(tagNameSchema)
  .max(20)
  .optional()
  .default([]);

export const cardAllocationInputSchema = z
  .object({
    gameServer: gameServerSchema,
    holderAccountId: entityIdSchema.optional(),
    holderInGameName: z
      .string()
      .trim()
      .min(1, "Holder Account in-game name is required")
      .max(60, "In-game name must be 60 characters or fewer")
      .optional(),
    remainingGifts: z
      .number()
      .int("Remaining gifts must be a whole number")
      .min(0, "Remaining gifts cannot be negative")
      .max(
        MAX_GIFTS_PER_CARD_INSTANCE,
        `Each Card Instance can hold at most ${MAX_GIFTS_PER_CARD_INSTANCE} gifts`,
      ),
  })
  .refine(
    (entry) =>
      Boolean(entry.holderAccountId) ||
      Boolean(entry.holderInGameName && entry.holderInGameName.length > 0),
    {
      message:
        "Each Game Server allocation must select or enter a Holder Account IGN.",
    },
  );

export const createProfileCardSchema = z.object({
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
    .int("VND price must be a whole number")
    .positive("VND price must be greater than 0")
    .max(500_000_000),
  tagIds: z.array(entityIdSchema).max(20).optional().default([]),
  newTagNames: trimmedTagNameArray,
  allocations: z.array(cardAllocationInputSchema).max(30).optional(),
});

export const updateProfileCardSchema = createProfileCardSchema;

export const CATALOG_SORT_OPTIONS = [
  "newest",
  "oldest",
  "price_asc",
  "price_desc",
] as const;

export type CatalogSort = (typeof CATALOG_SORT_OPTIONS)[number];

export const catalogSortSchema = z.enum(CATALOG_SORT_OPTIONS);

export const CATALOG_STOCK_FILTERS = [
  "all",
  "in_stock",
  "out_of_stock",
] as const;

export type CatalogStockFilter = (typeof CATALOG_STOCK_FILTERS)[number];

export const catalogStockFilterSchema = z.enum(CATALOG_STOCK_FILTERS);

export const DEFAULT_CATALOG_PAGE_SIZE = 24;
export const MAX_CATALOG_PAGE_SIZE = 48;

const positiveIntQuerySchema = (options: {
  defaultValue: number;
  max: number;
  label: string;
}) =>
  z
    .union([z.string(), z.number()])
    .optional()
    .transform((value) => {
      if (value === undefined) {
        return options.defaultValue;
      }
      if (typeof value === "number") {
        return value;
      }
      const trimmed = value.trim();
      if (trimmed.length === 0) {
        return options.defaultValue;
      }
      if (!/^\d+$/.test(trimmed)) {
        return Number.NaN;
      }
      return Number.parseInt(trimmed, 10);
    })
    .refine(
      (n) => Number.isInteger(n) && n >= 1 && n <= options.max,
      {
        message: `${options.label} must be an integer between 1 and ${options.max}.`,
      },
    );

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
  server: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v : undefined))
    .pipe(gameServerSchema.optional()),
  stock: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v.toLowerCase() : undefined))
    .pipe(catalogStockFilterSchema.optional())
    .transform((v): CatalogStockFilter => v ?? "all"),
  sort: z
    .string()
    .trim()
    .optional()
    .transform((v) => (v && v.length > 0 ? v.toLowerCase() : undefined))
    .pipe(catalogSortSchema.optional())
    .transform((v): CatalogSort => v ?? "newest"),
  page: positiveIntQuerySchema({
    defaultValue: 1,
    max: 1000,
    label: "page",
  }),
  limit: positiveIntQuerySchema({
    defaultValue: DEFAULT_CATALOG_PAGE_SIZE,
    max: MAX_CATALOG_PAGE_SIZE,
    label: "limit",
  }),
});

export type CreateTagInput = z.input<typeof createTagSchema>;
export type UpdateTagInput = z.input<typeof updateTagSchema>;
export type CardAllocationInput = z.input<typeof cardAllocationInputSchema>;
export type CreateProfileCardInput = z.input<typeof createProfileCardSchema>;
export type UpdateProfileCardInput = z.input<typeof updateProfileCardSchema>;
export type CatalogQueryInput = z.input<typeof catalogQuerySchema>;

export function parseUsdToCents(raw: string): number {
  return usdPriceStringSchema.parse(raw);
}

export function formatUsdCents(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const absCents = Math.abs(cents);
  const dollars = absCents / 100;
  if (absCents % 100 === 0) {
    return `${sign}$${dollars.toFixed(0)}`;
  }
  return `${sign}$${dollars.toFixed(2)}`;
}

export function formatVnd(amount: number): string {
  return `${new Intl.NumberFormat("en-US", {
    maximumFractionDigits: 0,
  }).format(amount)} VND`;
}
