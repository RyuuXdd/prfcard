import "dotenv/config";
import { createNeonS3StorageFromEnv } from "./storage.factory";

async function main() {
  const adapter = createNeonS3StorageFromEnv(process.env);
  if (!adapter) {
    throw new Error(
      "STORAGE_S3_ENDPOINT and STORAGE_S3_* Neon Object Storage credentials must be set in .env before configuring CORS.",
    );
  }

  const origins = new Set<string>(["http://localhost:3000"]);
  const appUrl = process.env["BETTER_AUTH_URL"];
  if (appUrl) {
    try {
      origins.add(new URL(appUrl).origin);
    } catch {
      throw new Error(`Invalid BETTER_AUTH_URL: ${appUrl}`);
    }
  }

  const extraOrigins = process.env["STORAGE_CORS_ORIGINS"];
  if (extraOrigins) {
    for (const part of extraOrigins.split(",")) {
      const trimmed = part.trim();
      if (trimmed) {
        origins.add(new URL(trimmed).origin);
      }
    }
  }

  const allowedOrigins = [...origins];
  await adapter.configureCors(allowedOrigins);
  console.log(
    `[prfcard] Configured Neon Object Storage CORS for origins: ${allowedOrigins.join(", ")}`,
  );
}

main().catch((error) => {
  console.error("[prfcard] Storage CORS configuration failed:", error);
  process.exit(1);
});
