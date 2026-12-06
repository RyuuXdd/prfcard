import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { createSellerAuthService } from "@/modules/identity/auth";
import { createInventoryService } from "@/modules/inventory/inventory.factory";

export async function GET(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const { searchParams } = new URL(request.url);
    const cardInstances = await createInventoryService().listCardInstances({
      profileCardId: searchParams.get("profileCardId") ?? undefined,
      includeArchived: true,
    });
    return NextResponse.json({ cardInstances });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const body = (await request.json()) as {
      profileCardId?: string;
      holderAccountId?: string;
      remainingGifts?: unknown;
    };
    const remainingGifts =
      typeof body.remainingGifts === "number" ? body.remainingGifts : Number.NaN;
    const cardInstance = await createInventoryService().upsertCardInstance({
      profileCardId: body.profileCardId ?? "",
      holderAccountId: body.holderAccountId ?? "",
      remainingGifts,
    });
    return NextResponse.json({ cardInstance }, { status: 201 });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
