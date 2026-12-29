import { existsSync } from "node:fs";
import { defineConfig, devices } from "@playwright/test";

// One server and one local Supabase stack for every browser test (issue #20).
// Start the stack first (`pnpm db:start`), then `pnpm test:e2e` or
// `pnpm test:visual`. Variables already set in the shell win over .env.local.
if (existsSync(".env.local")) process.loadEnvFile(".env.local");

const port = 3100;
const baseUrl = (process.env.BASE_URL ??= `http://localhost:${port}`);
process.env.NEXT_PUBLIC_SITE_URL = baseUrl;

// The specs write to and delete from the database, so never a hosted one.
const dbUrl = process.env.DATABASE_URL;
if (dbUrl && !["127.0.0.1", "localhost"].includes(new URL(dbUrl).hostname)) {
  throw new Error("Browser tests only run against a local database.");
}

export default defineConfig({
  testDir: "tests",
  testMatch: ["e2e/**/*.spec.ts", "visual/**/*.spec.ts"],
  // /dev/components is a 404 in a production build, which CI serves.
  testIgnore: process.env.CI ? ["visual/components.spec.ts"] : [],
  // The specs share one seeded database and count its rows.
  workers: 1,
  timeout: 90_000,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { ...devices["Desktop Chrome"], trace: "retain-on-failure" },
  webServer: {
    // CI builds first, then serves the production build.
    command: process.env.CI
      ? `pnpm start --port ${port}`
      : `pnpm dev --port ${port}`,
    url: `${baseUrl}/login`,
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
