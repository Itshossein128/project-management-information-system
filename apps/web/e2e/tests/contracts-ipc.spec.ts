/**
 * FLOW: Contracts list and navigation (Sprint 8)
 * MODULE: Contracts & IPC
 * ROLES: admin (project_manager)
 */

import { expect, test } from "@playwright/test";
import { E2E_USERS, loginAs } from "../helpers/auth";
import { createProjectViaApi } from "../helpers/project";

test.describe("Contracts — Sprint 8 smoke", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem("tour_seen_project-contracts", "true"));
    await loginAs(page, E2E_USERS.admin);
  });

  test("contracts list page loads from project navigation", async ({ page }) => {
    const base = await createProjectViaApi(page);
    await page.goto(`${base}/overview`);
    await page.locator(`a[href="${base}/contracts"]`).first().click();
    await expect(page).toHaveURL(`${base}/contracts`);
    await expect(page.getByRole("heading", { name: "قراردادها" })).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByRole("tab", { name: "قراردادها" })).toBeVisible();
    await expect(page.getByRole("tab", { name: "صدور موقت" })).toBeVisible();
  });

  test("new contract form route renders", async ({ page }) => {
    const base = await createProjectViaApi(page);
    await page.goto(`${base}/contracts/new`);
    await expect(page.getByRole("heading", { name: "قرارداد جدید" })).toBeVisible({
      timeout: 15_000,
    });
  });
});
