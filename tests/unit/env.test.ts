import { describe, expect, it } from "vitest";
import {
  DEFAULT_DISCORD_CONTACT_URL,
  DEFAULT_DISCORD_GALLERY_URL,
  getPublicDiscordContactUrl,
  getPublicDiscordGalleryUrl,
  parseSellerBootstrapEnv,
  parseServerEnv,
} from "@/shared/env/env";

describe("Environment validation", () => {
  it("accepts a complete valid server environment and exposes public Discord defaults safely", () => {
    const env = parseServerEnv({
      DATABASE_URL: "postgresql://prfcard:prfcard@localhost:5432/prfcard",
      BETTER_AUTH_SECRET: "a-very-secure-secret-at-least-32-chars",
      BETTER_AUTH_URL: "http://localhost:3000",
      NEXT_PUBLIC_DISCORD_CONTACT_URL: "https://discord.com/users/123456",
      NEXT_PUBLIC_DISCORD_GALLERY_URL: "https://discord.gg/customgallery",
    });

    expect(env.DATABASE_URL).toContain("postgresql://");
    expect(env.BETTER_AUTH_URL).toBe("http://localhost:3000");

    expect(getPublicDiscordContactUrl({})).toBe(DEFAULT_DISCORD_CONTACT_URL);
    expect(getPublicDiscordGalleryUrl({})).toBe(DEFAULT_DISCORD_GALLERY_URL);
    expect(
      getPublicDiscordGalleryUrl({
        NEXT_PUBLIC_DISCORD_GALLERY_URL: "https://discord.gg/customgallery",
      }),
    ).toBe("https://discord.gg/customgallery");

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
});
