import { z } from "zod";

const optionalUrlSchema = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined))
  .pipe(z.url().optional());

const serverEnvSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  TEST_DATABASE_URL: z.string().min(1).optional(),
  BETTER_AUTH_SECRET: z
    .string()
    .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
  BETTER_AUTH_URL: z.url("BETTER_AUTH_URL must be a valid URL"),
  NEXT_PUBLIC_DISCORD_CONTACT_URL: optionalUrlSchema,
  NEXT_PUBLIC_DISCORD_GALLERY_URL: optionalUrlSchema,
  DISCORD_WEBHOOK_URL: optionalUrlSchema,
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

export const DEFAULT_DISCORD_CONTACT_URL =
  "https://discord.com/users/664009119006720020";
export const DEFAULT_DISCORD_GALLERY_URL = "https://discord.gg/gBqkQa8VV";

export function getPublicDiscordContactUrl(
  source: Record<string, string | undefined> = process.env,
): string {
  const raw = source["NEXT_PUBLIC_DISCORD_CONTACT_URL"]?.trim();
  if (!raw) {
    return DEFAULT_DISCORD_CONTACT_URL;
  }
  const parsed = z.url().safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_DISCORD_CONTACT_URL;
}

export function getPublicDiscordGalleryUrl(
  source: Record<string, string | undefined> = process.env,
): string {
  const raw = source["NEXT_PUBLIC_DISCORD_GALLERY_URL"]?.trim();
  if (!raw) {
    return DEFAULT_DISCORD_GALLERY_URL;
  }
  const parsed = z.url().safeParse(raw);
  return parsed.success ? parsed.data : DEFAULT_DISCORD_GALLERY_URL;
}

export function getVietQrWebhookSecret(
  source: Record<string, string | undefined> = process.env,
): string | null {
  const raw = source["VIETQR_WEBHOOK_SECRET"]?.trim();
  return raw && raw.length >= 16 ? raw : null;
}

const ALLOWED_DISCORD_WEBHOOK_HOSTS = new Set([
  "discord.com",
  "discordapp.com",
  "ptb.discord.com",
  "canary.discord.com",
]);

export function getDiscordWebhookUrl(
  source: Record<string, string | undefined> = process.env,
): string | null {
  const raw = source["DISCORD_WEBHOOK_URL"]?.trim();
  if (!raw) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    if (
      parsed.protocol !== "https:" ||
      !ALLOWED_DISCORD_WEBHOOK_HOSTS.has(parsed.hostname.toLowerCase()) ||
      !parsed.pathname.startsWith("/api/webhooks/")
    ) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}
