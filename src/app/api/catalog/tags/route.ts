import { NextResponse } from "next/server";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";

export async function GET() {
  try {
    const tags = await createCatalogService().listTags();
    return NextResponse.json({ tags });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
