import { z } from "zod";
import {
  OWNER_DISCORD_CONTACT_URL,
  OWNER_DISCORD_GALLERY_URL,
} from "@/shared/domain/owner-contact";

export const DEFAULT_DISCORD_CONTACT_URL = OWNER_DISCORD_CONTACT_URL;
export const DEFAULT_DISCORD_GALLERY_URL = OWNER_DISCORD_GALLERY_URL;

function lockedOptionalUrlSchema(expectedUrl: string, envName: string) {
  return z
    .string()
    .trim()
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined))
    .refine((value) => value === undefined || value === expectedUrl, {
      message: `${envName} is locked to the official Owner URL (${expectedUrl}) and cannot be overridden.`,
    });
}

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  TEST_DATABASE_URL: z.string().min(1).optional(),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.url("BETTER_AUTH_URL must be a valid URL"),
  NEXT_PUBLIC_DISCORD_CONTACT_URL: lockedOptionalUrlSchema(
    OWNER_DISCORD_CONTACT_URL,
    "NEXT_PUBLIC_DISCORD_CONTACT_URL",
  ),
  NEXT_PUBLIC_DISCORD_GALLERY_URL: lockedOptionalUrlSchema(
    OWNER_DISCORD_GALLERY_URL,
    "NEXT_PUBLIC_DISCORD_GALLERY_URL",
  ),
});

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(
  source: Record<string, string | undefined> = process.env,
): ServerEnv {
  return serverEnvSchema.parse(source);
}

const sellerBootstrapEnvSchema = z.object({
  SELLER_BOOTSTRAP_EMAIL: z.email("SELLER_BOOTSTRAP_EMAIL must be a valid email"),
  SELLER_BOOTSTRAP_PASSWORD: z
    .string()
    .min(12, "SELLER_BOOTSTRAP_PASSWORD must be at least 12 characters"),
  SELLER_BOOTSTRAP_NAME: z
    .string()
    .trim()
    .min(1)
    .max(80)
    .default("prfcard Seller"),
});

export interface SellerBootstrapCredentials {
  email: string;
  password: string;
  name: string;
}

export function parseSellerBootstrapEnv(
  source: Record<string, string | undefined> = process.env,
): SellerBootstrapCredentials {
  const parsed = sellerBootstrapEnvSchema.parse(source);
  return {
    email: parsed.SELLER_BOOTSTRAP_EMAIL.toLowerCase(),
    password: parsed.SELLER_BOOTSTRAP_PASSWORD,
    name: parsed.SELLER_BOOTSTRAP_NAME,
  };
}

export function getPublicDiscordContactUrl(
  _source?: Record<string, string | undefined>,
): typeof OWNER_DISCORD_CONTACT_URL {
  void _source;
  return OWNER_DISCORD_CONTACT_URL;
}

export function getPublicDiscordGalleryUrl(
  _source?: Record<string, string | undefined>,
): typeof OWNER_DISCORD_GALLERY_URL {
  void _source;
  return OWNER_DISCORD_GALLERY_URL;
}
