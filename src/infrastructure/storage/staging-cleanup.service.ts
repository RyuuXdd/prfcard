import type { Clock } from "@/shared/clock/clock";
import type { ObjectStoragePort } from "@/shared/ports/storage.port";

export const DEFAULT_STAGING_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

export interface StagingCleanupOptions {
  maxAgeMs?: number;
  prefix?: string;
}

export interface StagingCleanupResult {
  scanned: number;
  deleted: number;
  deletedKeys: string[];
}

export class StagingCleanupService {
  constructor(
    private readonly storage: ObjectStoragePort,
    private readonly clock: Clock,
  ) {}

  async cleanupExpiredStagingObjects(
    options: StagingCleanupOptions = {},
  ): Promise<StagingCleanupResult> {
    const maxAgeMs = options.maxAgeMs ?? DEFAULT_STAGING_MAX_AGE_MS;
    const prefix = options.prefix ?? "staging/";

    if (!prefix.startsWith("staging/")) {
      throw new Error(
        `Staging cleanup prefix must start with "staging/"; received: ${prefix}`,
      );
    }

    const objects = await this.storage.listObjects({
      prefix,
      visibility: "private",
    });

    const cutoffMs = this.clock.now().getTime() - maxAgeMs;
    const deletedKeys: string[] = [];

    for (const item of objects) {
      if (!item.key.startsWith("staging/")) {
        continue;
      }
      if (item.lastModified.getTime() <= cutoffMs) {
        await this.storage.delete(item.key, { visibility: "private" });
        deletedKeys.push(item.key);
      }
    }

    return {
      scanned: objects.length,
      deleted: deletedKeys.length,
      deletedKeys,
    };
  }
}
