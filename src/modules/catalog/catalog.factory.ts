import { getPrismaClient } from "@/infrastructure/db/prisma";
import { getObjectStorage } from "@/infrastructure/storage/local-storage";
import { systemClock } from "@/shared/clock/clock";
import { CatalogService } from "./catalog.service";
import { WatermarkService } from "./watermark.service";

const defaultWatermarkService = new WatermarkService({
  watermarkText: "prfcard",
});

export function createCatalogService(): CatalogService {
  return new CatalogService(
    getPrismaClient(),
    getObjectStorage(),
    defaultWatermarkService,
    systemClock,
  );
}
