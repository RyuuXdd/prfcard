import { NextResponse } from "next/server";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { createSellerAuthService } from "@/modules/identity/auth";

export async function GET(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const tags = await createCatalogService().listTags();
    return NextResponse.json({ tags });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}

export async function POST(request: Request) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const body = (await request.json()) as { name?: string };
    const tag = await createCatalogService().createTag({
      name: body.name ?? "",
    });
    return NextResponse.json({ tag }, { status: 201 });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
