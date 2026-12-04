import { defineConfig, devices } from "@playwright/test";

if (!process.env.A2_E2E_FIXTURES || !process.env.A2_E2E_API || !process.env.A2_E2E_WEB) {
  throw new Error("A.2 real E2E requires an isolated seeded database, API and web URLs.");
}

export default defineConfig({
  testDir: "./tests",
  testMatch: "a2-contractor-management.spec.ts",
  workers: 1,
  fullyParallel: false,
  retries: 0,
  timeout: 75_000,
  expect: { timeout: 12_000 },
  reporter: "list",
  outputDir: process.env.A2_E2E_OUTPUT ?? "../test-results/a2",
  use: {
    ...devices["Desktop Chrome"],
    baseURL: process.env.A2_E2E_WEB,
    actionTimeout: 15_000,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
});
