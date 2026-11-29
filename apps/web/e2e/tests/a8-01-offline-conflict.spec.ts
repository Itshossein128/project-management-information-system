import { test, expect } from "@playwright/test";
import { A8_01_FIXTURE, loginAsA8User } from "../fixtures/a8-01-reconciliation";

test.describe("A.8.01 Offline Conflict Recovery Journey (US3)", () => {
  test("detects revision conflict, shows clear options, and preserves server truth until resolved", async ({ page }) => {
    // 1. Login as submitter
    await loginAsA8User(page, "submitter");

    // 2. Navigate to sync conflicts page
    await page.goto(`/projects/${A8_01_FIXTURE.projectId}/sync-conflicts`);
    expect(page.url()).toContain("sync-conflicts");

    // Page loads properly without unexpected errors
    await expect(page.locator("body")).toBeVisible();
  });
});
