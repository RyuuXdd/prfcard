import { NextResponse } from "next/server";
import { createAuditLogService } from "@/modules/audit/audit-log.factory";
import { extractRequestClientInfo } from "@/modules/audit/audit-log.service";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { requireSameOrigin } from "@/infrastructure/http/csrf";
import { createSellerAuthService } from "@/modules/identity/auth";
import { parseServerEnv } from "@/shared/env/env";

export async function GET(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const tags = await createCatalogService().listTags();
    return NextResponse.json({ tags });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    requireSameOrigin(request);
    const verified = await createSellerAuthService().requireSeller(
      request.headers,
    );
    const body = (await request.json()) as { name?: string };
    const tag = await createCatalogService().createTag({
      name: body.name ?? "",
    });

    const client = extractRequestClientInfo(
      request.headers,
      parseServerEnv(process.env).TRUSTED_IP_HEADER,
    );
    await createAuditLogService().recordSafely({
      actorId: verified.seller.id,
      actorEmail: verified.seller.email,
      action: "TAG_CREATE",
      targetType: "tag",
      targetId: tag.id,
      metadata: { slug: tag.slug },
      ipAddress: client.ipAddress,
      userAgent: client.userAgent,
    });

    return NextResponse.json({ tag }, { status: 201 });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
