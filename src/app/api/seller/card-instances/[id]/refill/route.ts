import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createInventoryService } from "@/modules/inventory/inventory.factory";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const { id } = await context.params;
    const body = (await request.json().catch(() => ({}))) as {
      remainingGifts?: number;
    };
    const cardInstance = await createInventoryService().refillCardInstance(
      id,
      body.remainingGifts !== undefined
        ? { remainingGifts: Number(body.remainingGifts) }
        : {},
    );
    return NextResponse.json({ cardInstance });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
