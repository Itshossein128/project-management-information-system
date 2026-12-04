import { test, expect as baseExpect } from "@playwright/test";
import { A8_01_FIXTURE, loginAsA8User } from "../fixtures/a8-01-reconciliation";

test("A.8.01 shows approved progress and its source versions and saves contracted weights", async ({ page }) => {
  const expect = baseExpect.configure({ timeout: 60_000 });
  const { projectId, reportDate } = A8_01_FIXTURE;
  await page.addInitScript(() => {
    localStorage.setItem("tour_seen_project-progress", "true");
  });
  await loginAsA8User(page, "controller");
  await page.goto(`/projects/${projectId}/progress?as_of=${reportDate}`);

  const card = page.getByTestId("progress-reconciliation-card");
  const value = card.getByTestId("reconciled-progress-value");
  const edit = card.getByRole("button", { name: /تغییر ضرایب محاسبه|Edit calculation weights/ });
  const restore = card.getByRole("button", { name: /بازگشت به ضرایب پیش‌فرض|Restore default weights/ });
  await expect(value).toHaveAttribute("data-value", "72.5");
  for (const code of ["ACT-A8-A", "ACT-A8-B"]) {
    const activity = card.locator("details").filter({ hasText: code });
    await activity.locator("summary").click();
    await expect(activity.getByRole("link")).toHaveAttribute(
      "href",
      `/projects/${projectId}/daily-reports/a8010000-0000-0000-0000-000000000100/view`,
    );
    await expect(activity.getByRole("link")).toBeVisible();
  }
  await card.getByRole("link").first().click();
  await expect(page).toHaveURL(/daily-reports\/a8010000-0000-0000-0000-000000000100\/view/);
  await page.goBack();
  await expect(value).toHaveAttribute("data-value", "72.5");

  try {
    await edit.click({ timeout: 15_000 });
    await card.getByRole("spinbutton").fill("50");
    await card.getByRole("button", { name: /ذخیرهٔ ضرایب|Save weights/ }).click();
    await expect(value).toHaveAttribute("data-value", "75");
    await page.reload();
    await expect(value).toHaveAttribute("data-value", "75");
  } finally {
    if (!page.isClosed() && await card.getByRole("spinbutton").count() === 0) await edit.click({ timeout: 15_000 });
    await restore.click();
    await expect(value).toHaveAttribute("data-value", "72.5");
  }
});
