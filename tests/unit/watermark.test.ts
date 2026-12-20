import sharp from "sharp";
import { describe, expect, it } from "vitest";
import {
  WatermarkError,
  WatermarkService,
} from "@/modules/catalog/watermark.service";
import { assertRequestBodySize } from "@/infrastructure/http/catalog-http";

async function createSolidTestImage(width: number, height: number): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 4,
      background: { r: 20, g: 24, b: 48, alpha: 1 },
    },
  })
    .png()
    .toBuffer();
}

describe("WatermarkService", () => {
  const service = new WatermarkService();

  it("applies a uniform-angle diagonal tiled prfcard watermark across the full image", async () => {
    const original = await createSolidTestImage(640, 360);
    const result = await service.applyDiagonalWatermark(original);

    expect(result.contentType).toBe("image/webp");
    expect(result.buffer.equals(original)).toBe(false);

    const meta = await sharp(result.buffer).metadata();
    expect(meta.width).toBe(640);
    expect(meta.height).toBe(360);

    // Verify watermark visibly alters pixels in all four quadrants (tiled full coverage)
    const quadrants = [
      { left: 0, top: 0, width: 320, height: 180 },
      { left: 320, top: 0, width: 320, height: 180 },
      { left: 0, top: 180, width: 320, height: 180 },
      { left: 320, top: 180, width: 320, height: 180 },
    ];

    for (const region of quadrants) {
      const stats = await sharp(result.buffer).extract(region).stats();
      const maxChannelSpread = Math.max(
        ...stats.channels.slice(0, 3).map((ch) => ch.max - ch.min),
      );
      expect(maxChannelSpread).toBeGreaterThan(5);
    }
  });

  it("watermarks small images (<220x140) cleanly without composite errors", async () => {
    const smallImage = await createSolidTestImage(120, 80);
    const result = await service.applyDiagonalWatermark(smallImage);

    expect(result.width).toBe(120);
    expect(result.height).toBe(80);
    expect(result.buffer.equals(smallImage)).toBe(false);
  });

  it("rejects non-image payloads", async () => {
    const invalid = Buffer.from("<script>alert(1)</script>", "utf8");
    await expect(service.applyDiagonalWatermark(invalid)).rejects.toBeInstanceOf(
      WatermarkError,
    );
  });

  it("rejects images exceeding the configured size limit", async () => {
    const strictService = new WatermarkService({ maxBytes: 128 });
    const image = await createSolidTestImage(100, 100);

    await expect(
      strictService.applyDiagonalWatermark(image),
    ).rejects.toMatchObject({
      name: "WatermarkError",
      code: "IMAGE_TOO_LARGE",
    });
  });

  it("prepares private originals without watermarking while preserving exact source dimensions", async () => {
    const landscape = await createSolidTestImage(900, 500);
    const prepared = await service.preparePrivateOriginal(landscape);

    expect(prepared.contentType).toBe("image/webp");
    expect(prepared.width).toBe(900);
    expect(prepared.height).toBe(500);

    const meta = await sharp(prepared.buffer).metadata();
    expect(meta.width).toBe(900);
    expect(meta.height).toBe(500);

    // Solid color remains uniform (no watermark stamped onto the private original)
    const stats = await sharp(prepared.buffer).stats();
    const maxSpread = Math.max(
      ...stats.channels.slice(0, 3).map((ch) => ch.max - ch.min),
    );
    expect(maxSpread).toBeLessThanOrEqual(2);
  });

  it("rejects images exceeding maxInputPixels before full decoding", async () => {
    const pixelStrictService = new WatermarkService({ maxInputPixels: 100 });
    const image = await createSolidTestImage(20, 20); // 400 pixels > 100

    await expect(
      pixelStrictService.applyDiagonalWatermark(image),
    ).rejects.toMatchObject({
      name: "WatermarkError",
      code: "INVALID_IMAGE",
    });
  });

  it("rejects oversized Content-Length before buffering multipart form data", () => {
    const req = new Request("http://localhost:3000/api/seller/cards", {
      method: "POST",
      headers: {
        "content-length": String(50 * 1024 * 1024),
      },
    });

    expect(() => assertRequestBodySize(req, 30 * 1024 * 1024)).toThrow(
      WatermarkError,
    );
  });
});
