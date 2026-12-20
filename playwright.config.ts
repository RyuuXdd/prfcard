import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";
import { resolveE2EDatabaseUrl } from "./tests/e2e/helpers/e2e-auth";

const e2ePort = process.env["PLAYWRIGHT_PORT"] ?? (process.env["CI"] ? "3000" : "3100");
const baseURL = process.env["PLAYWRIGHT_BASE_URL"] ?? `http://localhost:${e2ePort}`;
const testDbUrl = resolveE2EDatabaseUrl(process.env);
const webServerEnv: Record<string, string> = {};
for (const [key, value] of Object.entries(process.env)) {
  if (typeof value === "string") {
    webServerEnv[key] = value;
  }
}
webServerEnv["DATABASE_URL"] = testDbUrl;
webServerEnv["BETTER_AUTH_URL"] = baseURL;
webServerEnv["STORAGE_PROVIDER"] = "local";
webServerEnv["REQUIRE_SELLER_2FA"] = "false";

export default defineConfig({
  testDir: "./tests/e2e",
  globalSetup: "./tests/e2e/global-setup.ts",
  timeout: 90_000,
  expect: {
    timeout: 10_000,
  },
  fullyParallel: false,
  forbidOnly: Boolean(process.env["CI"]),
  retries: process.env["CI"] ? 1 : 0,
  workers: 1,
  reporter: "list",
  use: {
    baseURL,
    trace: "on-first-retry",
  },
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],
  webServer: process.env["PLAYWRIGHT_SKIP_WEBSERVER"]
    ? undefined
    : {
        command:
          process.platform === "win32"
            ? `pnpm.cmd start --port ${e2ePort}`
            : `pnpm start --port ${e2ePort}`,
        url: baseURL,
        reuseExistingServer: false,
        timeout: 120_000,
        env: webServerEnv,
      },
});
