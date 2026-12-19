import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/catalog-http";
import { createCatalogService } from "@/modules/catalog/catalog.factory";
import { createSellerAuthService } from "@/modules/identity/auth";

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    await createSellerAuthService().requireSeller(request.headers);
    const { id } = await context.params;
    const original =
      await createCatalogService().getSellerCardOriginalImage(id);
    if (!original) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    return new NextResponse(new Uint8Array(original.body), {
      status: 200,
      headers: {
        "Content-Type": original.contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
