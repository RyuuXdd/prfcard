import { describe, expect, it } from "vitest";
import {
  catalogQuerySchema,
  createProfileCardSchema,
  createTagSchema,
  formatProfileCardCode,
  formatProfileCardSlug,
  formatUsdCents,
  formatVnd,
  parseUsdToCents,
  slugify,
} from "@/modules/catalog/catalog.schemas";

describe("Catalog pricing, sequential codes, filters, and Zod validation", () => {
  it("formats sequential XDD card codes and slugs cleanly", () => {
    expect(formatProfileCardCode(1)).toBe("XDD-001");
    expect(formatProfileCardCode(42)).toBe("XDD-042");
    expect(formatProfileCardCode(1000)).toBe("XDD-1000");
    expect(formatProfileCardSlug(7)).toBe("xdd-007");
  });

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

  it("validates catalog query filters including stock status and sort options strictly", () => {
    expect(catalogQuerySchema.parse({})).toEqual({
      q: undefined,
      tagSlug: undefined,
      server: undefined,
      stock: "all",
      sort: "newest",
      page: 1,
      limit: 24,
    });

    expect(
      catalogQuerySchema.parse({
        q: "  XDD-001  ",
        tagSlug: "  Moonlight ",
        server: "asia",
        stock: "OUT_OF_STOCK",
        sort: "PRICE_ASC",
      }),
    ).toEqual({
      q: "XDD-001",
      tagSlug: "moonlight",
      server: "Asia",
      stock: "out_of_stock",
      sort: "price_asc",
      page: 1,
      limit: 24,
    });

    expect(catalogQuerySchema.parse({ stock: "in_stock" }).stock).toBe(
      "in_stock",
    );
    expect(catalogQuerySchema.parse({ sort: "oldest" }).sort).toBe("oldest");
    expect(catalogQuerySchema.parse({ sort: "price_desc" }).sort).toBe(
      "price_desc",
    );
    expect(() => catalogQuerySchema.parse({ sort: "random" })).toThrow();
    expect(() => catalogQuerySchema.parse({ stock: "unknown" })).toThrow();
    expect(() => catalogQuerySchema.parse({ limit: "49" })).toThrow();
    expect(() => catalogQuerySchema.parse({ page: "0" })).toThrow();
  });

  it("validates Tag and Profile Card creation payloads with optional server/holder allocations", () => {
    expect(createTagSchema.parse({ name: "  Waifu  " })).toEqual({
      name: "Waifu",
    });
    expect(() => createTagSchema.parse({ name: "   " })).toThrow();

    const parsed = createProfileCardSchema.parse({
      description: "Clean layered card.",
      priceUsdCents: 1500,
      priceVnd: 250000,
      tagIds: [],
      newTagNames: ["Moonlight", "  Dragon  "],
      allocations: [
        {
          gameServer: "Asia",
          holderInGameName: "RyuuAsia01",
          remainingGifts: 3,
        },
      ],
    });
    expect(parsed.newTagNames).toEqual(["Moonlight", "Dragon"]);
    expect(parsed.allocations).toHaveLength(1);

    expect(() =>
      createProfileCardSchema.parse({
        description: "",
        priceUsdCents: 1500,
        priceVnd: 250000,
        allocations: [
          {
            gameServer: "Asia",
            remainingGifts: 3,
          },
        ],
      }),
    ).toThrow();

    expect(() =>
      createProfileCardSchema.parse({
        description: "",
        priceUsdCents: 0,
        priceVnd: -100,
      }),
    ).toThrow();
  });
});
