import { betterAuth } from "better-auth";
import { createAuthMiddleware } from "better-auth/api";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import { twoFactor } from "better-auth/plugins";
import type { PrismaClient } from "@/generated/prisma/client";
import { getPrismaClient } from "@/infrastructure/db/prisma";
import {
  AuditLogService,
  extractRequestClientInfo,
  type AuditAction,
} from "@/modules/audit/audit-log.service";
import { systemClock, type Clock } from "@/shared/clock/clock";
import {
  isSellerTwoFactorRequired,
  parseServerEnv,
  type SellerBootstrapCredentials,
} from "@/shared/env/env";
import {
  SELLER_SESSION_IDLE_TIMEOUT_SECONDS,
  SELLER_SESSION_UPDATE_AGE_SECONDS,
  SellerAuthService,
  type ActiveSession,
  type AppUserRole,
  type SellerSessionGateway,
} from "./seller-auth.service";

export interface CreateAuthOptions {
  secret: string;
  baseURL: string;
  enableNextCookies?: boolean;
  rateLimitEnabled?: boolean;
  trustedIpHeaders?: string[];
}

function isFailedAuthReturn(returned: unknown): boolean {
  if (!returned) {
    return false;
  }
  if (returned instanceof Error) {
    return true;
  }
  if (returned instanceof Response) {
    return returned.status >= 400;
  }
  if (typeof returned === "object" && "statusCode" in returned) {
    const statusCode = (returned as { statusCode?: unknown }).statusCode;
    if (typeof statusCode === "number" && statusCode >= 400) {
      return true;
    }
  }
  return false;
}

const AUDITED_AUTH_PATHS = new Set([
  "/sign-in/email",
  "/sign-out",
  "/revoke-sessions",
  "/two-factor/enable",
  "/two-factor/disable",
  "/two-factor/verify-totp",
  "/two-factor/verify-backup-code",
  "/two-factor/generate-backup-codes",
]);

export function createAuth(prisma: PrismaClient, options: CreateAuthOptions) {
  const auditLog = new AuditLogService(prisma);
  const trustedIpHeader = options.trustedIpHeaders?.[0];

  return betterAuth({
    appName: "prfcard",
    secret: options.secret,
    baseURL: options.baseURL,
    database: prismaAdapter(prisma, {
      provider: "postgresql",
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
      requireEmailVerification: false,
    },
    session: {
      expiresIn: SELLER_SESSION_IDLE_TIMEOUT_SECONDS,
      updateAge: SELLER_SESSION_UPDATE_AGE_SECONDS,
      cookieCache: {
        enabled: false,
      },
    },
    rateLimit: {
      enabled:
        options.rateLimitEnabled ?? process.env["NODE_ENV"] === "production",
      storage: "database",
      window: 60,
      max: 100,
      customRules: {
        "/sign-in/email": {
          window: 60,
          max: 5,
        },
        "/two-factor/*": {
          window: 60,
          max: 5,
        },
      },
    },
    ...(options.trustedIpHeaders && options.trustedIpHeaders.length > 0
      ? {
          advanced: {
            ipAddress: {
              ipAddressHeaders: options.trustedIpHeaders,
            },
          },
        }
      : {}),
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "NONE",
          input: false,
        },
      },
    },
    hooks: {
      after: createAuthMiddleware(async (ctx) => {
        const path = ctx.path ?? "";
        if (!AUDITED_AUTH_PATHS.has(path)) {
          return;
        }
        if (isFailedAuthReturn(ctx.context.returned)) {
          return;
        }

        const newSessionUser = ctx.context.newSession?.user;
        const currentSessionUser = ctx.context.session?.user;
        const actor = newSessionUser ?? currentSessionUser;

        let action: AuditAction | null = null;
        let metadata: Record<string, unknown> | undefined;

        switch (path) {
          case "/sign-in/email": {
            if (!newSessionUser) {
              // 2FA challenge is still pending; do not log completed sign-in yet.
              return;
            }
            action = "SELLER_SIGN_IN";
            metadata = { method: "password" };
            break;
          }
          case "/sign-out": {
            action = "SELLER_SIGN_OUT";
            break;
          }
          case "/revoke-sessions": {
            action = "SELLER_SESSIONS_REVOKE_ALL";
            break;
          }
          case "/two-factor/enable": {
            action = "SELLER_2FA_ENABLE_STARTED";
            metadata = { method: "totp" };
            break;
          }
          case "/two-factor/disable": {
            action = "SELLER_2FA_DISABLED";
            break;
          }
          case "/two-factor/generate-backup-codes": {
            action = "SELLER_2FA_BACKUP_CODES_REGENERATED";
            break;
          }
          case "/two-factor/verify-totp": {
            if (currentSessionUser) {
              action = "SELLER_2FA_VERIFIED";
              metadata = { method: "totp" };
            } else if (newSessionUser) {
              action = "SELLER_SIGN_IN";
              metadata = { method: "totp" };
            }
            break;
          }
          case "/two-factor/verify-backup-code": {
            if (newSessionUser) {
              action = "SELLER_SIGN_IN";
              metadata = { method: "backup-code" };
            }
            break;
          }
          default:
            break;
        }

        if (!action) {
          return;
        }

        const client = extractRequestClientInfo(ctx.headers, trustedIpHeader);
        await auditLog.recordSafely({
          actorId: actor?.id ?? null,
          actorEmail: actor?.email ?? null,
          action,
          targetType: "user",
          targetId: actor?.id ?? null,
          metadata,
          ipAddress: client.ipAddress,
          userAgent: client.userAgent,
        });
      }),
    },
    plugins: [
      twoFactor({
        issuer: "prfcard",
        skipVerificationOnEnable: false,
        accountLockout: {
          enabled: true,
          maxFailedAttempts: 10,
          durationSeconds: 900,
        },
      }),
      ...(options.enableNextCookies ? [nextCookies()] : []),
    ],
  });
}

