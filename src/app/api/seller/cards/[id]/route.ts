import { NextResponse } from "next/server";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import {
  parseProfileCardFormData,
  toHttpErrorResponse,
} from "@/infrastructure/http/catalog-http";
import { createSellerAuthService } from "@/modules/identity/auth";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const { id } = await context.params;
    const formData = await request.formData();
    const { input, imageBuffer, originalImageBuffer } =
      await parseProfileCardFormData(formData);

    const card = await createCatalogService().updateProfileCard(
      id,
      input,
      imageBuffer ?? undefined,
      originalImageBuffer ?? undefined,
    );
    return NextResponse.json({ card });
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
    const permanent =
      new URL(request.url).searchParams.get("permanent") === "true";
    if (permanent) {
      const result =
        await createCatalogService().deleteProfileCardPermanently(id);
      return NextResponse.json(result);
    }
    const card = await createCatalogService().archiveProfileCard(id);
    return NextResponse.json({ card });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
