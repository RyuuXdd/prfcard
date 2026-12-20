import { NextResponse } from "next/server";
import {
  buildSellerStagingKey,
  presignUploadRequestSchema,
  toHttpErrorResponse,
} from "@/infrastructure/http/catalog-http";
import { requireSameOrigin } from "@/infrastructure/http/csrf";
import { getObjectStorage } from "@/infrastructure/storage/storage.factory";
import { createAuditLogService } from "@/modules/audit/audit-log.factory";
import { extractRequestClientInfo } from "@/modules/audit/audit-log.service";
import { createSellerAuthService } from "@/modules/identity/auth";
import { parseServerEnv } from "@/shared/env/env";

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const verified = await createSellerAuthService().requireSeller(
      request.headers,
    );

    const rawBody = await request.json();
    const body = presignUploadRequestSchema.parse(rawBody);

    const stagedKey = buildSellerStagingKey(
      verified.seller.id,
      body.contentType,
    );
    const presigned = await getObjectStorage().createPresignedUploadUrl({
      key: stagedKey,
      contentType: body.contentType,
      expiresInSeconds: 300,
    });

    if (!presigned) {
      return NextResponse.json({ mode: "direct" });
    }

    const client = extractRequestClientInfo(
      request.headers,
      parseServerEnv(process.env).TRUSTED_IP_HEADER,
    );
    await createAuditLogService().recordSafely({
      actorId: verified.seller.id,
      actorEmail: verified.seller.email,
      action: "UPLOAD_PRESIGN",
      targetType: "storage_staging",
      targetId: stagedKey,
      metadata: {
        purpose: body.purpose,
        contentType: body.contentType,
        sizeBytes: body.sizeBytes,
      },
      ipAddress: client.ipAddress,
      userAgent: client.userAgent,
    });

    return NextResponse.json({
      mode: "presigned",
      uploadUrl: presigned.url,
      stagedKey: presigned.key,
      method: presigned.method,
      headers: presigned.headers,
      expiresAt: presigned.expiresAt.toISOString(),
    });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
