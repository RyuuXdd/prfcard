import { describe, expect, it } from "vitest";
import { ZodError } from "zod";
import {
  DEFAULT_DISCORD_CONTACT_URL,
  DEFAULT_DISCORD_GALLERY_URL,
  EnvConfigurationError,
  getPublicDiscordContactUrl,
  getPublicDiscordGalleryUrl,
  isSellerTwoFactorRequired,
  parseExplicitS3StorageEnv,
  parseSellerBootstrapEnv,
  parseServerEnv,
  parseStorageEnv,
} from "@/shared/env/env";

describe("Environment validation", () => {
  it("accepts a complete valid server environment and locks public Discord URLs against env overrides", () => {
    const env = parseServerEnv({
      DATABASE_URL: "postgresql://prfcard:prfcard@localhost:5432/prfcard",
      BETTER_AUTH_SECRET: "a-very-secure-secret-at-least-32-chars",
      BETTER_AUTH_URL: "http://localhost:3000",
      NEXT_PUBLIC_DISCORD_CONTACT_URL: DEFAULT_DISCORD_CONTACT_URL,
      NEXT_PUBLIC_DISCORD_GALLERY_URL: DEFAULT_DISCORD_GALLERY_URL,
    });

    expect(env.DATABASE_URL).toContain("postgresql://");
    expect(env.BETTER_AUTH_URL).toBe("http://localhost:3000");

    expect(getPublicDiscordContactUrl({})).toBe(DEFAULT_DISCORD_CONTACT_URL);
    expect(getPublicDiscordGalleryUrl({})).toBe(DEFAULT_DISCORD_GALLERY_URL);
    expect(
      getPublicDiscordGalleryUrl({
        NEXT_PUBLIC_DISCORD_GALLERY_URL: "https://discord.gg/customgallery",
      }),
    ).toBe(DEFAULT_DISCORD_GALLERY_URL);

    // Reject non-HTTP(S) schemes such as javascript: URLs
    expect(
      getPublicDiscordContactUrl({
        NEXT_PUBLIC_DISCORD_CONTACT_URL: "javascript:alert(1)",
      }),
    ).toBe(DEFAULT_DISCORD_CONTACT_URL);
    expect(
      getPublicDiscordGalleryUrl({
        NEXT_PUBLIC_DISCORD_GALLERY_URL: "javascript:alert(1)",
      }),
    ).toBe(DEFAULT_DISCORD_GALLERY_URL);
  });

  it("rejects short BETTER_AUTH_SECRET", () => {
    expect(() =>
      parseServerEnv({
        DATABASE_URL: "postgresql://prfcard:prfcard@localhost:5432/prfcard",
        BETTER_AUTH_SECRET: "too-short",
        BETTER_AUTH_URL: "http://localhost:3000",
      }),
    ).toThrow(/BETTER_AUTH_SECRET/);
  });

  it("enforces HTTPS BETTER_AUTH_URL and TLS DATABASE_URL for non-loopback production", () => {
    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
        DATABASE_URL:
          "postgresql://user:pass@ep-example.neon.tech/prfcard?sslmode=require",
        BETTER_AUTH_SECRET: "a-very-secure-secret-at-least-32-chars",
        BETTER_AUTH_URL: "http://prfcard.example.com",
      }),
    ).toThrow(/https:\/\//i);

    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://user:pass@ep-example.neon.tech/prfcard",
        BETTER_AUTH_SECRET: "a-very-secure-secret-at-least-32-chars",
        BETTER_AUTH_URL: "https://prfcard.example.com",
      }),
    ).toThrow(/TLS|sslmode/i);

    const validProd = parseServerEnv({
      NODE_ENV: "production",
      DATABASE_URL:
        "postgresql://user:pass@ep-example.neon.tech/prfcard?sslmode=require",
      BETTER_AUTH_SECRET: "a-very-secure-secret-at-least-32-chars",
      BETTER_AUTH_URL: "https://prfcard.example.com",
      TRUSTED_IP_HEADER: "CF-Connecting-IP",
      REQUIRE_SELLER_2FA: "true",
    });
    expect(validProd.TRUSTED_IP_HEADER).toBe("cf-connecting-ip");
    expect(validProd.REQUIRE_SELLER_2FA).toBe("true");

    // Loopback remains allowed in production mode (e.g. CI build/E2E)
    expect(() =>
      parseServerEnv({
        NODE_ENV: "production",
        DATABASE_URL: "postgresql://prfcard:prfcard@localhost:5432/prfcard",
        BETTER_AUTH_SECRET: "a-very-secure-secret-at-least-32-chars",
        BETTER_AUTH_URL: "http://localhost:3000",
      }),
    ).not.toThrow();
  });

  it("validates TRUSTED_IP_HEADER format", () => {
    expect(() =>
      parseServerEnv({
        DATABASE_URL: "postgresql://prfcard:prfcard@localhost:5432/prfcard",
        BETTER_AUTH_SECRET: "a-very-secure-secret-at-least-32-chars",
        BETTER_AUTH_URL: "http://localhost:3000",
        TRUSTED_IP_HEADER: "bad header: value",
      }),
    ).toThrow(/TRUSTED_IP_HEADER/);
  });

  it("computes mandatory Seller 2FA policy accurately", () => {
    expect(
      isSellerTwoFactorRequired({
        NODE_ENV: "production",
        BETTER_AUTH_URL: "https://prfcard.example.com",
      }),
    ).toBe(true);
    expect(
      isSellerTwoFactorRequired({
        NODE_ENV: "production",
        BETTER_AUTH_URL: "http://localhost:3000",
      }),
    ).toBe(false);
    expect(
      isSellerTwoFactorRequired({
        NODE_ENV: "development",
        BETTER_AUTH_URL: "http://localhost:3000",
        REQUIRE_SELLER_2FA: "true",
      }),
    ).toBe(true);
    expect(
      isSellerTwoFactorRequired({
        NODE_ENV: "production",
        BETTER_AUTH_URL: "https://prfcard.example.com",
        REQUIRE_SELLER_2FA: "false",
      }),
    ).toBe(false);
  });

  it("validates Seller bootstrap credentials strictly", () => {
    const bootstrap = parseSellerBootstrapEnv({
      SELLER_BOOTSTRAP_EMAIL: "seller@prfcard.local",
      SELLER_BOOTSTRAP_PASSWORD: "StrongPassword123!",
      SELLER_BOOTSTRAP_NAME: "prfcard Seller",
    });

    expect(bootstrap.email).toBe("seller@prfcard.local");
    expect(bootstrap.name).toBe("prfcard Seller");

    expect(() =>
      parseSellerBootstrapEnv({
        SELLER_BOOTSTRAP_EMAIL: "not-an-email",
        SELLER_BOOTSTRAP_PASSWORD: "short",
      }),
    ).toThrow();
  });

  it("validates Neon Object Storage env strictly and isolates local dev override", () => {
    expect(parseStorageEnv({})).toEqual({ provider: "local" });

    // Explicit local overrides even if S3 endpoint is present (keeps dev/E2E on disk)
    expect(
      parseStorageEnv({
        STORAGE_PROVIDER: "local",
        STORAGE_S3_ENDPOINT: "https://example.storage.aws.neon.tech",
      }),
    ).toEqual({ provider: "local" });

    // Reserved AWS_* variables injected by Netlify/Lambda are ignored (no implicit fallback)
    expect(
      parseStorageEnv({
        AWS_ENDPOINT_URL_S3: "https://example.storage.aws.neon.tech",
        AWS_REGION: "us-east-1",
        AWS_ACCESS_KEY_ID: "lambda-iam-key",
        AWS_SECRET_ACCESS_KEY: "lambda-iam-secret",
      }),
    ).toEqual({ provider: "local" });

    const validS3Env = {
      STORAGE_PROVIDER: "s3",
      STORAGE_S3_ENDPOINT: "https://example.storage.aws.neon.tech/",
      STORAGE_S3_REGION: "us-east-1",
      STORAGE_S3_ACCESS_KEY_ID: "test-access-key",
      STORAGE_S3_SECRET_ACCESS_KEY: "test-secret-key",
      STORAGE_PUBLIC_BUCKET: "example-public-bucket",
      STORAGE_PRIVATE_BUCKET: "example-private-bucket",
    };

    const parsed = parseStorageEnv(validS3Env);
    expect(parsed).toEqual({
      provider: "s3",
      s3: {
        endpoint: "https://example.storage.aws.neon.tech",
        region: "us-east-1",
        accessKeyId: "test-access-key",
        secretAccessKey: "test-secret-key",
        publicBucket: "example-public-bucket",
        privateBucket: "example-private-bucket",
      },
    });

    expect(parseExplicitS3StorageEnv({})).toBeNull();
    expect(
      parseExplicitS3StorageEnv({
        AWS_ENDPOINT_URL_S3: "https://example.storage.aws.neon.tech",
      }),
    ).toBeNull();
    expect(
      parseExplicitS3StorageEnv({
        ...validS3Env,
        STORAGE_PROVIDER: "local",
      }),
    ).toMatchObject({
      publicBucket: "example-public-bucket",
      privateBucket: "example-private-bucket",
    });

    // Reject HTTP endpoint
    expect(() =>
      parseStorageEnv({
        ...validS3Env,
        STORAGE_S3_ENDPOINT: "http://example.storage.aws.neon.tech",
      }),
    ).toThrow(/https:\/\//i);

    // Reject missing credentials (even if AWS_* exists)
    expect(() =>
      parseStorageEnv({
        ...validS3Env,
        STORAGE_S3_SECRET_ACCESS_KEY: "",
        AWS_SECRET_ACCESS_KEY: "should-not-fallback",
      }),
    ).toThrow();

    // Reject identical public and private buckets
    expect(() =>
      parseStorageEnv({
        ...validS3Env,
        STORAGE_PRIVATE_BUCKET: "example-public-bucket",
      }),
    ).toThrow(/different from STORAGE_PUBLIC_BUCKET/i);
  });

  it("throws EnvConfigurationError (not ZodError) for all invalid env parsers", () => {
    const cases: Array<() => unknown> = [
      () => parseServerEnv({ BETTER_AUTH_SECRET: "short" }),
      () => parseStorageEnv({ STORAGE_PROVIDER: "invalid-provider" }),
      () =>
        parseStorageEnv({
          STORAGE_PROVIDER: "s3",
          STORAGE_S3_ENDPOINT: "http://example.storage.aws.neon.tech",
        }),
      () =>
        parseExplicitS3StorageEnv({
          STORAGE_S3_ENDPOINT: "https://example.storage.aws.neon.tech",
        }),
      () =>
        parseSellerBootstrapEnv({
          SELLER_BOOTSTRAP_EMAIL: "not-an-email",
          SELLER_BOOTSTRAP_PASSWORD: "short",
        }),
    ];

    for (const run of cases) {
      let caught: unknown;
      try {
        run();
      } catch (error) {
        caught = error;
      }
      expect(caught).toBeInstanceOf(EnvConfigurationError);
      expect(caught).not.toBeInstanceOf(ZodError);
    }
  });
});
