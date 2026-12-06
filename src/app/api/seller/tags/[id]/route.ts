import { NextResponse } from "next/server";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { createSellerAuthService } from "@/modules/identity/auth";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const { id } = await context.params;
    const body = (await request.json()) as { name?: string };
    const tag = await createCatalogService().updateTag(id, {
      name: body.name ?? "",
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
    await createSellerAuthService().requireSeller(request.headers);
    const { id } = await context.params;
    await createCatalogService().deleteTag(id);
    return NextResponse.json({ deleted: true });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
