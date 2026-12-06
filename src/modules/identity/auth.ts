import { betterAuth } from "better-auth";
import { prismaAdapter } from "better-auth/adapters/prisma";
import { nextCookies } from "better-auth/next-js";
import type { PrismaClient } from "@/generated/prisma/client";
import { getPrismaClient } from "@/infrastructure/db/prisma";
import { systemClock, type Clock } from "@/shared/clock/clock";
import type { SellerBootstrapCredentials } from "@/shared/env/env";
import {
  SellerAuthService,
  type ActiveSession,
  type AppUserRole,
  type SellerSessionGateway,
} from "./seller-auth.service";

export interface CreateAuthOptions {
  secret?: string;
  baseURL?: string;
  enableNextCookies?: boolean;
}

export function createAuth(
  prisma: PrismaClient,
  options: CreateAuthOptions = {},
) {
  const secret =
    options.secret ??
    process.env["BETTER_AUTH_SECRET"] ??
    "development-only-fallback-secret-must-override-in-env";
  const baseURL =
    options.baseURL ??
    process.env["BETTER_AUTH_URL"] ??
    "http://localhost:3000";

  return betterAuth({
    secret,
    baseURL,
    database: prismaAdapter(prisma, {
      provider: "postgresql",
    }),
    emailAndPassword: {
      enabled: true,
      disableSignUp: true,
    },
    session: {
      cookieCache: {
        enabled: false,
      },
    },
    user: {
      additionalFields: {
        role: {
          type: "string",
          required: false,
          defaultValue: "BUYER",
          input: false,
        },
      },
    },
    plugins: options.enableNextCookies ? [nextCookies()] : [],
  });
}

export type AppAuth = ReturnType<typeof createAuth>;

const globalForAuth = globalThis as unknown as {
  __prfcardAuth?: AppAuth;
};

export function getAuth(): AppAuth {
  if (!globalForAuth.__prfcardAuth) {
    globalForAuth.__prfcardAuth = createAuth(getPrismaClient(), {
      enableNextCookies: true,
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

      const rawRole = (result.user as { role?: unknown }).role;
      const role: AppUserRole = rawRole === "SELLER" ? "SELLER" : "BUYER";

      return {
        sessionId: result.session.id,
        expiresAt: new Date(result.session.expiresAt),
        user: {
          id: result.user.id,
          email: result.user.email,
          name: result.user.name,
          role,
        },
      };
    },
  };
}

export function createSellerAuthService(
  auth: AppAuth = getAuth(),
  clock: Clock = systemClock,
): SellerAuthService {
  return new SellerAuthService(createBetterAuthSessionGateway(auth), clock);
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
  const existing = await prisma.user.findUnique({
    where: { email },
  });

  if (existing) {
    if (existing.role !== "SELLER") {
      throw new Error(
        `Cannot bootstrap Seller: account ${email} already exists with role ${existing.role}.`,
      );
    }

    return {
      created: false,
      seller: {
        id: existing.id,
        email: existing.email,
        name: existing.name,
        role: "SELLER",
      },
    };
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
