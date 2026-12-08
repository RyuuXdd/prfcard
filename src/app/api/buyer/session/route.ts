import { NextResponse } from "next/server";
import { createBuyerAuthService } from "@/modules/identity/auth";

export async function GET(request: Request) {
  const verified =
    await createBuyerAuthService().getAuthenticatedBuyer(request.headers);

  if (!verified) {
    return NextResponse.json({
      authenticated: false,
      buyer: null,
    });
  }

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
}
