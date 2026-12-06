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
    const body = (await request.json()) as { remainingGifts?: unknown };
    const remainingGifts =
      typeof body.remainingGifts === "number" ? body.remainingGifts : Number.NaN;
    const cardInstance =
      await createInventoryService().updateCardInstanceStock(id, {
        remainingGifts,
      });
    return NextResponse.json({ cardInstance });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
