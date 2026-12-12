import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";

const root = resolve(__dirname, "..");

// Real browser and app; API traffic is intercepted in the spec.
export default defineConfig({
  testDir: "./tests",
  testMatch: "daily-report-header.ui.spec.ts",
  outputDir: `${root}/test-results/daily-report-header`,
  use: {
    ...devices["Desktop Chrome"],
    baseURL: "http://localhost:5173",
    serviceWorkers: "block",
    trace: "retain-on-failure",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
  },
  webServer: {
    command: "pnpm --filter web build && pnpm --filter web start",
    env: { HOST: "127.0.0.1", PORT: "5173" },
    timeout: 180_000,
    cwd: root,
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
  },
});
