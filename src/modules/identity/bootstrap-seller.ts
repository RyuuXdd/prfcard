import "dotenv/config";
import { createDatabaseConnection } from "@/infrastructure/db/prisma";
import { parseSellerBootstrapEnv, parseServerEnv } from "@/shared/env/env";
import { bootstrapSellerAccount, createAuth } from "./auth";

async function main() {
  const serverEnv = parseServerEnv(process.env);
  const credentials = parseSellerBootstrapEnv(process.env);
  const db = createDatabaseConnection(serverEnv.DATABASE_URL);
  const syncExisting = process.argv.includes("--sync");

  try {
    const auth = createAuth(db.prisma, {
      secret: serverEnv.BETTER_AUTH_SECRET,
      baseURL: serverEnv.BETTER_AUTH_URL,
      enableNextCookies: false,
    });

    if (syncExisting) {
      const existingSeller = await db.prisma.user.findFirst({
        where: { role: "SELLER" },
      });

      if (existingSeller) {
        const conflict = await db.prisma.user.findUnique({
          where: { email: credentials.email },
        });
        if (conflict && conflict.id !== existingSeller.id) {
          throw new Error(
            `Cannot sync Seller: email ${credentials.email} already belongs to another account (${conflict.role}).`,
          );
        }

        const context = await auth.$context;
        const hashedPassword = await context.password.hash(
          credentials.password,
        );

        await db.prisma.$transaction(async (tx) => {
          await tx.user.update({
            where: { id: existingSeller.id },
            data: {
              email: credentials.email,
              name: credentials.name,
              emailVerified: true,
            },
          });

          const updatedAccounts = await tx.account.updateMany({
            where: {
              userId: existingSeller.id,
              providerId: "credential",
            },
            data: {
              password: hashedPassword,
            },
          });

          if (updatedAccounts.count === 0) {
            await context.internalAdapter.linkAccount({
              accountId: existingSeller.id,
              providerId: "credential",
              userId: existingSeller.id,
              password: hashedPassword,
            });
          }

          await tx.session.deleteMany({
            where: { userId: existingSeller.id },
          });
        });

        console.log(
          `[prfcard] Synced Seller account (${existingSeller.id}) to match .env credentials.`,
        );
        return;
      }
    }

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
