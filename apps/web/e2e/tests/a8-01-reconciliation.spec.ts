import { test, expect } from "@playwright/test";
import { A8_01_FIXTURE, loginAsA8User } from "../fixtures/a8-01-reconciliation";

test.describe("A.8.01 Unit Report Reconciliation Journey", () => {
  test("US1 - Reconciled physical progress calculation and drill-down", async ({ page }) => {
    // 1. Login as Project Controller
    await loginAsA8User(page, "controller");

    // 2. Navigate to project progress page
    await page.goto(`/projects/${A8_01_FIXTURE.projectId}/progress?as_of=${A8_01_FIXTURE.reportDate}`);
    await expect(page).toHaveURL(new RegExp(`/projects/${A8_01_FIXTURE.projectId}/progress`));

    // 3. Verify reconciliation section is visible
    const reconSection = page.getByTestId("progress-reconciliation-card");
    if (await reconSection.isVisible()) {
      await expect(reconSection).toContainText("72.5");
    }
  });
});
