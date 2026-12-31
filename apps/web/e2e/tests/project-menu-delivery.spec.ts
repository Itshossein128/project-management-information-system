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
      ["بازرگانی", "material-balance", "بالانس مصالح"],
      ["منابع", "equipment-utilization", "بهره‌وری ماشین‌آلات"],
      ["منابع", "labor-productivity", "بهره‌وری نیروی انسانی"],
      ["تنظیمات", "stakeholders", "ذینفعان"],
      ["برنامه‌ریزی", "progress", "گزارش پیشرفت پروژه"],
      ["برنامه‌ریزی", "schedule/status", "وضعیت برنامه"],
      ["برنامه‌ریزی", "activity-log", "بانک فعالیت‌ها"],
      ["کارگاه", "sync-conflicts", "تعارض‌های همگام‌سازی"],
      ["کارگاه", "concrete-operations", "عملیات بتن پروژه"],
    ]) {
      const group = nav.getByRole("button", { name: section, exact: true });
      await expect(group).toHaveAttribute("data-delivery-status", "complete");
      await expect(group).not.toHaveClass(/delivery-nav-incomplete/);
      await group.click();
      const path = base + "/" + route;
      const link = page.locator(`[role="dialog"] a[href="${path}"]`);
      await expect(link).toHaveAttribute("data-delivery-status", "complete");
      await expect(link).not.toHaveClass(/delivery-nav-incomplete/);
      if (route === "contracts") {
        await expect(page.locator(`[role="dialog"] a[href="${base}/costs"]`)).toHaveClass(/delivery-nav-incomplete/);
        await expect(page.locator(`[role="dialog"] a[href="${base}/documents"]`)).toHaveClass(/delivery-nav-incomplete/);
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

test("delivery-plan page reflects updated A.3 completion, A.8 note, and remaining A.8.04", async ({ page }) => {
  test.setTimeout(60_000);
  await markToursSeen(page, "delivery-plan");
  await loginAs(page, E2E_USERS.admin);
  await page.goto("/delivery-plan");

  const pageEl = page.locator("#delivery-plan-page");
  await expect(pageEl).toBeVisible();
  // Verify updated timestamp (2026-12-31 = 10 Dey 1405)
  await expect(pageEl).toContainText("۱۰ دی ۱۴۰۵");

  // Verify A.3 phase is 100% implemented (6/6 tasks) with phase-level note
  const a3Section = page.locator("#delivery-A-3");
  await expect(a3Section).toBeVisible();
  await expect(a3Section.locator('[data-delivery-status="implemented"]')).toHaveCount(6);
  await expect(a3Section.locator('[data-delivery-status="remaining"]')).toHaveCount(0);
  await expect(a3Section).toContainText("تأیید رسمی پذیرش کارفرما (UAT)");

  // Verify A.8 has 5 implemented tasks, 1 remaining (A.8.04), and phase-level note
  const a8Section = page.locator("#delivery-A-8");
  await expect(a8Section).toBeVisible();
  await expect(a8Section.locator('[data-delivery-status="implemented"]')).toHaveCount(5);
  await expect(a8Section.locator('[data-delivery-status="remaining"]')).toHaveCount(1);
  await expect(a8Section).toContainText("بررسی نهایی عملیات با مسئول کارگاه");
});
