/**
 * FLOW: Subcontractor management, dossier completion, contract linking, search & XLSX exports
 * MODULE: Subcontractors (A.2)
 * ROLES: admin (project_manager)
 */

import { readFile } from "node:fs/promises";
import { read, utils } from "xlsx";
import { expect, test, type Download, type Page } from "@playwright/test";
import { E2E_USERS, getE2ECredentials, loginAs } from "../helpers/auth";
import { createProjectViaApi } from "../helpers/project";
import { markToursSeen } from "../helpers/tour";

const API_BASE = "http://127.0.0.1:8000/api/v1";

async function workbookRows(download: Download) {
  const book = read(await readFile(await download.path()), { type: "buffer" });
  return utils.sheet_to_json<string[]>(book.Sheets[book.SheetNames[0]], { header: 1 });
}

async function selectRadixOption(page: Page, fieldName: string, optionLabel: string | RegExp) {
  await page.locator(`#select-${fieldName}`).click();
  await page.getByRole("option", { name: optionLabel }).first().click();
}

async function grantExportPermission(
  page: Page,
  projectBase: string,
  headers: Record<string, string>,
  userId: string | number,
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
  test.describe.configure({ timeout: 60_000 });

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
    const [, ...rows] = await workbookRows(listDownload);
    expect(rows.map((row) => row[1]).sort()).toEqual(["برق نوین", "کیان سازه"]);
  });

  test("dossier checklist, document versioning, contract reassignment history, exports, and soft-delete", async ({
    page,
  }) => {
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

    await expect(page.getByTestId("dossier-item-ID-01")).toContainText("در انتظار بررسی");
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
    const dossierRows = await workbookRows(dossierDownload);
    expect(dossierRows).toHaveLength(2);
    expect(dossierRows[1].slice(0, 2)).toEqual([sub.id, "سازه پارس"]);

    // 6. Server-side Activities XLSX export
    await page.getByTestId("subcontractor-tab-activities").click();
    const [actDownload] = await Promise.all([
      page.waitForEvent("download"),
      page.getByTestId("export-subcontractor-activities").click(),
    ]);
    expect(actDownload.suggestedFilename()).toMatch(/\.xlsx$/);
    const activityRows = await workbookRows(actDownload);
    expect(activityRows).toHaveLength(1);
    expect(activityRows[0]).toHaveLength(9);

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

  test("mobile English dossier keeps expiry and restricted evidence on metadata edits", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => localStorage.setItem("app-language", "en"));
    const base = await createProjectViaApi(page);
    const { access, user } = await getE2ECredentials(page);
    const headers = { Authorization: `Bearer ${access}` };
    const api = API_BASE + base;
    const created = await page.request.post(api + "/subcontractors/", {
      headers, data: { company_name: "Mobile contractor" },
    });
    expect(created.status()).toBe(201);
    const path = base + "/subcontractors/" + (await created.json()).id;
    const items = API_BASE + path + "/dossier/items/";
    const allowCosts = async (is_granted: boolean) => {
      const result = await page.request.post(api + "/members/" + user.id + "/permissions/", {
        headers, data: { permission_codename: "view_costs", is_granted },
      });
      expect(result.ok(), await result.text()).toBeTruthy();
    };
    await allowCosts(true);
    const item = await page.request.post(items, {
      headers,
      data: {
        item_code: "COM-01", title: "Guarantee", section: "commercial", stage: "award",
        expiry_date: "2030-04-15", document_ref: "PRIVATE-123", status: "valid",
      },
    });
    expect(item.status(), await item.text()).toBe(201);
    await allowCosts(false);
    await page.goto(path);
    await page.getByTestId("subcontractor-tab-dossier").click();
    const card = page.getByTestId("dossier-item-COM-01");
    await expect(card).toContainText("2030-04-15");
    await expect(card).not.toContainText("PRIVATE-123");
    await page.getByTestId("dossier-edit-COM-01").click();
    await expect(page.locator("#dossier-doc-ref")).toBeDisabled();
    await expect(page.locator("#input-expiry_date")).toHaveValue("2030-04-15");
    await page.locator("#dossier-owner-unit").fill("Finance desk");
    await page.getByTestId("dossier-item-save").click();
    await expect(card).toContainText("Finance desk");
    await allowCosts(true);
    await page.reload();
    await page.getByTestId("subcontractor-tab-dossier").click();
    await expect(card).toContainText("PRIVATE-123");
    await expect(card).toContainText("2030-04-15");
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  });

  test("performance, financial summary, issuing and resolving a warning", async ({ page }) => {
    const base = await createProjectViaApi(page);
    const { access, user } = await getE2ECredentials(page);
    const headers = { Authorization: `Bearer ${access}` };
    const api = API_BASE + base;
    for (const permission_codename of ["view_subcontractor_evaluations", "view_costs"]) {
      const response = await page.request.post(api + "/members/" + user.id + "/permissions/", {
        headers, data: { permission_codename, is_granted: true },
      });
      expect(response.ok(), await response.text()).toBeTruthy();
    }
    const contract = await page.request.post(api + "/contracts/", {
      headers, data: { contract_number: "PERF-01", contract_type: "subcontract",
        counterparty: "سازه", original_amount: "50000000" },
    });
    expect(contract.status()).toBe(201);
    const sub = await page.request.post(api + "/subcontractors/", {
      headers, data: { company_name: "سازه", contract: (await contract.json()).id },
    });
    expect(sub.status()).toBe(201);
    await page.goto(base + "/subcontractors/" + (await sub.json()).id);
    const button = (name: string) => page.getByRole("button", { name, exact: true });
    await button("ثبت ارزیابی جدید").first().click();
    await button("ذخیره").click();
    await expect(page.getByRole("tabpanel").locator("tbody tr")).toHaveCount(1);
    await page.getByTestId("subcontractor-tab-financial").click();
    await expect(page.getByRole("tabpanel")).toContainText("صورت وضعیت ارسالی۰");
    await expect(page.getByRole("tabpanel")).toContainText("صورت وضعیتی ثبت نشده");
    await page.getByTestId("subcontractor-tab-warnings").click();
    await button("صدور اخطار").first().click();
    await expect(button("ثبت")).toBeDisabled();
    const reason = "نیاز به اصلاح شرایط ایمنی در محدوده کارگاه";
    await page.locator('[name="warning_reason"]').fill(reason);
    await button("ثبت").click();
    await expect(page.getByRole("tabpanel")).toContainText(reason);
    await button("ثبت رفع مشکل").click();
    await page.locator('[name="resolution_notes"]').fill("مورد بازرسی و اصلاح شد");
    await button("ثبت رفع مشکل").last().click();
    await expect(page.getByTestId("warning-resolved-date")).toBeVisible();
  });
});
