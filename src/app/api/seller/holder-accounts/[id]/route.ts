import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createInventoryService } from "@/modules/inventory/inventory.factory";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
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
    await createSellerAuthService().requireSeller(request.headers);
    const { id } = await context.params;
    const holderAccount =
      await createInventoryService().archiveHolderAccount(id);
    return NextResponse.json({ holderAccount });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
