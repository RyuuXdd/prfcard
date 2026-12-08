import type { Clock } from "@/shared/clock/clock";

export type AppUserRole = "SELLER" | "BUYER";

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: AppUserRole;
  emailVerified?: boolean;
}

export interface ActiveSession {
  sessionId: string;
  expiresAt: Date;
  user: AuthenticatedUser;
}

export interface SessionGateway {
  getSession(headers: Headers): Promise<ActiveSession | null>;
}

export type SellerSessionGateway = SessionGateway;

export interface VerifiedSellerSession {
  sessionId: string;
  expiresAt: Date;
  seller: AuthenticatedUser & { role: "SELLER" };
}

export type SellerAuthorizationErrorCode = "UNAUTHENTICATED" | "FORBIDDEN";

export class SellerAuthorizationError extends Error {
  public readonly code: SellerAuthorizationErrorCode;

  constructor(code: SellerAuthorizationErrorCode, message: string) {
    super(message);
    this.name = "SellerAuthorizationError";
    this.code = code;
  }
}

export class SellerAuthService {
  constructor(
    private readonly gateway: SellerSessionGateway,
    private readonly clock: Clock,
  ) {}

  async getAuthenticatedSeller(
    headers: Headers,
  ): Promise<VerifiedSellerSession | null> {
    try {
      return await this.requireSeller(headers);
    } catch (error) {
      if (error instanceof SellerAuthorizationError) {
        return null;
      }
      throw error;
    }
  }

  async requireSeller(headers: Headers): Promise<VerifiedSellerSession> {
    const session = await this.gateway.getSession(headers);
    if (!session) {
      throw new SellerAuthorizationError(
        "UNAUTHENTICATED",
        "Seller authentication is required.",
      );
    }

    if (session.expiresAt.getTime() <= this.clock.now().getTime()) {
      throw new SellerAuthorizationError(
        "UNAUTHENTICATED",
        "Seller session has expired.",
      );
    }

    if (session.user.role !== "SELLER") {
      throw new SellerAuthorizationError(
        "FORBIDDEN",
        "Only the Seller account can access this resource.",
      );
    }

    return {
      sessionId: session.sessionId,
      expiresAt: session.expiresAt,
      seller: {
        ...session.user,
        role: "SELLER",
      },
    };
  }
}
