import "dotenv/config";
import type { FullConfig } from "@playwright/test";
import { createDatabaseConnection } from "@/infrastructure/db/prisma";
import { bootstrapSellerAccount, createAuth } from "@/modules/identity/auth";
import {
  getE2ESellerCredentials,
  resolveE2EDatabaseUrl,
} from "./helpers/e2e-auth";

export default async function globalSetup(config: FullConfig) {
  const testDbUrl = resolveE2EDatabaseUrl(process.env);
  const credentials = getE2ESellerCredentials(process.env);
  const baseURL =
    config.projects[0]?.use?.baseURL ??
    process.env["PLAYWRIGHT_BASE_URL"] ??
    "http://localhost:3100";
  const secret =
    process.env["BETTER_AUTH_SECRET"] &&
    process.env["BETTER_AUTH_SECRET"].length >= 32
      ? process.env["BETTER_AUTH_SECRET"]
      : "e2e-test-secret-must-be-at-least-32-characters";

  const db = createDatabaseConnection(testDbUrl);
  try {
    const existingSeller = await db.prisma.user.findFirst({
      where: { role: "SELLER" },
      select: { email: true, twoFactorEnabled: true },
    });

    if (existingSeller) {
      if (existingSeller.email !== credentials.email) {
        throw new Error(
          `prfcard_test already contains a Seller account (${existingSeller.email}) that does not match E2E credentials (${credentials.email}). Set E2E_SELLER_EMAIL/E2E_SELLER_PASSWORD or clean up the test DB before running E2E.`,
        );
      }
      if (existingSeller.twoFactorEnabled) {
        throw new Error(
          `E2E Seller account (${existingSeller.email}) in prfcard_test has 2FA left enabled. Disable 2FA on that test account before re-running E2E.`,
        );
      }
      return;
    }

    const auth = createAuth(db.prisma, {
      secret,
      baseURL,
      enableNextCookies: false,
    });
    await bootstrapSellerAccount(db.prisma, auth, credentials);
  } finally {
    await db.disconnect();
  }
}
