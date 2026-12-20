import { describe, expect, it } from "vitest";
import {
  assertOwnedStagingKey,
  buildSellerStagingKey,
  presignUploadRequestSchema,
} from "@/infrastructure/http/catalog-http";
import { NeonS3StorageAdapter } from "@/infrastructure/storage/neon-s3-storage";
import {
  DEFAULT_STAGING_MAX_AGE_MS,
  StagingCleanupService,
} from "@/infrastructure/storage/staging-cleanup.service";
import { WatermarkError } from "@/modules/catalog/watermark.service";
import { FakeClock } from "@/shared/clock/fake-clock";
import { InMemoryStorageFake } from "@/shared/ports/storage.port";

describe("Staging uploads, ownership checks, Neon URL formatting & 24h cleanup", () => {
  it("validates presign request sizes per purpose and MIME type", () => {
    expect(
      presignUploadRequestSchema.parse({
        purpose: "preview",
        contentType: "image/webp",
        sizeBytes: 1024,
      }),
    ).toEqual({
      purpose: "preview",
      contentType: "image/webp",
      sizeBytes: 1024,
    });

    // Reject oversized preview (> 8 MB)
    expect(() =>
      presignUploadRequestSchema.parse({
        purpose: "preview",
        contentType: "image/png",
        sizeBytes: 9 * 1024 * 1024,
      }),
    ).toThrow();

    // Allow original up to 20 MB, reject above
    expect(
      presignUploadRequestSchema.parse({
        purpose: "original",
        contentType: "image/png",
        sizeBytes: 15 * 1024 * 1024,
      }).sizeBytes,
    ).toBe(15 * 1024 * 1024);

    expect(() =>
      presignUploadRequestSchema.parse({
        purpose: "original",
        contentType: "image/png",
        sizeBytes: 21 * 1024 * 1024,
      }),
    ).toThrow();

    // Reject SVG/HTML
    expect(() =>
      presignUploadRequestSchema.parse({
        purpose: "preview",
        contentType: "image/svg+xml",
        sizeBytes: 512,
      }),
    ).toThrow();
  });

  it("enforces strict Seller ownership on staged keys", () => {
    const key = buildSellerStagingKey("seller_1", "image/webp");
    expect(assertOwnedStagingKey(key, "seller_1")).toBe(key);

    expect(() => assertOwnedStagingKey(key, "seller_2")).toThrow(
      WatermarkError,
    );
    expect(() =>
      assertOwnedStagingKey("originals/11111111-1111-1111-1111-111111111111.webp", "seller_1"),
    ).toThrow(WatermarkError);
    expect(() =>
      assertOwnedStagingKey("staging/seller_1/../other.webp", "seller_1"),
    ).toThrow(WatermarkError);
  });

  it("deletes only staging/ objects older than 24h while preserving recent staging and originals/", async () => {
    const clock = new FakeClock(new Date("2026-12-20T00:00:00.000Z"));
    const storage = new InMemoryStorageFake({ clock });

    await storage.put({
      key: "staging/seller-1/expired.webp",
      body: Buffer.from("old"),
      contentType: "image/webp",
      visibility: "private",
    });
    await storage.put({
      key: "originals/keep-me.webp",
      body: Buffer.from("orig"),
      contentType: "image/webp",
      visibility: "private",
    });

    clock.advanceByMs(DEFAULT_STAGING_MAX_AGE_MS - 60_000);
    await storage.put({
      key: "staging/seller-1/fresh.webp",
      body: Buffer.from("fresh"),
      contentType: "image/webp",
      visibility: "private",
    });

    clock.advanceByMs(60_000); // expired is now exactly 24h old; fresh is 1m old

    const cleanup = new StagingCleanupService(storage, clock);
    const result = await cleanup.cleanupExpiredStagingObjects();

    expect(result).toEqual({
      scanned: 2,
      deleted: 1,
      deletedKeys: ["staging/seller-1/expired.webp"],
    });

    expect(
      await storage.get("staging/seller-1/expired.webp", {
        visibility: "private",
      }),
    ).toBeNull();
    expect(
      await storage.get("staging/seller-1/fresh.webp", {
        visibility: "private",
      }),
    ).not.toBeNull();
    expect(
      await storage.get("originals/keep-me.webp", { visibility: "private" }),
    ).not.toBeNull();

    // Refuse cleanup outside staging/ prefix
    await expect(
      cleanup.cleanupExpiredStagingObjects({ prefix: "originals/" }),
    ).rejects.toThrow(/staging\//);
  });

  it("builds Neon path-style public URLs and refuses distinct-bucket violations", () => {
    const adapter = new NeonS3StorageAdapter({
      endpoint: "https://br-demo.storage.c-5.ap-southeast-1.aws.neon.tech/",
      region: "ap-southeast-1",
      accessKeyId: "test-key",
      secretAccessKey: "test-secret",
      publicBucket: "prfcard-public-staging",
      privateBucket: "prfcard-private-staging",
    });

    expect(adapter.buildPublicUrl("cards/test-card.webp")).toBe(
      "https://br-demo.storage.c-5.ap-southeast-1.aws.neon.tech/prfcard-public-staging/cards/test-card.webp",
    );
    expect(() => adapter.buildPublicUrl("originals/secret.webp")).toThrow(
      /only allows cards\//,
    );

    expect(
      () =>
        new NeonS3StorageAdapter({
          endpoint: "https://br-demo.storage.c-5.ap-southeast-1.aws.neon.tech",
          region: "ap-southeast-1",
          accessKeyId: "test-key",
          secretAccessKey: "test-secret",
          publicBucket: "same-bucket",
          privateBucket: "same-bucket",
        }),
    ).toThrow(/distinct public and private buckets/i);
  });
});
