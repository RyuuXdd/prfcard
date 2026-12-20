import "dotenv/config";
import { systemClock } from "@/shared/clock/clock";
import {
  DEFAULT_STAGING_MAX_AGE_MS,
  StagingCleanupService,
} from "./staging-cleanup.service";
import {
  createNeonS3StorageFromEnv,
  getObjectStorage,
} from "./storage.factory";

async function main() {
  const storage = createNeonS3StorageFromEnv(process.env) ?? getObjectStorage();
  const service = new StagingCleanupService(storage, systemClock);
  const result = await service.cleanupExpiredStagingObjects({
    maxAgeMs: DEFAULT_STAGING_MAX_AGE_MS,
  });

  console.log(
    `[prfcard] Staging cleanup finished: scanned=${result.scanned}, deleted=${result.deleted}`,
  );
}

main().catch((error) => {
  console.error("[prfcard] Staging cleanup failed:", error);
  process.exit(1);
});
