import { NextResponse } from "next/server";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";

const PUBLIC_CATALOG_CACHE_CONTROL =
  "public, s-maxage=30, stale-while-revalidate=120";

export async function GET() {
  try {
    const tags = await createCatalogService().listTags();
    return NextResponse.json(
      { tags },
      { headers: { "Cache-Control": PUBLIC_CATALOG_CACHE_CONTROL } },
    );
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
