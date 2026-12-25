import { expect, test, type Page } from "@playwright/test";
import { getE2ECredentials, loginAs } from "../helpers/auth";
import { createProjectViaApi, createRootWbs } from "../helpers/project";
import { markToursSeen } from "../helpers/tour";

async function openDraft(page: Page) {
  await markToursSeen(page, "unit-report-buildings", "unit-report-activities", "department-buildings", "business-department-buildings", "unit-report-measurement-error", "daily-report-view");
  await loginAs(page);
  const base = await createProjectViaApi(page);
  const api = "http://127.0.0.1:8000/api/v1" + base;
  const headers = { Authorization: "Bearer " + (await getE2ECredentials(page)).access };
  const wbs_id = await createRootWbs(page, base, { code: "1", name: "فونداسیون" });
  const activity = await page.request.post(api + "/activities/", {
    headers, data: { wbs_id, activity_code: "FOUND", activity_name: "اجرای فونداسیون",
      status: "in_progress", planned_start: "2026-05-01", planned_finish: "2026-05-30", weight: "1.0" },
  });
  expect(activity.ok(), await activity.text()).toBeTruthy();
  const contractor = await page.request.post(api + "/stakeholders/", {
    headers, data: { name: "پیمانکار بتن", role: "contractor" },
  });
  expect(contractor.ok(), await contractor.text()).toBeTruthy();
  await page.goto(base + "/buildings?date=2026-05-10");
  await page.locator("#button-createUnitReportDraft").click();
  await expect(page.locator("#form-unitReportActivityRow")).toBeVisible();
  return { api, headers, base };
}

