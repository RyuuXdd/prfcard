import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createInventoryService } from "@/modules/inventory/inventory.factory";

export async function GET(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const holderAccounts = await createInventoryService().listHolderAccounts({
      includeArchived: true,
    });
    return NextResponse.json({ holderAccounts });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const body = (await request.json()) as {
      gameServer?: string;
      inGameName?: string;
      notes?: string;
    };
    const holderAccount = await createInventoryService().createHolderAccount({
      gameServer: body.gameServer ?? "",
      inGameName: body.inGameName ?? "",
      notes: body.notes ?? "",
    });
    return NextResponse.json({ holderAccount }, { status: 201 });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
