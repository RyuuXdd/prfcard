import "dotenv/config";
import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { NeonS3StorageAdapter } from "@/infrastructure/storage/neon-s3-storage";
import { StagingCleanupService } from "@/infrastructure/storage/staging-cleanup.service";
import { FakeClock } from "@/shared/clock/fake-clock";
import { parseExplicitS3StorageEnv } from "@/shared/env/env";

const s3Config = parseExplicitS3StorageEnv(process.env);

describe.skipIf(!s3Config)(
  "Neon Object Storage Staging integration (real S3-compatible buckets)",
  () => {
    it("separates public_read and private buckets, supports presigned PUT/GET, and cleans up expired staging objects", async () => {
      const config = s3Config!;
      const adapter = new NeonS3StorageAdapter(config);
      const runId = randomUUID();

      const publicKey = `cards/int-test-${runId}.webp`;
      const privateKey = `originals/int-test-${runId}.webp`;
      const stagingKey = `staging/int-test-${runId}/upload.png`;

      const publicPayload = Buffer.from(`public-preview-${runId}`);
      const privatePayload = Buffer.from(`private-original-${runId}`);
      const stagingPayload = Buffer.from(`presigned-upload-${runId}`);

      try {
        // 1. Public bucket write & unauthenticated GET -> 200
        const pubMeta = await adapter.put({
          key: publicKey,
          body: publicPayload,
          contentType: "image/webp",
          visibility: "public",
        });
        expect(pubMeta.publicUrl).toContain(`/${config.publicBucket}/${publicKey}`);
        expect(pubMeta.publicUrl).toContain(config.endpoint);

        const pubRes = await fetch(pubMeta.publicUrl);
        expect(pubRes.status).toBe(200);
        const pubBody = Buffer.from(await pubRes.arrayBuffer());
        expect(pubBody.equals(publicPayload)).toBe(true);

        // 2. Private bucket write -> raw unauthenticated GET denied; presigned GET -> 200
        const privMeta = await adapter.put({
          key: privateKey,
          body: privatePayload,
          contentType: "image/webp",
          visibility: "private",
        });
        expect(privMeta.publicUrl).toBe("");

        const rawPrivUrl = `${config.endpoint}/${config.privateBucket}/${privateKey}`;
        const rawPrivRes = await fetch(rawPrivUrl);
        expect(rawPrivRes.status).toBeGreaterThanOrEqual(400);

        const signedGet = await adapter.createPresignedDownloadUrl({
          key: privateKey,
          visibility: "private",
          expiresInSeconds: 60,
        });
        const signedGetRes = await fetch(signedGet.url);
        expect(signedGetRes.status).toBe(200);
        expect(
          Buffer.from(await signedGetRes.arrayBuffer()).equals(privatePayload),
        ).toBe(true);

        // 3. Presigned PUT upload into private staging/ without browser credentials
        const signedPut = await adapter.createPresignedUploadUrl({
          key: stagingKey,
          contentType: "image/png",
          expiresInSeconds: 120,
        });
        const putRes = await fetch(signedPut.url, {
          method: "PUT",
          headers: signedPut.headers,
          body: stagingPayload,
        });
        expect(putRes.ok).toBe(true);

        const readBack = await adapter.get(stagingKey, {
          visibility: "private",
        });
        expect(readBack).not.toBeNull();
        expect(readBack!.body.equals(stagingPayload)).toBe(true);

        // 4. Staging cleanup (simulate 25h later) deletes staging/ object but keeps originals/
        const futureClock = new FakeClock(
          new Date(Date.now() + 25 * 60 * 60 * 1000),
        );
        const cleanup = new StagingCleanupService(adapter, futureClock);
        const cleanupResult = await cleanup.cleanupExpiredStagingObjects({
          prefix: `staging/int-test-${runId}/`,
        });
        expect(cleanupResult.deleted).toBe(1);
        expect(cleanupResult.deletedKeys).toEqual([stagingKey]);

        expect(
          await adapter.get(stagingKey, { visibility: "private" }),
        ).toBeNull();
        expect(
          await adapter.get(privateKey, { visibility: "private" }),
        ).not.toBeNull();
      } finally {
        await Promise.allSettled([
          adapter.delete(publicKey, { visibility: "public" }),
          adapter.delete(privateKey, { visibility: "private" }),
          adapter.delete(stagingKey, { visibility: "private" }),
        ]);
      }

      expect(await adapter.get(publicKey, { visibility: "public" })).toBeNull();
      expect(
        await adapter.get(privateKey, { visibility: "private" }),
      ).toBeNull();
    });
  },
);
