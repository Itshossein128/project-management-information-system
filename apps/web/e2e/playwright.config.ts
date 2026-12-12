import { defineConfig, devices } from "@playwright/test";

const WEB_PORT = 5173;
const useExistingA803Stack = process.env.A803_E2E_EXISTING_STACK === "1";

export default defineConfig({
  testDir: "./tests",
  globalSetup: useExistingA803Stack ? undefined : "./global-setup.ts",
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: 1,
  reporter: [["list"], ["html", { outputFolder: "./reports", open: "never" }]],
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE },
    trace: "on-first-retry",
    screenshot: "only-on-failure",
  },
  projects: [
    {
      name: "chromium-desktop",
      use: {
        ...devices["Desktop Chrome"],
        // Local fallback when Playwright CDN is unreachable: PW_CHANNEL=chrome
        ...(process.env.PW_CHANNEL
          ? { channel: process.env.PW_CHANNEL as "chrome" | "chromium" | "msedge" }
          : {}),
      },
    },
  ],
  webServer: useExistingA803Stack ? undefined : [
    {
      command: "pnpm --filter api dev",
      url: "http://127.0.0.1:8000/api/schema/",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      cwd: "../../..",
      env: {
        ...process.env,
        DJANGO_SETTINGS_MODULE: process.env.CI ? "config.settings_e2e" : (process.env.DJANGO_SETTINGS_MODULE ?? "config.settings"),
        CELERY_TASK_ALWAYS_EAGER: "true",
        AUDIT_LOG_ASYNC: "false",
        V2_OFFLINE_SYNC_ENABLED: "true",
      },
    },
    {
      command: process.env.CI
        ? "pnpm --filter web start"
        : "pnpm --filter web dev --host 127.0.0.1 --port 5173",
      env: { HOST: "127.0.0.1", PORT: String(WEB_PORT) },
      url: "http://127.0.0.1:5173/",
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
      cwd: "../../..",
    },
  ],
});
