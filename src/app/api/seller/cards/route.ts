import { NextResponse } from "next/server";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import {
  parseProfileCardFormData,
  toHttpErrorResponse,
} from "@/infrastructure/http/catalog-http";
import { WatermarkError } from "@/modules/catalog/watermark.service";
import { createSellerAuthService } from "@/modules/identity/auth";

export async function GET(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const cards = await createCatalogService().listSellerProfileCards({
      includeArchived: true,
    });
    return NextResponse.json({ cards });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const formData = await request.formData();
    const { input, imageBuffer, originalImageBuffer } =
      await parseProfileCardFormData(formData);

    if (!imageBuffer) {
      throw new WatermarkError(
        "IMAGE_EMPTY",
        "Preview image file is required.",
      );
    }

    const card = await createCatalogService().createProfileCard(
      input,
      imageBuffer,
      originalImageBuffer ?? undefined,
    );
    return NextResponse.json({ card }, { status: 201 });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
