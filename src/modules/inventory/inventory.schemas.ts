import { z } from "zod";
import { entityIdSchema } from "@/modules/catalog/catalog.schemas";
import {
  gameServerSchema,
  MAX_GIFTS_PER_CARD_INSTANCE,
} from "@/shared/domain/game-server";

export const holderInGameNameSchema = z
  .string()
  .trim()
  .min(1, "Holder Account in-game name is required")
  .max(60, "In-game name must be 60 characters or fewer");

export const createHolderAccountSchema = z.object({
  gameServer: gameServerSchema,
  inGameName: holderInGameNameSchema,
  notes: z
    .string()
    .trim()
    .max(500, "Notes must be 500 characters or fewer")
    .optional()
    .default(""),
});

export const updateHolderAccountSchema = createHolderAccountSchema;

export const remainingGiftsSchema = z
  .number()
  .int("Remaining gifts must be a whole number")
  .min(0, "Remaining gifts cannot be negative")
  .max(
    MAX_GIFTS_PER_CARD_INSTANCE,
    `Each Card Instance can hold at most ${MAX_GIFTS_PER_CARD_INSTANCE} gifts`,
  );

export const upsertCardInstanceSchema = z.object({
  profileCardId: entityIdSchema,
  holderAccountId: entityIdSchema,
  remainingGifts: remainingGiftsSchema,
});

export const updateCardInstanceStockSchema = z.object({
  remainingGifts: remainingGiftsSchema,
});

export const refillCardInstanceSchema = z.object({
  remainingGifts: z
    .number()
    .int("Refill gift count must be a whole number")
    .min(1, "Refill must restore at least 1 gift")
    .max(
      MAX_GIFTS_PER_CARD_INSTANCE,
      `Refill cannot exceed ${MAX_GIFTS_PER_CARD_INSTANCE} gifts per Card Instance`,
    )
    .optional()
    .default(MAX_GIFTS_PER_CARD_INSTANCE),
});

export type CreateHolderAccountInput = z.input<typeof createHolderAccountSchema>;
export type UpdateHolderAccountInput = z.input<typeof updateHolderAccountSchema>;
export type UpsertCardInstanceInput = z.input<typeof upsertCardInstanceSchema>;
export type UpdateCardInstanceStockInput = z.input<
  typeof updateCardInstanceStockSchema
>;
export type RefillCardInstanceInput = z.input<typeof refillCardInstanceSchema>;
