import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { requireSameOrigin } from "@/infrastructure/http/csrf";
import { createAuditLogService } from "@/modules/audit/audit-log.factory";
import { extractRequestClientInfo } from "@/modules/audit/audit-log.service";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createInventoryService } from "@/modules/inventory/inventory.factory";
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
    const body = (await request.json()) as {
      gameServer?: string;
      inGameName?: string;
      notes?: string;
    };
    const holderAccount = await createInventoryService().updateHolderAccount(
      id,
      {
        gameServer: body.gameServer ?? "",
        inGameName: body.inGameName ?? "",
        notes: body.notes ?? "",
      },
    );

    const client = extractRequestClientInfo(
      request.headers,
      parseServerEnv(process.env).TRUSTED_IP_HEADER,
    );
    await createAuditLogService().recordSafely({
      actorId: verified.seller.id,
      actorEmail: verified.seller.email,
      action: "HOLDER_UPDATE",
      targetType: "holder_account",
      targetId: holderAccount.id,
      metadata: {
        gameServer: holderAccount.gameServer,
      },
      ipAddress: client.ipAddress,
      userAgent: client.userAgent,
    });

    return NextResponse.json({ holderAccount });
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
    const holderAccount =
      await createInventoryService().archiveHolderAccount(id);

    const client = extractRequestClientInfo(
      request.headers,
      parseServerEnv(process.env).TRUSTED_IP_HEADER,
    );
    await createAuditLogService().recordSafely({
      actorId: verified.seller.id,
      actorEmail: verified.seller.email,
      action: "HOLDER_ARCHIVE",
      targetType: "holder_account",
      targetId: holderAccount.id,
      metadata: {
        gameServer: holderAccount.gameServer,
      },
      ipAddress: client.ipAddress,
      userAgent: client.userAgent,
    });

    return NextResponse.json({ holderAccount });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
