import { describe, expect, it } from "vitest";
import { InMemoryStorageFake } from "@/shared/ports/storage.port";

describe("Outbound port test fakes", () => {
  it("InMemoryStorageFake enforces public/private isolation and stores binary objects", async () => {
    const storage = new InMemoryStorageFake("https://storage.prfcard.test");
    const payload = Buffer.from("watermarked-preview-bytes");

    const stored = await storage.put({
      key: "cards/preview-1.png",
      body: payload,
      contentType: "image/png",
      visibility: "public",
    });

    expect(stored.key).toBe("cards/preview-1.png");
    expect(stored.publicUrl).toBe(
      "https://storage.prfcard.test/cards/preview-1.png",
    );

    const loaded = await storage.get("cards/preview-1.png", {
      visibility: "public",
    });
    expect(loaded?.contentType).toBe("image/png");
    expect(loaded?.body.toString()).toBe("watermarked-preview-bytes");

    // Private objects return empty publicUrl and cannot be read from public visibility
    const privStored = await storage.put({
      key: "originals/secret-1.webp",
      body: Buffer.from("original-bytes"),
      contentType: "image/webp",
      visibility: "private",
    });
    expect(privStored.publicUrl).toBe("");
    expect(
      await storage.get("originals/secret-1.webp", { visibility: "public" }),
    ).toBeNull();
    expect(
      (
        await storage.get("originals/secret-1.webp", { visibility: "private" })
      )?.body.toString(),
    ).toBe("original-bytes");

    // Reject storing originals/ or staging/ inside public bucket
    await expect(
      storage.put({
        key: "originals/bad.webp",
        body: payload,
        contentType: "image/webp",
        visibility: "public",
      }),
    ).rejects.toThrow(/only allows cards\//);

    await expect(
      storage.put({
        key: "staging/seller-1/bad.png",
        body: payload,
        contentType: "image/png",
        visibility: "public",
      }),
    ).rejects.toThrow(/only allows cards\//);

    await storage.delete("cards/preview-1.png", { visibility: "public" });
    expect(
      await storage.get("cards/preview-1.png", { visibility: "public" }),
    ).toBeNull();
  });
});
