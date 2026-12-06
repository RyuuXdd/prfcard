import { describe, expect, it } from "vitest";
import {
  createProfileCardSchema,
  createTagSchema,
  formatUsdCents,
  formatVnd,
  parseUsdToCents,
  slugify,
} from "@/modules/catalog/catalog.schemas";

describe("Catalog pricing, slugify, and Zod validation", () => {
  it("formats independent USD and VND prices clearly without approximate symbols", () => {
    expect(formatUsdCents(1500)).toBe("$15");
    expect(formatUsdCents(1550)).toBe("$15.50");
    expect(formatVnd(250000)).toBe("250,000 VND");

    expect(formatUsdCents(1500)).not.toContain("≈");
    expect(formatVnd(250000)).not.toContain("≈");
  });

  it("parses USD string inputs to integer cents cleanly", () => {
    expect(parseUsdToCents("15")).toBe(1500);
    expect(parseUsdToCents("15.5")).toBe(1550);
    expect(parseUsdToCents("15.99")).toBe(1599);
    expect(() => parseUsdToCents("0")).toThrow();
    expect(() => parseUsdToCents("-5")).toThrow();
    expect(() => parseUsdToCents("12.999")).toThrow();
  });

  it("normalizes Vietnamese and Latin text into clean URL slugs", () => {
    expect(slugify("Thiết Kế Đặc Biệt #1")).toBe("thiet-ke-dac-biet-1");
    expect(slugify("  Moonlight  Hero  ")).toBe("moonlight-hero");
  });

  it("validates Tag and Profile Card creation payloads strictly", () => {
    expect(createTagSchema.parse({ name: "  Waifu  " })).toEqual({
      name: "Waifu",
    });
    expect(() => createTagSchema.parse({ name: "   " })).toThrow();

    const parsed = createProfileCardSchema.parse({
      title: "Luna Starlight",
      description: "Clean layered card.",
      priceUsdCents: 1500,
      priceVnd: 250000,
      tagIds: [],
      newTagNames: ["Moonlight", "  Dragon  "],
    });
    expect(parsed.newTagNames).toEqual(["Moonlight", "Dragon"]);

    expect(() =>
      createProfileCardSchema.parse({
        title: "Bad Price",
        description: "",
        priceUsdCents: 0,
        priceVnd: -100,
      }),
    ).toThrow();
  });
});
