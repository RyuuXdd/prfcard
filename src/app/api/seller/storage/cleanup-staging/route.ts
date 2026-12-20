import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { requireSameOrigin } from "@/infrastructure/http/csrf";
import {
  DEFAULT_STAGING_MAX_AGE_MS,
  StagingCleanupService,
} from "@/infrastructure/storage/staging-cleanup.service";
import { getObjectStorage } from "@/infrastructure/storage/storage.factory";
import { createAuditLogService } from "@/modules/audit/audit-log.factory";
import { extractRequestClientInfo } from "@/modules/audit/audit-log.service";
import { createSellerAuthService } from "@/modules/identity/auth";
import { systemClock } from "@/shared/clock/clock";
import { parseServerEnv } from "@/shared/env/env";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const verified = await createSellerAuthService().requireSeller(
      request.headers,
    );

    const cleanup = new StagingCleanupService(getObjectStorage(), systemClock);
    const result = await cleanup.cleanupExpiredStagingObjects({
      maxAgeMs: DEFAULT_STAGING_MAX_AGE_MS,
    });

    const client = extractRequestClientInfo(
      request.headers,
      parseServerEnv(process.env).TRUSTED_IP_HEADER,
    );
    await createAuditLogService().recordSafely({
      actorId: verified.seller.id,
      actorEmail: verified.seller.email,
      action: "STORAGE_CLEANUP_STAGING",
      targetType: "storage_staging",
      targetId: "staging/",
      metadata: {
        scanned: result.scanned,
        deleted: result.deleted,
      },
      ipAddress: client.ipAddress,
      userAgent: client.userAgent,
    });

    return NextResponse.json({
      scanned: result.scanned,
      deleted: result.deleted,
    });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
