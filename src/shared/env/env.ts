import { z, type ZodError } from "zod";
import {
  OWNER_DISCORD_CONTACT_URL,
  OWNER_DISCORD_GALLERY_URL,
} from "@/shared/domain/owner-contact";

export class EnvConfigurationError extends Error {
  public readonly code = "ENV_CONFIGURATION_ERROR" as const;

  constructor(message: string, options?: ErrorOptions) {
    super(message, options);
    this.name = "EnvConfigurationError";
  }
}

function formatEnvIssues(error: ZodError): string {
  return error.issues
    .map((issue) => {
      const path = issue.path.length > 0 ? `${issue.path.join(".")}: ` : "";
      return `${path}${issue.message}`;
    })
    .join("; ");
}

function parseEnvSchema<T>(
  schema: z.ZodType<T>,
  source: unknown,
  label: string,
): T {
  const result = schema.safeParse(source);
  if (!result.success) {
    throw new EnvConfigurationError(
      `Invalid ${label}: ${formatEnvIssues(result.error)}`,
      { cause: result.error },
    );
  }
  return result.data;
}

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

function emptyToUndefined(value: string | undefined): string | undefined {
  return value && value.trim().length > 0 ? value.trim() : undefined;
}

export function isLoopbackHostname(hostname: string): boolean {
  const normalized = hostname.trim().toLowerCase();
  return (
    normalized === "localhost" ||
    normalized === "127.0.0.1" ||
    normalized === "::1" ||
    normalized === "[::1]"
  );
}

function hasDatabaseTls(connectionString: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    return false;
  }

  if (isLoopbackHostname(parsed.hostname)) {
    return true;
  }

  const sslMode = parsed.searchParams.get("sslmode")?.trim().toLowerCase();
  const ssl = parsed.searchParams.get("ssl")?.trim().toLowerCase();
  return (
    sslMode === "require" ||
    sslMode === "verify-ca" ||
    sslMode === "verify-full" ||
    ssl === "true"
  );
}

const BUCKET_NAME_PATTERN = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;

export type StorageProvider = "local" | "s3";

export interface S3StorageConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicBucket: string;
  privateBucket: string;
  publicBaseUrl?: string;
}

export type StorageEnv =
  | { provider: "local" }
  | { provider: "s3"; s3: S3StorageConfig };

const httpsUrlSchema = (label: string) =>
  z
    .url(`${label} must be a valid URL`)
    .refine(
      (raw) => {
        try {
          return new URL(raw).protocol === "https:";
        } catch {
          return false;
        }
      },
      { message: `${label} must use https://` },
    );

const s3StorageConfigSchema = z
  .object({
    STORAGE_S3_ENDPOINT: httpsUrlSchema("STORAGE_S3_ENDPOINT"),
    STORAGE_S3_REGION: z.string().trim().min(1, "STORAGE_S3_REGION is required"),
    STORAGE_S3_ACCESS_KEY_ID: z
      .string()
      .trim()
      .min(1, "STORAGE_S3_ACCESS_KEY_ID is required"),
    STORAGE_S3_SECRET_ACCESS_KEY: z
      .string()
      .trim()
      .min(1, "STORAGE_S3_SECRET_ACCESS_KEY is required"),
    STORAGE_PUBLIC_BUCKET: z
      .string()
      .trim()
      .regex(
        BUCKET_NAME_PATTERN,
        "STORAGE_PUBLIC_BUCKET must be a valid S3 bucket name",
      ),
    STORAGE_PRIVATE_BUCKET: z
      .string()
      .trim()
      .regex(
        BUCKET_NAME_PATTERN,
        "STORAGE_PRIVATE_BUCKET must be a valid S3 bucket name",
      ),
    STORAGE_PUBLIC_BASE_URL: z
      .string()
      .optional()
      .transform(emptyToUndefined)
      .pipe(httpsUrlSchema("STORAGE_PUBLIC_BASE_URL").optional()),
  })
  .refine(
    (data) => data.STORAGE_PUBLIC_BUCKET !== data.STORAGE_PRIVATE_BUCKET,
    {
      path: ["STORAGE_PRIVATE_BUCKET"],
      message:
        "STORAGE_PRIVATE_BUCKET must be different from STORAGE_PUBLIC_BUCKET to preserve public/private isolation.",
    },
  );

