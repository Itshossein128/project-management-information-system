import { defineConfig, devices } from "@playwright/test";
import { resolve } from "node:path";

const root = resolve(__dirname, "..");

// This suite only needs the frontend: API responses are intercepted per test.
export default defineConfig({
  testDir: "./tests",
  testMatch: "project-activation-feedback.spec.ts",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  workers: 2,
  reporter: [
    ["list"],
    ["html", { outputFolder: `${root}/playwright-report/project-activation`, open: "never" }],
    ["json", { outputFile: `${root}/test-results/project-activation.json` }],
  ],
  outputDir: `${root}/test-results/project-activation`,
  use: {
    baseURL: "http://localhost:5173",
    serviceWorkers: "block",
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chromium-desktop", use: { ...devices["Desktop Chrome"] } },
    { name: "mobile-chrome", use: { ...devices["Pixel 5"] } },
  ],
  // Serve built output; concurrent browser workers must not race Vite dependency optimization.
  webServer: {
    command: "pnpm --filter web build && pnpm --filter web start",
    env: { HOST: "127.0.0.1", PORT: "5173" },
    cwd: root,
    url: "http://localhost:5173",
    reuseExistingServer: !process.env.CI,
    timeout: 180_000,
  },
});
