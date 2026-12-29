/**
 * FLOW: Subcontractor management, dossier completion, contract linking, search & XLSX exports
 * MODULE: Subcontractors (A.2)
 * ROLES: admin (project_manager)
 */

import { expect, test, type Page } from "@playwright/test";
import { E2E_USERS, getE2ECredentials, loginAs } from "../helpers/auth";
import { createProjectViaApi } from "../helpers/project";
import { markToursSeen } from "../helpers/tour";

const API_BASE = "http://127.0.0.1:8000/api/v1";

async function selectRadixOption(page: Page, fieldName: string, optionLabel: string | RegExp) {
  await page.locator(`#select-${fieldName}`).click();
  await page.getByRole("option", { name: optionLabel }).first().click();
}

async function grantExportPermission(
  page: Page,
  projectBase: string,
  headers: Record<string, string>,
  userId: string,
) {
  const resp = await page.request.post(
    `${API_BASE}${projectBase}/members/${userId}/permissions/`,
    {
      headers,
      data: { permission_codename: "export_subcontractors", is_granted: true },
    },
  );
  expect(resp.ok(), await resp.text()).toBeTruthy();
}

test.describe("Subcontractors A.2 — Management, Dossier, Contract Link & Exports", () => {
  test.beforeEach(async ({ page }) => {
    await markToursSeen(
      page,
      "project-subcontractors",
      "project-subcontractor-detail",
    );
    await loginAs(page, E2E_USERS.admin);
  });

  test("registration, homonym warning, normalized discipline search, clear filters, and list export", async ({
    page,
  }) => {
    const base = await createProjectViaApi(page);
    const { access, user } = await getE2ECredentials(page, E2E_USERS.admin);
    const headers = { Authorization: `Bearer ${access}` };

    const c1Resp = await page.request.post(`${API_BASE}${base}/contracts/`, {
      headers,
      data: {
        contract_number: "SUB-E2E-01",
        contract_type: "subcontract",
        counterparty: "کیان سازه",
        original_amount: "1500000000",
      },
    });
    expect(c1Resp.status(), await c1Resp.text()).toBe(201);

    await page.goto(`${base}/subcontractors`);
    await expect(page.getByRole("heading", { name: "پیمانکاران فرعی" })).toBeVisible({
      timeout: 15_000,
    });

    // 1. Register first subcontractor with linked contract
    await page.getByRole("button", { name: "افزودن پیمانکار فرعی" }).first().click();
    await expect(page.getByTestId("subcontractor-create-save")).toBeDisabled();

    await page.locator("#sub-create-company").fill("کیان سازه");
    await page.locator("#sub-create-discipline").fill("کاشی و سرامیک");
    await selectRadixOption(page, "contract", /SUB-E2E-01/);
    await expect(page.getByTestId("subcontractor-create-save")).toBeEnabled();
    await page.getByTestId("subcontractor-create-save").click();

    await expect(page).toHaveURL(new RegExp(`${base}/subcontractors/[0-9a-f-]+$`));
    await expect(page.getByRole("heading", { name: "کیان سازه" })).toBeVisible();

    // 2. Return to list and verify non-blocking homonym warning + second subcontractor creation
    await page.goto(`${base}/subcontractors`);
    await expect(page.getByTestId("subcontractor-table")).toBeVisible();
    await page.getByRole("button", { name: "افزودن پیمانکار فرعی" }).first().click();

    await page.locator("#sub-create-company").fill("كیان   سازه");
    await expect(page.getByTestId("subcontractor-homonym-warning")).toBeVisible({
      timeout: 10_000,
    });
    await expect(page.getByTestId("subcontractor-create-save")).toBeEnabled();

    // Create a distinct second subcontractor
    await page.locator("#sub-create-company").fill("برق نوین");
    await page.locator("#sub-create-discipline").fill("تأسیسات برقی");
    await page.getByTestId("subcontractor-create-save").click();
    await expect(page.getByRole("heading", { name: "برق نوین" })).toBeVisible();

    // 3. Test Arabic/Persian normalized discipline filter & clear filters
    await page.goto(`${base}/subcontractors`);
    await expect(page.getByTestId("subcontractor-count")).toHaveText("2");

    await page.locator("#subcontractor-discipline-filter").fill("كاشي");
    await expect(page.getByTestId("subcontractor-count")).toHaveText("1", {
      timeout: 10_000,
    });
    await expect(page.getByTestId("subcontractor-table")).toContainText("کیان سازه");
    await expect(page.getByTestId("subcontractor-table")).not.toContainText("برق نوین");

    // 4. Test empty state clear-filters button
    await page.locator("#subcontractor-search").fill("نام-ناموجود-تست");
    await expect(page.getByTestId("subcontractors-empty-clear-filters")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId("subcontractors-empty-clear-filters").click();
    await expect(page.getByTestId("subcontractor-count")).toHaveText("2", {
      timeout: 10_000,
    });

    // 5. Verify fail-closed export gate, then grant export_subcontractors and download XLSX
    await expect(page.getByTestId("export-subcontractor-list")).toHaveCount(0);
    await grantExportPermission(page, base, headers, user.id);
    await page.reload();
    await expect(page.getByTestId("export-subcontractor-list")).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.getByTestId("export-subcontractor-list")).toBeEnabled();

    const [listDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("export-subcontractor-list").click(),
    ]);
    expect(listDownload.suggestedFilename()).toMatch(/\.xlsx$/);
  });

  test("dossier checklist, document versioning, contract reassignment history, exports, and soft-delete", async ({
    page,
  }) => {
    test.setTimeout(60_000);
    const base = await createProjectViaApi(page);
    const { access, user } = await getE2ECredentials(page, E2E_USERS.admin);
    const headers = { Authorization: `Bearer ${access}` };
    await grantExportPermission(page, base, headers, user.id);

    const c1Resp = await page.request.post(`${API_BASE}${base}/contracts/`, {
      headers,
      data: {
        contract_number: "SUB-DOS-01",
        contract_type: "subcontract",
        counterparty: "سازه پارس",
        original_amount: "2000000000",
      },
    });
    expect(c1Resp.status(), await c1Resp.text()).toBe(201);
    const c1 = (await c1Resp.json()) as { id: string };

    const c2Resp = await page.request.post(`${API_BASE}${base}/contracts/`, {
      headers,
      data: {
        contract_number: "SUB-DOS-02",
        contract_type: "subcontract",
        counterparty: "سازه پارس فاز ۲",
        original_amount: "3000000000",
      },
    });
    expect(c2Resp.status(), await c2Resp.text()).toBe(201);

    const subResp = await page.request.post(`${API_BASE}${base}/subcontractors/`, {
      headers,
      data: {
        company_name: "سازه پارس",
        discipline: "اسکلت فلزی",
        contract: c1.id,
        status: "active",
      },
    });
    expect(subResp.status(), await subResp.text()).toBe(201);
    const sub = (await subResp.json()) as { id: string };

    await page.goto(`${base}/subcontractors/${sub.id}`);
    await expect(page.getByRole("heading", { name: "سازه پارس" })).toBeVisible({
      timeout: 15_000,
    });

    // 1. Open Dossier tab & initialize standard checklist
    await page.getByTestId("subcontractor-tab-dossier").click();
    await expect(page.getByTestId("subcontractor-dossier-panel")).toBeVisible();
    await expect(page.getByTestId("dossier-stage-qualification")).toContainText("نیازمند تنظیم چک‌لیست");

    await page.getByTestId("dossier-init-default").click();
    await expect(page.getByTestId("dossier-item-ID-01")).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId("dossier-deficiencies-alert")).toBeVisible();

    // 2. Mark ID-01 as valid with document_ref REG-100
    await page.getByTestId("dossier-edit-ID-01").click();
    await page.locator("#dossier-doc-ref").fill("REG-100");
    await selectRadixOption(page, "dossier_status", "معتبر");
    await page.getByTestId("dossier-item-save").click();
    await expect(page.getByTestId("dossier-item-ID-01")).toContainText("REG-100");

    // 3. Replace document_ref with REG-200 and verify version history preserves v1
    await page.getByTestId("dossier-edit-ID-01").click();
    await page.locator("#dossier-doc-ref").fill("REG-200");
    await page.getByTestId("dossier-item-save").click();
    await expect(page.getByTestId("dossier-item-ID-01")).toContainText("REG-200");
    await expect(page.getByTestId("dossier-item-ID-01")).toContainText("نسخه 2");

    await page.getByTestId("dossier-versions-toggle-ID-01").click();
    await expect(page.getByTestId("dossier-versions-ID-01")).toContainText("REG-100");

    // 4. Reassign contract from SUB-DOS-01 to SUB-DOS-02 with change_reason
    await page.getByTestId("edit-subcontractor-btn").click();
    await selectRadixOption(page, "contract", /SUB-DOS-02/);
    await page.locator("#sub-edit-change-reason").fill("انتقال به قرارداد فاز دوم");
    await page.getByTestId("subcontractor-edit-save").click();

    await expect(page.getByTestId("dossier-assignment-history")).toContainText("SUB-DOS-01", {
      timeout: 10_000,
    });
    await expect(page.getByTestId("dossier-assignment-history")).toContainText("SUB-DOS-02");
    await expect(page.getByTestId("dossier-assignment-history")).toContainText("انتقال به قرارداد فاز دوم");

    // 5. Dossier XLSX export
    const [dossierDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("export-subcontractor-dossier").click(),
    ]);
    expect(dossierDownload.suggestedFilename()).toMatch(/\.xlsx$/);

    // 6. Server-side Activities XLSX export
    await page.getByTestId("subcontractor-tab-activities").click();
    const [actDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("export-subcontractor-activities").click(),
    ]);
    expect(actDownload.suggestedFilename()).toMatch(/\.xlsx$/);

    // 7. Pre-delete dependency check & soft-delete confirmation
    await page.getByTestId("delete-subcontractor-btn").click();
    await expect(page.getByTestId("delete-subcontractor-dialog")).toBeVisible();
    await expect(page.getByTestId("delete-dependencies-warning")).toBeVisible({
      timeout: 10_000,
    });
    await page.getByTestId("confirm-delete-subcontractor").click();

    await expect(page).toHaveURL(new RegExp(`${base}/subcontractors$`));
    await expect(page.getByTestId("subcontractor-count")).toHaveText("0", {
      timeout: 10_000,
    });
  });
});
