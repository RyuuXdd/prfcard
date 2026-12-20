import { NextResponse } from "next/server";
import { createSellerAuthService } from "@/modules/identity/auth";
import { SellerAuthorizationError } from "@/modules/identity/seller-auth.service";
import { isSellerTwoFactorRequired } from "@/shared/env/env";

export async function GET(request: Request) {
  const sellerAuth = createSellerAuthService();

  try {
    const verified = await sellerAuth.requireSeller(request.headers, {
      allowWithoutTwoFactor: true,
    });
    const twoFactorEnabled = Boolean(verified.seller.twoFactorEnabled);
    const twoFactorSetupRequired =
      isSellerTwoFactorRequired(process.env) && !twoFactorEnabled;

    return NextResponse.json({
      authenticated: true,
      seller: verified.seller,
      expiresAt: verified.expiresAt.toISOString(),
      twoFactorEnabled,
      twoFactorSetupRequired,
    });
  } catch (error) {
    if (error instanceof SellerAuthorizationError) {
      const status =
        error.code === "FORBIDDEN" || error.code === "TWO_FACTOR_SETUP_REQUIRED"
          ? 403
          : 401;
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
