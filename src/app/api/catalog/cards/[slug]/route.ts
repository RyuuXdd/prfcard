import { NextResponse } from "next/server";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";

export async function GET(
  _request: Request,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params;
    const card = await createCatalogService().getPublicProfileCardBySlug(slug);
    if (!card) {
      return NextResponse.json(
        { code: "CARD_NOT_FOUND", error: "Profile Card not found." },
        { status: 404 },
      );
    }
    return NextResponse.json({ card });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
