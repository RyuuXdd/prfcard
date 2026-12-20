import { NextResponse } from "next/server";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";

const PUBLIC_CATALOG_CACHE_CONTROL =
  "public, s-maxage=30, stale-while-revalidate=120";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const result = await createCatalogService().listPublicProfileCardsPage({
      q: searchParams.get("q") ?? undefined,
      tagSlug: searchParams.get("tag") ?? undefined,
      server: searchParams.get("server") ?? undefined,
      stock: searchParams.get("stock") ?? undefined,
      sort: searchParams.get("sort") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
    });
    return NextResponse.json(
      { cards: result.cards, pagination: result.pagination },
      { headers: { "Cache-Control": PUBLIC_CATALOG_CACHE_CONTROL } },
    );
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
