import { NextResponse } from "next/server";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const cards = await createCatalogService().listPublicProfileCards({
      q: searchParams.get("q") ?? undefined,
      tagSlug: searchParams.get("tag") ?? undefined,
      server: searchParams.get("server") ?? undefined,
      stock: searchParams.get("stock") ?? undefined,
      sort: searchParams.get("sort") ?? undefined,
    });
    return NextResponse.json({ cards });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
