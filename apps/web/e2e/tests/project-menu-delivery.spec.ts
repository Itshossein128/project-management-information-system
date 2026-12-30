import { expect, test } from "@playwright/test";
import { E2E_USERS, loginAs } from "../helpers/auth";
import { createProjectViaApi } from "../helpers/project";
import { markToursSeen } from "../helpers/tour";

for (const width of [1366, 390]) {
  test(`completed project menu links and destinations are active at ${width}px`, async ({ page }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height: 844 });
    await markToursSeen(page, "project-overview", "project-contracts", "project-subcontractors", "project-progress");
    await loginAs(page, E2E_USERS.admin);
    const base = await createProjectViaApi(page);
    await page.goto(base + "/overview");

    const nav = page.locator("#nav-projectNavigation");
    for (const [section, route, title] of [
      ["بازرگانی", "contracts", "قراردادها"],
      ["بازرگانی", "subcontractors", "پیمانکاران فرعی"],
      ["تنظیمات", "stakeholders", "ذینفعان"],
      ["برنامه‌ریزی", "progress", "گزارش پیشرفت پروژه"],
      ["کارگاه", "sync-conflicts", "تعارض‌های همگام‌سازی"],
    ]) {
      const group = nav.getByRole("button", { name: section, exact: true });
      await expect(group).toHaveAttribute("data-delivery-status", "complete");
      await group.click();
      const path = base + "/" + route;
      const link = page.locator(`[role="dialog"] a[href="${path}"]`);
      await expect(link).toHaveAttribute("data-delivery-status", "complete");
      await expect(link).not.toHaveClass(/delivery-nav-incomplete/);
      if (route === "contracts") {
        await expect(page.locator(`[role="dialog"] a[href="${base}/costs"]`)).toHaveClass(/delivery-nav-incomplete/);
      }
      await link.click();
      await expect(page).toHaveURL(path);
      const content = page.locator("#container-appShellMain > [data-delivery-status]");
      await expect(content).toHaveAttribute("data-delivery-status", "complete");
      await expect(content).not.toHaveClass(/delivery-page-incomplete/);
      await expect(content.getByRole("heading", { name: title, exact: true })).toBeVisible();
    }
  });
}
