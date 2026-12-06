import { NextResponse } from "next/server";
import { createSellerAuthService } from "@/modules/identity/auth";
import { SellerAuthorizationError } from "@/modules/identity/seller-auth.service";

export async function GET(request: Request) {
  const sellerAuth = createSellerAuthService();

  try {
    const verified = await sellerAuth.requireSeller(request.headers);
    return NextResponse.json({
      authenticated: true,
      seller: verified.seller,
      expiresAt: verified.expiresAt.toISOString(),
    });
  } catch (error) {
    if (error instanceof SellerAuthorizationError) {
      const status = error.code === "FORBIDDEN" ? 403 : 401;
      return NextResponse.json(
        {
          authenticated: false,
          code: error.code,
          error: error.message,
        },
        { status },
      );
    }

    throw error;
  }
}
