import { describe, expect, it } from "vitest";
import { InMemoryStorageFake } from "@/shared/ports/storage.port";

describe("Outbound port test fakes", () => {
  it("InMemoryStorageFake puts, retrieves, and deletes binary objects", async () => {
    const storage = new InMemoryStorageFake();
    const payload = Buffer.from("watermarked-preview-bytes");

    const stored = await storage.put({
      key: "cards/preview-1.png",
      body: payload,
      contentType: "image/png",
    });

    expect(stored.key).toBe("cards/preview-1.png");
    expect(stored.publicUrl).toContain("cards/preview-1.png");

    const loaded = await storage.get("cards/preview-1.png");
    expect(loaded?.contentType).toBe("image/png");
    expect(loaded?.body.toString()).toBe("watermarked-preview-bytes");

    await storage.delete("cards/preview-1.png");
    expect(await storage.get("cards/preview-1.png")).toBeNull();
  });
});
