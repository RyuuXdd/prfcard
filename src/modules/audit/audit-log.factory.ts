import { getPrismaClient } from "@/infrastructure/db/prisma";
import { AuditLogService } from "./audit-log.service";

export function createAuditLogService(): AuditLogService {
  return new AuditLogService(getPrismaClient());
}