const serverEnvSchema = z
  .object({
    NODE_ENV: z.string().optional(),
    DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
    DIRECT_DATABASE_URL: z
      .string()
      .optional()
      .transform(emptyToUndefined),
    TEST_DATABASE_URL: z
      .string()
      .optional()
      .transform(emptyToUndefined),
    BETTER_AUTH_SECRET: z
      .string()
      .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    BETTER_AUTH_URL: z.url("BETTER_AUTH_URL must be a valid URL"),
    TRUSTED_IP_HEADER: z
      .string()
      .optional()
      .transform((value) => emptyToUndefined(value)?.toLowerCase())
      .refine((value) => value === undefined || /^[a-z0-9-]+$/.test(value), {
        message: "TRUSTED_IP_HEADER must be a valid HTTP header name",
      }),
    REQUIRE_SELLER_2FA: z
      .string()
      .optional()
      .transform((value) => emptyToUndefined(value)?.toLowerCase())
      .pipe(z.enum(["true", "false"]).optional()),
    STORAGE_PROVIDER: z
      .string()
      .optional()
      .transform((value) => emptyToUndefined(value)?.toLowerCase())
      .pipe(z.enum(["local", "s3"]).optional()),
    STORAGE_S3_ENDPOINT: z
      .string()
      .optional()
      .transform(emptyToUndefined),
    STORAGE_S3_REGION: z
      .string()
      .optional()
      .transform(emptyToUndefined),
    STORAGE_S3_ACCESS_KEY_ID: z
      .string()
      .optional()
      .transform(emptyToUndefined),
    STORAGE_S3_SECRET_ACCESS_KEY: z
      .string()
      .optional()
      .transform(emptyToUndefined),
    STORAGE_PUBLIC_BUCKET: z
      .string()
      .optional()
      .transform(emptyToUndefined),
    STORAGE_PRIVATE_BUCKET: z
      .string()
      .optional()
      .transform(emptyToUndefined),
    STORAGE_PUBLIC_BASE_URL: z
      .string()
      .optional()
      .transform(emptyToUndefined),
    NEXT_PUBLIC_DISCORD_CONTACT_URL: lockedOptionalUrlSchema(
      OWNER_DISCORD_CONTACT_URL,
      "NEXT_PUBLIC_DISCORD_CONTACT_URL",
    ),
    NEXT_PUBLIC_DISCORD_GALLERY_URL: lockedOptionalUrlSchema(
      OWNER_DISCORD_GALLERY_URL,
      "NEXT_PUBLIC_DISCORD_GALLERY_URL",
    ),
  })
  .superRefine((data, ctx) => {
    const isProd = (data.NODE_ENV ?? process.env["NODE_ENV"]) === "production";
    if (!isProd) {
      return;
    }

    try {
      const authUrl = new URL(data.BETTER_AUTH_URL);
      if (!isLoopbackHostname(authUrl.hostname) && authUrl.protocol !== "https:") {
        ctx.addIssue({
          code: "custom",
          path: ["BETTER_AUTH_URL"],
          message: "BETTER_AUTH_URL must use https:// in production.",
        });
      }
    } catch {
      // Already handled by z.url()
    }

    try {
      const dbUrl = new URL(data.DATABASE_URL);
      if (!isLoopbackHostname(dbUrl.hostname) && !hasDatabaseTls(data.DATABASE_URL)) {
        ctx.addIssue({
          code: "custom",
          path: ["DATABASE_URL"],
          message:
            "DATABASE_URL must enforce TLS (sslmode=require, verify-ca, or verify-full) in production.",
        });
      }
    } catch {
      // Non-URL connection strings are ignored here.
    }
  });

export type ServerEnv = z.infer<typeof serverEnvSchema>;

export function parseServerEnv(
  source: Record<string, string | undefined> = process.env,
): ServerEnv {
  return parseEnvSchema(serverEnvSchema, source, "server environment");
}

function toS3StorageConfig(
  source: Record<string, string | undefined>,
): S3StorageConfig {
  const parsed = parseEnvSchema(
    s3StorageConfigSchema,
    source,
    "S3 storage environment",
  );
  return {
    endpoint: parsed.STORAGE_S3_ENDPOINT.replace(/\/+$/, ""),
    region: parsed.STORAGE_S3_REGION,
    accessKeyId: parsed.STORAGE_S3_ACCESS_KEY_ID,
    secretAccessKey: parsed.STORAGE_S3_SECRET_ACCESS_KEY,
    publicBucket: parsed.STORAGE_PUBLIC_BUCKET,
    privateBucket: parsed.STORAGE_PRIVATE_BUCKET,
    ...(parsed.STORAGE_PUBLIC_BASE_URL
      ? { publicBaseUrl: parsed.STORAGE_PUBLIC_BASE_URL.replace(/\/+$/, "") }
      : {}),
  };
}

export function parseStorageEnv(
  source: Record<string, string | undefined> = process.env,
): StorageEnv {
  const explicitProvider = emptyToUndefined(
    source["STORAGE_PROVIDER"],
  )?.toLowerCase();

  if (explicitProvider === "local") {
    return { provider: "local" };
  }

  if (explicitProvider !== undefined && explicitProvider !== "s3") {
    throw new EnvConfigurationError(
      `Invalid STORAGE_PROVIDER "${explicitProvider}". Expected "local" or "s3".`,
    );
  }

  const hasEndpoint = Boolean(emptyToUndefined(source["STORAGE_S3_ENDPOINT"]));
  if (explicitProvider === "s3" || hasEndpoint) {
    return {
      provider: "s3",
      s3: toS3StorageConfig(source),
    };
  }

  return { provider: "local" };
}

export function parseExplicitS3StorageEnv(
  source: Record<string, string | undefined> = process.env,
): S3StorageConfig | null {
  if (!emptyToUndefined(source["STORAGE_S3_ENDPOINT"])) {
    return null;
  }
  return toS3StorageConfig(source);
}

export function isSellerTwoFactorRequired(
  source: Record<string, string | undefined> = process.env,
): boolean {
  const override = emptyToUndefined(source["REQUIRE_SELLER_2FA"])?.toLowerCase();
  if (override === "true") {
    return true;
  }
  if (override === "false") {
    return false;
  }

  if (source["NODE_ENV"] !== "production") {
    return false;
  }

  const rawAuthUrl = emptyToUndefined(source["BETTER_AUTH_URL"]);
  if (!rawAuthUrl) {
    return false;
  }

  try {
    return !isLoopbackHostname(new URL(rawAuthUrl).hostname);
  } catch {
    return false;
  }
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
  const parsed = parseEnvSchema(
    sellerBootstrapEnvSchema,
    source,
    "seller bootstrap environment",
  );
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
