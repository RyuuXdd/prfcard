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
    const format = new URL(request.url).searchParams.get("format");
    const access =
      await createCatalogService().getSellerCardOriginalImageAccess(id);
    if (!access) {
      return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    if (format === "url") {
      if (access.mode === "presigned") {
        return NextResponse.json(
          {
            mode: "presigned",
            url: access.url,
            expiresAt: access.expiresAt.toISOString(),
          },
          { headers: { "Cache-Control": "private, no-store" } },
        );
      }
      return NextResponse.json(
        {
          mode: "direct",
          url: `/api/seller/cards/${id}/original-image`,
        },
        { headers: { "Cache-Control": "private, no-store" } },
      );
    }

    if (access.mode === "presigned") {
      return NextResponse.redirect(access.url, {
        status: 302,
        headers: {
          "Cache-Control": "private, no-store",
        },
      });
    }

    return new NextResponse(new Uint8Array(access.body), {
      status: 200,
      headers: {
        "Content-Type": access.contentType,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
