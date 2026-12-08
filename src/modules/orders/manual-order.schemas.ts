import { z } from "zod";
import { gameServerSchema } from "@/shared/domain/game-server";
import { entityIdSchema } from "@/shared/validation/id.schema";
import {
  buyerIgnSchema,
  emailAddressSchema,
  orderNotesSchema,
  sanitizePlainText,
} from "./order.schemas";

export const manualSalesChannelSchema = z.enum(["DISCORD", "OTHER"]);
export type ManualSalesChannel = z.infer<typeof manualSalesChannelSchema>;

export const currencyCodeSchema = z
  .string()
  .trim()
  .transform((val) => val.toUpperCase())
  .refine((val) => /^[A-Z]{3}$/.test(val), {
    message: "Currency must be a 3-letter ISO code (e.g. USD, VND, EUR)",
  });

const optionalBuyerEmailSchema = z
  .string()
  .trim()
  .optional()
  .transform((val) => (val && val.length > 0 ? val : undefined))
  .pipe(emailAddressSchema.optional())
  .transform((val) => val ?? null);

export const createManualOrderSchema = z.object({
  salesChannel: manualSalesChannelSchema,
  buyerName: z
    .string()
    .trim()
    .min(1, "Buyer Name is required")
    .max(80, "Buyer Name must be 80 characters or fewer")
    .transform((val) => sanitizePlainText(val))
    .refine((val) => val.length > 0, {
      message: "Buyer Name is required",
    }),
  buyerDiscordId: z
    .string()
    .trim()
    .min(1, "Discord ID is required")
    .max(80, "Discord ID must be 80 characters or fewer")
    .transform((val) => sanitizePlainText(val))
    .refine((val) => val.length > 0, {
      message: "Discord ID is required",
    }),
  buyerEmail: optionalBuyerEmailSchema,
  profileCardId: entityIdSchema,
  gameServer: gameServerSchema,
  buyerIgns: z
    .array(buyerIgnSchema)
    .min(1, "At least one Buyer IGN is required")
    .max(30, "A Manual Order can contain at most 30 copies"),
  unitPrice: z
    .number()
    .int("Negotiated unit price must be a positive integer")
    .positive("Negotiated unit price must be greater than 0"),
  currency: currencyCodeSchema,
  paymentMethod: z
    .string()
    .trim()
    .min(1, "Payment method is required")
    .max(60, "Payment method must be 60 characters or fewer")
    .transform((val) => sanitizePlainText(val))
    .refine((val) => val.length > 0, {
      message: "Payment method is required",
    }),
  notes: orderNotesSchema,
});

export type CreateManualOrderInput = z.input<typeof createManualOrderSchema>;

export const extendReservationSchema = z.object({
  additionalMinutes: z
    .number()
    .int("Extension duration must be a whole number of minutes")
    .min(5, "Extend reservation by at least 5 minutes")
    .max(1440, "Maximum single reservation extension is 24 hours (1440 minutes)")
    .default(30),
});

export type ExtendReservationInput = z.input<typeof extendReservationSchema>;
