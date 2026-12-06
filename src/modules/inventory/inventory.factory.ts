import { getPrismaClient } from "@/infrastructure/db/prisma";
import { systemClock } from "@/shared/clock/clock";
import { InventoryService } from "./inventory.service";

export function createInventoryService(): InventoryService {
  return new InventoryService(getPrismaClient(), systemClock);
}
