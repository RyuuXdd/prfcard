import { NextResponse } from "next/server";
import { createAuditLogService } from "@/modules/audit/audit-log.factory";
import { extractRequestClientInfo } from "@/modules/audit/audit-log.service";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { requireSameOrigin } from "@/infrastructure/http/csrf";
import { createSellerAuthService } from "@/modules/identity/auth";
import { parseServerEnv } from "@/shared/env/env";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    const verified = await createSellerAuthService().requireSeller(
      request.headers,
    );
    const { id } = await context.params;
    const body = (await request.json()) as { name?: string };
    const tag = await createCatalogService().updateTag(id, {
      name: body.name ?? "",
    });

    const client = extractRequestClientInfo(
      request.headers,
      parseServerEnv(process.env).TRUSTED_IP_HEADER,
    );
    await createAuditLogService().recordSafely({
      actorId: verified.seller.id,
      actorEmail: verified.seller.email,
      action: "TAG_UPDATE",
      targetType: "tag",
      targetId: tag.id,
      metadata: { slug: tag.slug },
      ipAddress: client.ipAddress,
      userAgent: client.userAgent,
    });

    return NextResponse.json({ tag });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}

export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    requireSameOrigin(request);
    const verified = await createSellerAuthService().requireSeller(
      request.headers,
    );
    const { id } = await context.params;
    await createCatalogService().deleteTag(id);

    const client = extractRequestClientInfo(
      request.headers,
      parseServerEnv(process.env).TRUSTED_IP_HEADER,
    );
    await createAuditLogService().recordSafely({
      actorId: verified.seller.id,
      actorEmail: verified.seller.email,
      action: "TAG_DELETE",
      targetType: "tag",
      targetId: id,
      ipAddress: client.ipAddress,
      userAgent: client.userAgent,
    });

    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
