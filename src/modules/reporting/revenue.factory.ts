import { getPrismaClient } from "@/infrastructure/db/prisma";
import { systemClock } from "@/shared/clock/clock";
import { RevenueReportingService } from "./revenue.service";

export function createRevenueReportingService(): RevenueReportingService {
  return new RevenueReportingService(getPrismaClient(), systemClock);
}
