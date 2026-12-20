import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { PrismaClient } from "@/generated/prisma/client";

export interface DatabaseConnection {
  prisma: PrismaClient;
  pool: Pool;
  disconnect(): Promise<void>;
}

export function createDatabaseConnection(
  connectionString: string,
): DatabaseConnection {
  const pool = new Pool({
    connectionString,
    max: process.env["NODE_ENV"] === "production" ? 5 : 10,
    idleTimeoutMillis: 10_000,
    connectionTimeoutMillis: 10_000,
  });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  return {
    prisma,
    pool,
    async disconnect() {
      await prisma.$disconnect();
      await pool.end();
    },
  };
}

const globalForPrisma = globalThis as unknown as {
  __prfcardDb?: DatabaseConnection;
};

export function getPrismaClient(): PrismaClient {
  if (!globalForPrisma.__prfcardDb) {
    const connectionString = process.env["DATABASE_URL"];
    if (!connectionString) {
      throw new Error("DATABASE_URL environment variable is not set");
    }
    globalForPrisma.__prfcardDb = createDatabaseConnection(connectionString);
  }
  return globalForPrisma.__prfcardDb.prisma;
}
