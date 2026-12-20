import "dotenv/config";
import {
  createDatabaseConnection,
  type DatabaseConnection,
} from "@/infrastructure/db/prisma";

export function getTestDatabaseUrl(): string {
  const url = process.env["TEST_DATABASE_URL"] ?? process.env["DATABASE_URL"];
  if (!url) {
    throw new Error(
      "TEST_DATABASE_URL (or DATABASE_URL) must be set to run PostgreSQL integration tests.",
    );
  }
  return url;
}

export function createTestDb(): DatabaseConnection {
  return createDatabaseConnection(getTestDatabaseUrl());
}

export async function resetIdentityTables(db: DatabaseConnection): Promise<void> {
  await db.prisma.auditLog.deleteMany();
  await db.prisma.rateLimit.deleteMany();
  await db.prisma.twoFactor.deleteMany();
  await db.prisma.session.deleteMany();
  await db.prisma.account.deleteMany();
  await db.prisma.verification.deleteMany();
  await db.prisma.user.deleteMany();
}
