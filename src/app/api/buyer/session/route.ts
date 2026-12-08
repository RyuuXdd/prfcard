import { NextResponse } from "next/server";
import { toHttpErrorResponse } from "@/infrastructure/http/http-error";
import { createBuyerAuthService } from "@/modules/identity/auth";

export async function GET(request: Request) {
  try {
    const verified = await createBuyerAuthService().requireBuyer(
      request.headers,
    );

    return NextResponse.json({
      authenticated: true,
      buyer: {
        id: verified.buyer.id,
        email: verified.buyer.email,
        name: verified.buyer.name,
        role: verified.buyer.role,
        emailVerified: verified.buyer.emailVerified,
      },
    });
  } catch (error) {
    return toHttpErrorResponse(error);
  }
}
