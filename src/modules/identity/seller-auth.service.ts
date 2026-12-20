import type { Clock } from "@/shared/clock/clock";

export type AppUserRole = "SELLER" | "NONE";

export const SELLER_SESSION_IDLE_TIMEOUT_SECONDS = 4 * 60 * 60; // 4 hours sliding idle
export const SELLER_SESSION_UPDATE_AGE_SECONDS = 15 * 60; // 15 minutes refresh cadence
export const SELLER_SESSION_ABSOLUTE_LIFETIME_MS = 24 * 60 * 60 * 1000; // 24 hours hard cap

export interface AuthenticatedUser {
  id: string;
  email: string;
  name: string;
  role: AppUserRole;
  emailVerified?: boolean;
  twoFactorEnabled?: boolean;
}

export interface ActiveSession {
  sessionId: string;
  expiresAt: Date;
  createdAt?: Date;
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

export type SellerAuthorizationErrorCode =
  | "UNAUTHENTICATED"
  | "FORBIDDEN"
  | "TWO_FACTOR_SETUP_REQUIRED";

export class SellerAuthorizationError extends Error {
  public readonly code: SellerAuthorizationErrorCode;

  constructor(code: SellerAuthorizationErrorCode, message: string) {
    super(message);
    this.name = "SellerAuthorizationError";
    this.code = code;
  }
}

export interface SellerAuthServiceOptions {
  absoluteLifetimeMs?: number;
  requireTwoFactor?: boolean;
}

export interface RequireSellerOptions {
  allowWithoutTwoFactor?: boolean;
}

export class SellerAuthService {
  private readonly absoluteLifetimeMs: number;
  private readonly requireTwoFactor: boolean;

  constructor(
    private readonly gateway: SellerSessionGateway,
    private readonly clock: Clock,
    options: SellerAuthServiceOptions = {},
  ) {
    this.absoluteLifetimeMs =
      options.absoluteLifetimeMs ?? SELLER_SESSION_ABSOLUTE_LIFETIME_MS;
    this.requireTwoFactor = options.requireTwoFactor ?? false;
  }

  async getAuthenticatedSeller(
    headers: Headers,
    options?: RequireSellerOptions,
  ): Promise<VerifiedSellerSession | null> {
    try {
      return await this.requireSeller(headers, options);
    } catch (error) {
      if (error instanceof SellerAuthorizationError) {
        return null;
      }
      throw error;
    }
  }

  async requireSeller(
    headers: Headers,
    options?: RequireSellerOptions,
  ): Promise<VerifiedSellerSession> {
    const session = await this.gateway.getSession(headers);
    if (!session) {
      throw new SellerAuthorizationError(
        "UNAUTHENTICATED",
        "Seller authentication is required.",
      );
    }

    const nowMs = this.clock.now().getTime();

    if (session.expiresAt.getTime() <= nowMs) {
      throw new SellerAuthorizationError(
        "UNAUTHENTICATED",
        "Seller session has expired.",
      );
    }

    if (
      session.createdAt &&
      nowMs - session.createdAt.getTime() >= this.absoluteLifetimeMs
    ) {
      throw new SellerAuthorizationError(
        "UNAUTHENTICATED",
        "Seller session has reached its maximum lifetime. Please sign in again.",
      );
    }

    if (session.user.role !== "SELLER") {
      throw new SellerAuthorizationError(
        "FORBIDDEN",
        "Only the Seller account can access this resource.",
      );
    }

    if (
      this.requireTwoFactor &&
      !options?.allowWithoutTwoFactor &&
      !session.user.twoFactorEnabled
    ) {
      throw new SellerAuthorizationError(
        "TWO_FACTOR_SETUP_REQUIRED",
        "Two-factor authentication (TOTP) must be enabled before accessing Backoffice resources.",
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
