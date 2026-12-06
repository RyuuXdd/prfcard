import "dotenv/config";
import { createDatabaseConnection } from "@/infrastructure/db/prisma";
import { parseSellerBootstrapEnv, parseServerEnv } from "@/shared/env/env";
import { bootstrapSellerAccount, createAuth } from "./auth";

async function main() {
  const serverEnv = parseServerEnv(process.env);
  const credentials = parseSellerBootstrapEnv(process.env);
  const db = createDatabaseConnection(serverEnv.DATABASE_URL);

  try {
    const auth = createAuth(db.prisma, {
      secret: serverEnv.BETTER_AUTH_SECRET,
      baseURL: serverEnv.BETTER_AUTH_URL,
      enableNextCookies: false,
    });

    const result = await bootstrapSellerAccount(db.prisma, auth, credentials);
    if (result.created) {
      console.log(
        `[prfcard] Bootstrapped Seller account: ${result.seller.email} (${result.seller.id})`,
      );
    } else {
      console.log(
        `[prfcard] Seller account already exists: ${result.seller.email} (${result.seller.id})`,
      );
    }
  } finally {
    await db.disconnect();
  }
}

main().catch((error) => {
  console.error("[prfcard] Seller bootstrap failed:", error);
  process.exit(1);
});