test.setTimeout(90000);
test("manual location survives catalog management and later parcel assignment", async ({ page }) => {
  await openDraft(page);
  await expect(page.locator("#input-unitActivityShiftHours")).toHaveCount(0);
  await page.locator("#select-unitActivityWbs").click();
  await page.getByRole("option", { name: /فونداسیون/ }).first().click();
  await page.locator("#select-unitActivityRef").click();
  await page.getByRole("option", { name: /اجرای فونداسیون/ }).first().click();
  await page.locator("#select-unitActivityContractor").click();
  await page.getByRole("option", { name: /پیمانکار بتن/ }).first().click();
  await page.locator("#input-unitActivityQuantity").fill("14");
  const detail = page.locator("#input-unitActivityLocationDetail");
  const text = "قطعه ۱۰، دیوار آشپزخانه";
  await detail.fill(text);
  const picker = page.locator("#select-unitActivityExecutionLocation");
  await picker.click();
  const popup = page.waitForEvent("popup");
  await page.getByTestId("execution-location-empty-define-link").click();
  const catalog = await popup;
  await expect(catalog.getByTestId("add-root-location-btn")).toBeVisible();
  await catalog.getByTestId("add-root-location-btn").click();
  await expect(catalog.locator("#input-locationCode")).not.toHaveAttribute("required", "");
  await catalog.locator("#input-locationName").fill("قطعه ۱۰");
  await catalog.getByRole("button", { name: "ذخیره موقعیت" }).click();
  await expect(catalog.getByTestId("execution-location-row-P10")).toBeVisible();
  await catalog.close();
  await page.bringToFront();
  await expect(detail).toHaveValue(text);
  await expect(page.locator("#input-unitActivityQuantity")).toHaveValue("14");
  await picker.click();
  await expect(page.getByRole("option", { name: /قطعه ۱۰/ })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.locator("#button-saveUnitActivityRow").click();
  const row = page.getByTestId("unit-activity-row");
  await expect(row).toContainText(text);
  await page.reload();
  await row.getByRole("button", { name: "ویرایش", exact: true }).click();
  await expect(detail).toHaveValue(text);
  await picker.click();
  await page.getByRole("option", { name: /قطعه ۱۰/ }).click();
  await page.locator("#button-saveUnitActivityRow").click();
  await expect(row.getByRole("button", { name: "ویرایش", exact: true })).toBeVisible();
  await page.reload();
  await row.getByRole("button", { name: "ویرایش", exact: true }).click();
  await expect(picker).toContainText("قطعه ۱۰");
  await expect(detail).toHaveValue(text);
  await page.locator("#button-saveUnitActivityRow").click();
  await page.locator("#button-submitUnitReport").click();
  await expect(page.locator("#button-approveUnitReport")).toBeVisible();
  await expect(page.getByTestId("unit-independent-approval")).toHaveCount(0);
  // A manager can act, but still needs an approved measurement method for a linked activity.
  const blocked = page.waitForResponse(r => r.url().endsWith("/approve/") && r.request().method() === "POST");
  await page.locator("#button-approveUnitReport").click();
  const response = await blocked;
  expect(response.status()).toBe(400);
  expect((await response.json()).error.code).toBe("measurement_not_approved");
});

test("project manager approves their own unit and consolidated daily reports", async ({ page }) => {
  const { api, headers, base } = await openDraft(page);
  const unitApi = api + "/units/buildings/daily-reports/";
  const current = await page.request.get(unitApi + "current/?date=2026-05-10", { headers });
  expect(current.ok(), await current.text()).toBeTruthy();
  const { id } = await current.json();
  const unitUrl = unitApi + id + "/";
  const updated = await page.request.patch(unitUrl, {
    headers,
    data: { activities: [{
      row_number: 1, shift: "shift_1", activity_description: "تجهیز کارگاه",
      quantity: "1", unit: "m2", worker_count: 2,
    }] },
  });
  expect(updated.ok(), await updated.text()).toBeTruthy();
  await page.reload();
  await expect(page.getByTestId("unit-activity-row")).toContainText("تجهیز کارگاه");
  await page.locator("#button-submitUnitReport").click();
  const approve = page.locator("#button-approveUnitReport");
  await expect(approve).toBeVisible();
  await expect(page.getByTestId("unit-independent-approval")).toHaveCount(0);
  await page.reload();
  const approved = page.waitForResponse(r => r.url() === unitUrl + "approve/" && r.request().method() === "POST");
  await approve.click();
  const result = await approved;
  expect(result.status(), await result.text()).toBe(200);
  const unit = await result.json();
  expect(unit.status).toBe("approved");
  expect(unit.audit.approved_by.id).toBe(unit.audit.prepared_by.id);
  expect(unit.audit.approved_by.id).toBe(unit.audit.submitted_by.id);
  await expect(approve).toBeHidden();

  const reports = await page.request.get(api + "/daily-reports/", { headers });
  const body = await reports.json();
  const summaries = Array.isArray(body) ? body : body.results;
  expect(summaries).toHaveLength(1);
  const dailyId = summaries[0].report_id ?? summaries[0].id;
  await page.goto(base + "/daily-reports/" + dailyId + "/view");
  await page.getByTestId("report-submit-btn").click();
  const dailyUrl = api + "/daily-reports/" + dailyId + "/";
  const dailyApproved = page.waitForResponse(r => r.url() === dailyUrl + "approve/" && r.request().method() === "POST");
  await page.getByTestId("report-approve-btn").click();
  const dailyResult = await dailyApproved;
  expect(dailyResult.status(), await dailyResult.text()).toBe(200);
  await page.reload();
  await expect(page.getByTestId("report-status-badge")).toContainText(/تأیید شده|تأییدشده|approved/i);
  await expect(page.getByTestId("report-approve-btn")).toHaveCount(0);
  const persisted = await page.request.get(dailyUrl, { headers });
  expect((await persisted.json()).status).toBe("approved");
});

test("photo can be attached before adding an activity", async ({ page }) => {
  const { headers } = await openDraft(page);
  const form = page.getByTestId("unit-activity-attachment-form");
  await expect(form).toBeVisible();
  const input = form.locator('input[type="file"]');
  const buffer = await page.screenshot();
  await input.setInputFiles({ name: "photo.png", mimeType: "image/png", buffer });
  await page.route("**/attachments/", route => route.fulfill({
    status: 503,
    json: { error: { code: "attachment_storage_unavailable" } },
  }), { times: 1 });
  await form.locator('button[type="submit"]').click();
  await expect(form.getByRole("status")).toContainText("دوباره بارگذاری کنید");
  await expect(input).toHaveValue(/photo\.png$/);
  const uploaded = page.waitForResponse(r => r.url().endsWith("/attachments/") && r.request().method() === "POST");
  await form.locator('button[type="submit"]').click();
  const response = await uploaded;
  expect(response.status(), await response.text()).toBe(201);
  const saved = await response.json();
  expect(saved.row_kind).toBe("report");
  const download = await page.request.get(response.url() + saved.id + "/download/", { headers });
  expect(download.ok(), await download.text()).toBeTruthy();
  const file = await page.request.get((await download.json()).download_url);
  expect(file.ok()).toBeTruthy();
  expect((await file.body()).equals(buffer)).toBe(true);
  await expect(input).toHaveValue("");
  await expect(form.getByRole("status")).toContainText("ثبت شد");
});

test("builds a coded unit and editable rooms without requiring manual codes", async ({ page }) => {
  await loginAs(page);
  const base = await createProjectViaApi(page);
  await page.goto(base + "/execution-locations");
  await page.getByTestId("add-root-location-btn").click();
  const create = async (name: string, code: string) => {
    await expect(page.locator("#input-locationCode")).toHaveValue("");
    await expect(page.getByText(/محور.*آکس|تراز ارتفاعی|ترتیب نمایش/)).toHaveCount(0);
    await page.locator("#input-locationName").fill(name);
    await page.getByRole("button", { name: "ذخیره موقعیت" }).click();
    const row = page.getByTestId("execution-location-row-" + code);
    await expect(row).toContainText(name);
    return row;
  };
  for (const [name, code] of [["قطعه ۸", "P8"], ["بلوک ۳", "B3"], ["طبقه ۲", "F2"]]) {
    const row = await create(name, code);
    await row.getByRole("button", { name: "افزودن زیرموقعیت" }).click();
  }
  await create("واحد ۴", "U4");
  await page.getByTestId("quick-add-spaces-btn-U4").click();
  const dialog = page.getByRole("dialog");
  await expect(dialog.getByRole("checkbox")).toHaveCount(6);
  await dialog.getByLabel("عنوان فضای 1").fill("دیوار آشپزخانه");
  await dialog.getByRole("checkbox", { name: "تراس" }).uncheck();
  await dialog.getByRole("button", { name: "افزودن فضای دلخواه" }).click();
  await dialog.getByLabel("عنوان فضای 7").fill("انباری");
  await dialog.getByRole("button", { name: "ایجاد فضاهای انتخاب‌شده" }).click();
  await expect(dialog).toBeHidden({ timeout: 15000 });
  await page.reload();
  for (const name of ["دیوار آشپزخانه", "خواب ۱", "خواب ۲", "سرویس بهداشتی", "حمام", "انباری"]) {
    await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
  }
  await expect(page.getByText("تراس", { exact: true })).toHaveCount(0);
});