export type AppAuth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as {
  __prfcardAuth?: AppAuth;
};

export function getAuth(): AppAuth {
  if (!globalForAuth.__prfcardAuth) {
    const env = parseServerEnv(process.env);
    globalForAuth.__prfcardAuth = createAuth(getPrismaClient(), {
      secret: env.BETTER_AUTH_SECRET,
      baseURL: env.BETTER_AUTH_URL,
      enableNextCookies: true,
      trustedIpHeaders: env.TRUSTED_IP_HEADER
        ? [env.TRUSTED_IP_HEADER]
        : undefined,
    });
  }
  return globalForAuth.__prfcardAuth;
}

export function createBetterAuthSessionGateway(
  auth: AppAuth,
): SellerSessionGateway {
  return {
    async getSession(headers: Headers): Promise<ActiveSession | null> {
      const result = await auth.api.getSession({ headers });
      if (!result) {
        return null;
      }

      const rawUser = result.user as {
        role?: unknown;
        twoFactorEnabled?: unknown;
      };
      const role: AppUserRole = rawUser.role === "SELLER" ? "SELLER" : "NONE";

      return {
        sessionId: result.session.id,
        expiresAt: new Date(result.session.expiresAt),
        createdAt: new Date(result.session.createdAt),
        user: {
          id: result.user.id,
          email: result.user.email,
          name: result.user.name,
          role,
          emailVerified: Boolean(result.user.emailVerified),
          twoFactorEnabled: Boolean(rawUser.twoFactorEnabled),
        },
      };
    },
  };
}

export function createSellerAuthService(
  auth: AppAuth = getAuth(),
  clock: Clock = systemClock,
  options?: { requireTwoFactor?: boolean; absoluteLifetimeMs?: number },
): SellerAuthService {
  return new SellerAuthService(createBetterAuthSessionGateway(auth), clock, {
    requireTwoFactor:
      options?.requireTwoFactor ?? isSellerTwoFactorRequired(process.env),
    ...(options?.absoluteLifetimeMs !== undefined
      ? { absoluteLifetimeMs: options.absoluteLifetimeMs }
      : {}),
  });
}

export interface BootstrapSellerResult {
  created: boolean;
  seller: {
    id: string;
    email: string;
    name: string;
    role: "SELLER";
  };
}

export async function bootstrapSellerAccount(
  prisma: PrismaClient,
  auth: AppAuth,
  credentials: SellerBootstrapCredentials,
): Promise<BootstrapSellerResult> {
  const email = credentials.email.trim().toLowerCase();

  const existingSeller = await prisma.user.findFirst({
    where: { role: "SELLER" },
  });

  if (existingSeller) {
    if (existingSeller.email !== email) {
      throw new Error(
        `Cannot bootstrap Seller: a sole Seller account (${existingSeller.email}) already exists.`,
      );
    }

    return {
      created: false,
      seller: {
        id: existingSeller.id,
        email: existingSeller.email,
        name: existingSeller.name,
        role: "SELLER",
      },
    };
  }

  const existingByEmail = await prisma.user.findUnique({
    where: { email },
  });

  if (existingByEmail) {
    throw new Error(
      `Cannot bootstrap Seller: account ${email} already exists with role ${existingByEmail.role}.`,
    );
  }

  const context = await auth.$context;
  const hashedPassword = await context.password.hash(credentials.password);

  const createdUser = await context.internalAdapter.createUser(
    {
      email,
      name: credentials.name,
      emailVerified: true,
      role: "SELLER",
    },
    { method: "email-password" },
  );

  await context.internalAdapter.linkAccount({
    accountId: createdUser.id,
    providerId: "credential",
    userId: createdUser.id,
    password: hashedPassword,
  });

  return {
    created: true,
    seller: {
      id: createdUser.id,
      email: createdUser.email,
      name: createdUser.name,
      role: "SELLER",
    },
  };
}
