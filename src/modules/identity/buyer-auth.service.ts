import type { PrismaClient } from "@/generated/prisma/client";
import type { Clock } from "@/shared/clock/clock";
import type {
  AuthenticatedUser,
  SellerSessionGateway,
} from "./seller-auth.service";

export interface VerifiedBuyerSession {
  sessionId: string;
  expiresAt: Date;
  buyer: AuthenticatedUser & {
    role: "BUYER";
    emailVerified: boolean;
  };
}

export type BuyerAuthorizationErrorCode = "UNAUTHENTICATED" | "FORBIDDEN";

export class BuyerAuthorizationError extends Error {
  public readonly code: BuyerAuthorizationErrorCode;

  constructor(code: BuyerAuthorizationErrorCode, message: string) {
    super(message);
    this.name = "BuyerAuthorizationError";
    this.code = code;
  }
}

export async function convertGuestOrdersForVerifiedBuyer(
  prisma: PrismaClient,
  clock: Clock,
  userId: string,
  verifiedEmail: string,
): Promise<{ convertedCount: number }> {
  const normalizedEmail = verifiedEmail.trim().toLowerCase();
  if (!normalizedEmail) {
    return { convertedCount: 0 };
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      role: true,
      emailVerified: true,
    },
  });

  // Strict hijacking defense: only convert unowned guest orders for a verified BUYER
  // whose persisted account email matches the verified email.
  if (
    !user ||
    user.role !== "BUYER" ||
    !user.emailVerified ||
    user.email.trim().toLowerCase() !== normalizedEmail
  ) {
    return { convertedCount: 0 };
  }

  const now = clock.now();
  const updated = await prisma.order.updateMany({
    where: {
      userId: null,
      buyerEmail: {
        equals: normalizedEmail,
        mode: "insensitive",
      },
    },
    data: {
      userId: user.id,
      updatedAt: now,
    },
  });

  return { convertedCount: updated.count };
}

export class BuyerAuthService {
  constructor(
    private readonly gateway: SellerSessionGateway,
    private readonly clock: Clock,
  ) {}

  async getAuthenticatedBuyer(
    headers: Headers,
  ): Promise<VerifiedBuyerSession | null> {
    try {
      return await this.requireBuyer(headers);
    } catch (error) {
      if (error instanceof BuyerAuthorizationError) {
        return null;
      }
      throw error;
    }
  }

  async requireBuyer(headers: Headers): Promise<VerifiedBuyerSession> {
    const session = await this.gateway.getSession(headers);
    if (!session) {
      throw new BuyerAuthorizationError(
        "UNAUTHENTICATED",
        "Buyer authentication is required.",
      );
    }

    if (session.expiresAt.getTime() <= this.clock.now().getTime()) {
      throw new BuyerAuthorizationError(
        "UNAUTHENTICATED",
        "Buyer session has expired.",
      );
    }

    if (session.user.role !== "BUYER") {
      throw new BuyerAuthorizationError(
        "FORBIDDEN",
        "Buyer account access is required for this resource.",
      );
    }

    return {
      sessionId: session.sessionId,
      expiresAt: session.expiresAt,
      buyer: {
        ...session.user,
        role: "BUYER",
        emailVerified: Boolean(session.user.emailVerified),
      },
    };
  }
}
