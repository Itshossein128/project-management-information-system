/**
 * A.8.02 release-profile Playwright config.
 * Expects externally started SSR web + dedicated API (no Vite / global seed / reuse).
 */
import { defineConfig, devices } from "@playwright/test";

const WEB_BASE = process.env.A802_WEB_BASE_URL ?? "http://127.0.0.1:55173";
const API_BASE = process.env.A802_API_BASE_URL ?? "http://127.0.0.1:58000/api";

export default defineConfig({
  testDir: "./tests",
  testMatch: /a8-02-.*\.spec\.ts/,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  timeout: 240_000,
  reporter: [
    ["list"],
    ["html", { outputFolder: "./reports/a8-02", open: "never" }],
  ],
  use: {
    baseURL: WEB_BASE,
    trace: "on",
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    serviceWorkers: "allow",
  },
  metadata: {
    a802ApiBaseUrl: API_BASE,
    a802WebBaseUrl: WEB_BASE,
  },
  projects: [
    {
      name: "chromium-a8-02-release",
      use: {
        ...devices["Desktop Chrome"],
        ...(process.env.PW_CHANNEL
          ? { channel: process.env.PW_CHANNEL as "chrome" | "chromium" | "msedge" }
          : {}),
      },
    },
  ],
  // No webServer: dedicated API/SSR must already be running (quickstart §1).
});

export { API_BASE as A802_API_BASE_URL, WEB_BASE as A802_WEB_BASE_URL };
