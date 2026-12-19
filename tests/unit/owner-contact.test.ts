import { describe, expect, it } from "vitest";
import enMessages from "../../messages/en.json";
import viMessages from "../../messages/vi.json";
import {
  OWNER_CONTACT,
  OWNER_DISCORD_CONTACT_URL,
  OWNER_DISCORD_GALLERY_URL,
  OWNER_DISCORD_HANDLE,
  OWNER_DISCORD_USER_ID,
  OWNER_DISPLAY_NAME,
} from "@/shared/domain/owner-contact";
import {
  getPublicDiscordContactUrl,
  getPublicDiscordGalleryUrl,
  parseServerEnv,
} from "@/shared/env/env";

describe("Owner contact immutability & tamper guard", () => {
  it("locks exact canonical Owner Discord identity and URLs in a frozen object", () => {
    expect(Object.isFrozen(OWNER_CONTACT)).toBe(true);
    expect(OWNER_DISPLAY_NAME).toBe("RyuuXdd");
    expect(OWNER_DISCORD_HANDLE).toBe("@ryuuxdd");
    expect(OWNER_DISCORD_USER_ID).toBe("664009119006720020");
    expect(OWNER_DISCORD_CONTACT_URL).toBe(
      "https://discord.com/users/664009119006720020",
    );
    expect(OWNER_DISCORD_GALLERY_URL).toBe("https://discord.gg/gBqkQa8VV");

    expect(() => {
      (OWNER_CONTACT as unknown as Record<string, string>).discordHandle =
        "@impersonator";
    }).toThrow(TypeError);
  });

  it("ignores any runtime environment variable attempt to replace Discord contact or gallery URLs", () => {
    expect(
      getPublicDiscordContactUrl({
        NEXT_PUBLIC_DISCORD_CONTACT_URL: "https://discord.com/users/999999999",
      }),
    ).toBe(OWNER_DISCORD_CONTACT_URL);

    expect(
      getPublicDiscordContactUrl({
        NEXT_PUBLIC_DISCORD_CONTACT_URL: "https://phishing.example.com",
      }),
    ).toBe(OWNER_DISCORD_CONTACT_URL);

    expect(
      getPublicDiscordGalleryUrl({
        NEXT_PUBLIC_DISCORD_GALLERY_URL: "https://discord.gg/fakeinvite",
      }),
    ).toBe(OWNER_DISCORD_GALLERY_URL);
  });

  it("fails fast in parseServerEnv if env variables attempt to override official Discord URLs", () => {
    const baseEnv = {
      DATABASE_URL: "postgresql://prfcard:prfcard@localhost:5432/prfcard",
      BETTER_AUTH_SECRET: "a-very-secure-secret-at-least-32-chars",
      BETTER_AUTH_URL: "http://localhost:3000",
    };

    expect(() =>
      parseServerEnv({
        ...baseEnv,
        NEXT_PUBLIC_DISCORD_CONTACT_URL: "https://discord.com/users/111111111",
      }),
    ).toThrow(/NEXT_PUBLIC_DISCORD_CONTACT_URL/);

    expect(() =>
      parseServerEnv({
        ...baseEnv,
        NEXT_PUBLIC_DISCORD_GALLERY_URL: "https://discord.gg/hijacked",
      }),
    ).toThrow(/NEXT_PUBLIC_DISCORD_GALLERY_URL/);

    // Official exact URLs or omitted values remain valid
    expect(() =>
      parseServerEnv({
        ...baseEnv,
        NEXT_PUBLIC_DISCORD_CONTACT_URL: OWNER_DISCORD_CONTACT_URL,
        NEXT_PUBLIC_DISCORD_GALLERY_URL: OWNER_DISCORD_GALLERY_URL,
      }),
    ).not.toThrow();
  });

  it("ensures translation bundles contain no hardcoded rogue Discord links or foreign handles", () => {
    for (const bundle of [enMessages, viMessages]) {
      const serialized = JSON.stringify(bundle);
      expect(serialized).not.toMatch(/discord\.gg\//i);
      expect(serialized).not.toMatch(/discord\.com\/users\//i);
      const handles = serialized.match(/@[a-z0-9_.-]+/gi) ?? [];
      expect(handles).toEqual([]);
    }
  });
});
