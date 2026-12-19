import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createInventoryService } from "@/modules/inventory/inventory.factory";

export async function GET(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const holderAccounts =
      await createInventoryService().listHolderAccounts({
        includeArchived: false,
      });
    return NextResponse.json({ holderAccounts });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
