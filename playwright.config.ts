import "dotenv/config";
import { defineConfig, devices } from "@playwright/test";

const baseURL = process.env["PLAYWRIGHT_BASE_URL"] ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./tests/e2e",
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
        command: process.platform === "win32" ? "pnpm.cmd dev" : "pnpm dev",
        url: baseURL,
        reuseExistingServer: !process.env["CI"],
        timeout: 120_000,
      },
});
