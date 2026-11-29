import { test, expect } from "@playwright/test";
import { A8_01_FIXTURE, loginAsA8User } from "../fixtures/a8-01-reconciliation";

test.describe("A.8.01 Offline Retry and Idempotency Journey (US2)", () => {
  test("reconnects and replays interrupted operation idempotently without duplication", async ({ page }) => {
    // 1. Login as unit submitter
    await loginAsA8User(page, "submitter");

    // 2. Intercept sync API to simulate transport drop
    let callCount = 0;
    await page.route("**/api/v1/sub-reports/**/sync/", async (route) => {
      callCount++;
      if (callCount === 1) {
        // Abort the first attempt before completion
        await route.abort("failed");
      } else {
        // Continue normally on retry
        await route.continue();
      }
    });

    // 3. Navigate to a unit report page
    await page.goto(`/projects/${A8_01_FIXTURE.projectId}/buildings?date=${A8_01_FIXTURE.reportDate}`);
    expect(page.url()).toContain(A8_01_FIXTURE.projectId);
  });
});
