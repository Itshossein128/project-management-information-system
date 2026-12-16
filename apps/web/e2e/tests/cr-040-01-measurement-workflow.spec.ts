/**
 * CR-040-01 — Browser E2E acceptance tests (Spec 040, Workflow A2 + Technical Office RBAC + Real Offline)
 *
 * Test 1 (Online end-to-end):
 * 1. Civil engineer opens Buildings unit report, adds «کاشت میلگرد فونداسیون» (without approved
 *    measurement method) ONCE, sees «در انتظار تأیید روش اندازه‌گیری» + Technical Office next action,
 *    formally submits the unit report, reloads, and verifies pending state persists with row count 1.
 * 2. Civil engineer submits the consolidated Daily Report; Report Approver (with `approve_reports`,
 *    WITHOUT `approve_measurement`) attempts BOTH:
 *    - Unit report approval -> blocked (`400 measurement_not_approved`, row blocker visible), AND
 *    - Consolidated Daily Report approval (`[data-testid="report-approve-btn"]`) -> blocked
 *      (`400 measurement_not_approved`, status stays `submitted`, blockers banner visible).
 *    Also verifies Approver does NOT see the Measurement Approve button on `/progress`.
 * 3. Technical Office user (`technical_office` role: `edit_activities` + `approve_measurement`,
 *    WITHOUT `approve_reports`) configures and approves the measurement method via UI on `/progress`,
 *    and does NOT see the unit report Approve button.
 * 4. Report Approver returns to the SAME unit report (zero re-entry, still 1 row!), sees blockers
 *    cleared, approves the unit report, then navigates to the consolidated Daily Report, clicks
 *    `[data-testid="report-approve-btn"]`, and confirms it transitions to `approved` & locked (`200`).
 *
 * Test 2 (Real Offline Buildings workflow):
 * 1. Prepare project/WBS/activity/contractor and open Buildings draft online so catalogs hydrate.
 * 2. Go offline (`context.setOffline(true)`), add «کاشت میلگرد فونداسیون» (qty=15, no approved
 *    measurement) through the real UI form. Verify IndexedDB `offline_operations` + `local_snapshots`.
 * 3. Reopen the form while still offline (navigate away to previous day and back to target date)
 *    and verify local persistence of the queued row.
 * 4. Reconnect (`context.setOffline(false)`), observe real `POST /daily-reports/sync-operations/v2/`
 *    traffic (`200`, `outcome: "success"`), and confirm queue drains to `synced`.
 * 5. Toggle offline -> online again to prove retry/reconnect does NOT duplicate the row.
 * 6. Verify independently via API that strictly 1 row exists on the server with preserved data (`15`).
 * 7. Reload page online and verify pending measurement status & Technical Office next action persist.
 * 8. Submit unit report and verify Approver approval is blocked (`400 measurement_not_approved`)
 *    until Technical Office approves the measurement method.
 */

import { expect, test, type Page } from "@playwright/test";
import { E2E_USERS, getE2ECredentials, loginAs } from "../helpers/auth";
import { attachV2TrafficObserver, readQueueEvidence } from "../helpers/a8-02-offline-evidence";
import { createProjectViaApi, createRootWbs } from "../helpers/project";
import { markToursSeen } from "../helpers/tour";

const API_BASE = "http://127.0.0.1:8000/api";
const ONLINE_REPORT_DATE = "2026-05-10";
const OFFLINE_REPORT_DATE = "2026-05-15";

const TOUR_IDS = [
  "unit-report-buildings",
  "unit-report-activities",
  "unit-report-measurement-error",
  "project-progress",
  "project-measurement",
  "daily-report-view",
  "department-buildings",
  "business-department-buildings",
];

async function suppressTours(page: Page): Promise<void> {
  await markToursSeen(page, ...TOUR_IDS);
  await page.addInitScript(() => {
    const origGet = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      if (typeof key === "string" && key.startsWith("tour_seen_")) return "true";
      return origGet.call(this, key);
    };
  });
}

async function authHeaders(page: Page): Promise<Record<string, string>> {
  const access = await page.evaluate(() => localStorage.getItem("auth_access_token"));
  if (!access) throw new Error("authHeaders requires loginAs first");
  return {
    Authorization: `Bearer ${access}`,
    "Content-Type": "application/json",
  };
}

async function setupCr04001Project(page: Page) {
  await loginAs(page, E2E_USERS.admin);
  const projectBase = await createProjectViaApi(page);
  const projectId = projectBase.split("/").pop()!;
  const headers = await authHeaders(page);

  const wbsId = await createRootWbs(page, projectBase, {
    code: "1",
    name: "فونداسیون",
  });

  const actRes = await page.request.post(`${API_BASE}/v1/projects/${projectId}/activities/`, {
    headers,
    data: {
      wbs_id: wbsId,
      activity_code: "FND-RBR-01",
      activity_name: "کاشت میلگرد فونداسیون",
      status: "in_progress",
      planned_start: "2026-05-01",
      planned_finish: "2026-05-30",
      weight: "1.0",
    },
  });
  expect(actRes.ok(), await actRes.text()).toBeTruthy();
  const actData = (await actRes.json()) as { activity_id?: string; id?: string };
  const activityId = actData.activity_id ?? actData.id!;

  const contractorRes = await page.request.post(`${API_BASE}/v1/projects/${projectId}/stakeholders/`, {
    headers,
    data: { name: "پیمانکار ابنیه فونداسیون", role: "contractor" },
  });
  expect(contractorRes.ok(), await contractorRes.text()).toBeTruthy();

  const rolesRes = await page.request.get(`${API_BASE}/v1/roles/`, { headers });
  expect(rolesRes.ok()).toBeTruthy();
  const roles = (await rolesRes.json()) as Array<{ id: string; role_name: string }>;
  const techRole = roles.find((r) => r.role_name === "technical_office");
  const siteSupRole = roles.find((r) => r.role_name === "site_supervisor");
  expect(techRole, "technical_office system role must exist").toBeTruthy();
  expect(siteSupRole, "site_supervisor system role must exist").toBeTruthy();

  const techCreds = await getE2ECredentials(page, E2E_USERS.visitor);
  const approverCreds = await getE2ECredentials(page, E2E_USERS.approver);

  const addTech = await page.request.post(`${API_BASE}/v1/projects/${projectId}/members/`, {
    headers,
    data: { user_id: techCreds.user.id, role_ids: [techRole!.id] },
  });
  expect(addTech.ok(), await addTech.text()).toBeTruthy();

  const addApprover = await page.request.post(`${API_BASE}/v1/projects/${projectId}/members/`, {
    headers,
    data: { user_id: approverCreds.user.id, role_ids: [siteSupRole!.id] },
  });
  expect(addApprover.ok(), await addApprover.text()).toBeTruthy();

  for (const [codename, granted] of [
    ["approve_reports", true],
    ["view_dashboard", true],
    ["approve_measurement", false],
  ] as const) {
    const ovRes = await page.request.post(
      `${API_BASE}/v1/projects/${projectId}/members/${approverCreds.user.id}/permissions/`,
      { headers, data: { permission_codename: codename, is_granted: granted } },
    );
    expect(ovRes.ok(), `${codename}: ${await ovRes.text()}`).toBeTruthy();
  }

  return { projectBase, projectId, activityId, headers };
}

async function fillRebarRow(page: Page, activityId: string, quantity: string): Promise<void> {
  await expect(page.locator("#form-unitReportActivityRow")).toBeVisible({ timeout: 15_000 });
  await page.locator("#select-unitActivityWbs").click();
  await page.locator('[role="listbox"] [role="option"]').filter({ hasText: "فونداسیون" }).first().click();

  await page.locator("#select-unitActivityRef").click();
  await page.locator(`#option-unitActivityRef-${activityId}`).click();

  await page.locator("#select-unitActivityShift").click();
  await page.locator('[role="option"]').first().click();

  await page.locator("#select-unitActivityContractor").click();
  await page.locator('[role="listbox"] [role="option"]').filter({ hasText: "پیمانکار ابنیه فونداسیون" }).first().click();

  await page.locator("#input-unitActivityQuantity").fill(quantity);
}

async function fillAndSaveRebarRow(page: Page, activityId: string, quantity: string): Promise<void> {
  await fillRebarRow(page, activityId, quantity);
  await page.locator("#button-saveUnitActivityRow").click();
}

async function createRebarLocation(page: Page, projectId: string, headers: Record<string, string>) {
  let parent: string | null = null;
  for (const [location_type, code, name] of [
    ["parcel", "P10", "قطعه ۱۰"],
    ["block", "B32", "بلوک ۳۲"],
    ["floor", "F02", "طبقه ۲"],
    ["zone", "N1", "زون شمالی"],
  ]) {
    const response = await page.request.post(`${API_BASE}/v1/projects/${projectId}/execution-locations/`, {
      headers,
      data: { location_type, code, name, parent },
    });
    expect(response.status(), await response.text()).toBe(201);
    parent = ((await response.json()) as { id: string }).id;
  }
  return parent!;
}

test.describe("CR-040-01 — Civil Unit Report A2 Workflow, Consolidated Approval & Real Offline (Browser E2E)", () => {
  test.setTimeout(180_000);

  test("online: pending rebar row -> dual approval blocked (unit + consolidated) -> technical office approves -> both approvals succeed", async ({
    page,
  }) => {
    await suppressTours(page);
    const { projectBase, projectId, activityId, headers } = await setupCr04001Project(page);
    const locationId = await createRebarLocation(page, projectId, headers);
    async function readActivityProgress() {
      const progress = await page.request.get(
        `${API_BASE}/v1/projects/${projectId}/progress/activities/?as_of=${ONLINE_REPORT_DATE}`,
        { headers },
      );
      expect(progress.ok(), await progress.text()).toBeTruthy();
      const rows = (await progress.json()) as Array<{
        activity_id: string;
        actual_progress_pct: number;
        approved_progress_pct: number;
      }>;
      return rows.find((row) => row.activity_id === activityId);
    }

    // 1. Civil reporter opens Buildings unit report & saves «کاشت میلگرد فونداسیون» ONCE without approved measurement
    await page.goto(`${projectBase}/buildings?date=${ONLINE_REPORT_DATE}`);
    await expect(page.locator("#button-createUnitReportDraft")).toBeVisible({ timeout: 15_000 });
    await page.locator("#button-createUnitReportDraft").click();

    await fillRebarRow(page, activityId, "20");
    await page.locator("#select-unitActivityExecutionLocation").click();
    await page.locator("#select-unitActivityExecutionLocation-search").fill("N1");
    await page.getByRole("option", { name: /زون شمالی/ }).click();
    await page.locator("#select-unitActivityUnit").click();
    await page.getByRole("option", { name: /^عدد(?: \(.*\))?$/ }).click();
    await page.locator("#button-saveUnitActivityRow").click();

    // Row MUST save once with pending measurement readiness & Technical Office next action
    await expect(page.getByTestId("unit-activity-row")).toHaveCount(1, { timeout: 15_000 });
    await expect(
      page.locator('[data-testid="unit-activity-measurement-readiness"][data-readiness-status="pending_measurement_approval"]'),
    ).toBeVisible();
    await expect(page.getByTestId("unit-activity-next-action")).toContainText("دفتر فنی");
    await expect(page.getByTestId("unit-activity-row")).toContainText("زون شمالی");
    await page.getByTestId("unit-activity-row").getByRole("button", { name: "ویرایش", exact: true }).click();
    await expect(page.locator("#select-unitActivityExecutionLocation")).toContainText("زون شمالی");
    await page.locator("#button-saveUnitActivityRow").click();
    await expect(page.getByTestId("unit-activity-row")).toHaveCount(1);

    // Formal Submit succeeds
    await page.locator("#button-submitUnitReport").click();
    await expect(page.locator("#button-submitUnitReport")).toBeHidden({ timeout: 15_000 });

    // Reload page: pending status & banner persist and row count stays 1
    await page.reload({ waitUntil: "networkidle" });
    await expect(page.getByTestId("unit-activity-row")).toHaveCount(1, { timeout: 15_000 });
    await expect(
      page.locator('[data-testid="unit-activity-measurement-readiness"][data-readiness-status="pending_measurement_approval"]'),
    ).toBeVisible();
    await expect(page.getByTestId("unit-report-pending-measurement-banner")).toContainText("کاشت میلگرد فونداسیون");

    // Locate consolidated Daily Report created by unit report submission and submit it via UI
    const listDrBefore = await page.request.get(`${API_BASE}/v1/projects/${projectId}/daily-reports/`, {
      headers,
    });
    expect(listDrBefore.ok()).toBeTruthy();
    const drBodyBefore = (await listDrBefore.json()) as
      | { results?: Array<{ id?: string; report_id?: string; report_date: string }> }
      | Array<{ id?: string; report_id?: string; report_date: string }>;
    const drItemsBefore = Array.isArray(drBodyBefore) ? drBodyBefore : drBodyBefore.results ?? [];
    const targetDr = drItemsBefore.find((d) => d.report_date === ONLINE_REPORT_DATE) ?? drItemsBefore[0]!;
    const drId = targetDr.report_id ?? targetDr.id!;
    expect(drId).toBeTruthy();

    await page.goto(`${projectBase}/daily-reports/${drId}/view`);
    await expect(page.getByTestId("daily-report-summary-view")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("daily-report-measurement-blockers-banner")).toContainText("کاشت میلگرد فونداسیون");
    await expect(page.getByTestId("report-submit-btn")).toBeVisible({ timeout: 15_000 });
    const drSubmitWait = page.waitForResponse(
      (res) => res.url().includes(`/daily-reports/${drId}/submit/`) && res.request().method() === "POST",
    );
    await page.getByTestId("report-submit-btn").click();
    expect((await drSubmitWait).status()).toBe(200);

    // 2. Report Approver (approve_reports=true, approve_measurement=false) tries BOTH approval gates -> BOTH BLOCKED!
    await loginAs(page, E2E_USERS.approver);

    // 2a. Unit report approval blocked
    await page.goto(`${projectBase}/buildings?date=${ONLINE_REPORT_DATE}`);
    await expect(page.locator("#button-approveUnitReport")).toBeVisible({ timeout: 15_000 });
    const unitApproveBlockedWait = page.waitForResponse(
      (res) => res.url().includes("/units/buildings/daily-reports/") && res.url().endsWith("/approve/") && res.request().method() === "POST",
    );
    await page.locator("#button-approveUnitReport").click();
    const unitApproveBlockedRes = await unitApproveBlockedWait;
    expect(unitApproveBlockedRes.status()).toBe(400);
    const unitBlockedPayload = (await unitApproveBlockedRes.json()) as { error?: { code?: string } };
    expect(unitBlockedPayload.error?.code).toBe("measurement_not_approved");

    await expect(
      page.locator('[data-testid="unit-report-action-error"][data-error-code="measurement_not_approved"]'),
    ).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("unit-report-approval-blockers")).toContainText("کاشت میلگرد فونداسیون");

    // 2b. Consolidated Daily Report approval via UI (`[data-testid="report-approve-btn"]`) ALSO BLOCKED!
    await page.goto(`${projectBase}/daily-reports/${drId}/view`);
    await expect(page.getByTestId("daily-report-summary-view")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("daily-report-measurement-blockers-banner")).toContainText("کاشت میلگرد فونداسیون");
    await expect(page.getByTestId("report-approve-btn")).toBeVisible({ timeout: 15_000 });

    const drApproveBlockedWait = page.waitForResponse(
      (res) => res.url().includes(`/daily-reports/${drId}/approve/`) && res.request().method() === "POST",
    );
    await page.getByTestId("report-approve-btn").click();
    const drApproveBlockedRes = await drApproveBlockedWait;
    expect(drApproveBlockedRes.status()).toBe(400);
    const drBlockedPayload = (await drApproveBlockedRes.json()) as { error?: { code?: string } };
    expect(drBlockedPayload.error?.code).toBe("measurement_not_approved");
    // Consolidated report remains in submitted status (approve button still visible, not locked)
    await expect(page.getByTestId("report-approve-btn")).toBeVisible();

    // Approver without approve_measurement MUST NOT see MeasurementEditor approve button on /progress
    await page.goto(`${projectBase}/progress`);
    await expect(page.getByTestId("measurement-approve-btn")).toHaveCount(0);

    // 3. Technical Office (`technical_office`: edit_activities + approve_measurement, NO approve_reports)
    await loginAs(page, E2E_USERS.visitor);
    await page.goto(`${projectBase}/buildings?date=${ONLINE_REPORT_DATE}`);

    const measurementLoaded = page.waitForResponse(
      (res) =>
        res.url().includes(`/activities/${activityId}/measurement/`) &&
        res.request().method() === "GET" &&
        res.status() === 200,
    );
    await page.getByTestId("unit-activity-open-measurement").click();
    await measurementLoaded;
    expect(new URL(page.url()).searchParams.get("measurement_activity")).toBe(activityId);
    await expect(page.getByTestId("measurement-focused-activity")).toHaveText("FND-RBR-01 — کاشت میلگرد فونداسیون");
    await page.locator('[data-tour="measurement-total-qty"] input').fill("100");
    await page.locator('[data-tour="measurement-unit"] button[role="combobox"]').click();
    await page.getByRole("option", { name: /^عدد(?: \(.*\))?$/ }).click();
    await expect(page.getByTestId("measurement-approve-btn")).toBeVisible();
    const approveDone = page.waitForResponse(
      (res) =>
        res.url().includes(`/activities/${activityId}/measurement/approve/`) &&
        res.request().method() === "POST",
    );
    await page.getByTestId("measurement-approve-btn").click();
    const approveRes = await approveDone;
    expect(approveRes.status(), await approveRes.text()).toBe(200);
    await expect(page.getByTestId("measurement-status")).toContainText(/تأیید شده|تأییدشده|approved/i, {
      timeout: 15_000,
    });

    // Technical Office alone MUST NOT see unit report approve button
    await page.getByRole("link", { name: "بازگشت به گزارش", exact: true }).click();
    await expect(page).toHaveURL(`${projectBase}/buildings?date=${ONLINE_REPORT_DATE}`);
    await expect(page.getByTestId("unit-activity-row")).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByTestId("unit-activity-row")).toContainText("زون شمالی");
    await expect(page.locator("#button-approveUnitReport")).toHaveCount(0);

    // 4. Report Approver returns to SAME unit report (no re-entry, still 1 row!), pending banner gone, approves!
    await loginAs(page, E2E_USERS.approver);
    await page.goto(`${projectBase}/buildings?date=${ONLINE_REPORT_DATE}`);
    await expect(page.getByTestId("unit-activity-row")).toHaveCount(1, { timeout: 15_000 });
    await expect(page.getByTestId("unit-report-pending-measurement-banner")).toHaveCount(0);
    await page.locator("#button-approveUnitReport").click();
    await expect(page.locator("#button-approveUnitReport")).toBeHidden({ timeout: 15_000 });
    expect(await readActivityProgress()).toMatchObject({ actual_progress_pct: 0, approved_progress_pct: 0 });

    // 5. Consolidated Daily Report approval via UI (`[data-testid="report-approve-btn"]`) NOW SUCCEEDS!
    await page.goto(`${projectBase}/daily-reports/${drId}/view`);
    await expect(page.getByTestId("daily-report-summary-view")).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId("daily-report-measurement-blockers-banner")).toHaveCount(0);
    await expect(page.getByTestId("summary-activities")).toContainText("کاشت میلگرد فونداسیون");
    await expect(page.getByTestId("report-approve-btn")).toBeVisible({ timeout: 15_000 });

    const drApproveSuccessWait = page.waitForResponse(
      (res) => res.url().includes(`/daily-reports/${drId}/approve/`) && res.request().method() === "POST",
    );
    await page.getByTestId("report-approve-btn").click();
    const drApproveSuccessRes = await drApproveSuccessWait;
    expect(drApproveSuccessRes.status(), await drApproveSuccessRes.text()).toBe(200);
    await expect(page.getByTestId("report-approve-btn")).toBeHidden({ timeout: 15_000 });
    await expect(page.getByTestId("report-status-badge")).toContainText(/تأیید شده|تأییدشده|approved/i, {
      timeout: 15_000,
    });
    await expect.poll(readActivityProgress, { timeout: 45_000 }).toMatchObject({
      actual_progress_pct: 20,
      approved_progress_pct: 0,
    });

    // Independent server check: unit report still has strictly 1 row & consolidated report is approved
    const approverHdrs = await authHeaders(page);
    const drFinalRes = await page.request.get(`${API_BASE}/v1/projects/${projectId}/daily-reports/${drId}/`, {
      headers: approverHdrs,
    });
    expect(drFinalRes.ok()).toBeTruthy();
    expect(((await drFinalRes.json()) as { status: string }).status).toBe("approved");

    const curUnit = await (
      await page.request.get(
        `${API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/current/?date=${ONLINE_REPORT_DATE}`,
        { headers: approverHdrs },
      )
    ).json();
    const rowsCheck = await page.request.get(
      `${API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/${curUnit.id}/activities/`,
      { headers: approverHdrs },
    );
    expect(rowsCheck.ok()).toBeTruthy();
    const rowsJson = (await rowsCheck.json()) as Array<{ execution_location_ref: string; quantity: string }>;
    expect(rowsJson).toHaveLength(1);
    expect(rowsJson[0]).toMatchObject({ execution_location_ref: locationId });
    expect(Number(rowsJson[0]?.quantity)).toBe(20);
  });

  test("shared catalogue: a new unit can be selected in both forms and retired centrally", async ({ page }) => {
    await suppressTours(page);
    const { projectBase, activityId, headers } = await setupCr04001Project(page);
    const name = `واحد آزمون ${Date.now()}`;
    const settings = "/settings/org-refs#measurement-units";
    await page.goto(settings);
    await page.getByTestId("measure-name").fill(name);
    const created = page.waitForResponse((response) =>
      response.url().endsWith("/measurement-units/") && response.request().method() === "POST",
    );
    await page.getByTestId("measure-create-btn").click();
    const response = await created;
    expect(response.status(), await response.text()).toBe(201);
    const { id } = (await response.json()) as { id: string };
    const availability = `${API_BASE}/v1/measurement-units/${id}/availability/`;
    const reportUrl = `${projectBase}/buildings?date=${ONLINE_REPORT_DATE}`;
    const editorUrl = `${projectBase}/progress?measurement_activity=${activityId}`;
    try {
      await page.goto(reportUrl);
      await page.locator("#button-createUnitReportDraft").click();
      await page.locator("#select-unitActivityUnit").click();
      await page.getByRole("option", { name, exact: true }).click();
      await expect(page.locator("#select-unitActivityUnit")).toContainText(name);

      await page.goto(editorUrl);
      await page.locator('[data-tour="measurement-unit"] button[role="combobox"]').click();
      await page.getByRole("option", { name, exact: true }).click();
      await expect(page.locator('[data-tour="measurement-unit"] button[role="combobox"]')).toContainText(name);

      await page.goto(settings);
      const retired = page.waitForResponse(
        (res) => new URL(res.url()).pathname === new URL(availability).pathname &&
          res.request().method() === "PATCH",
      );
      await page.getByRole("listitem").filter({ hasText: name }).getByRole("button", { name: "غیرفعال کردن" }).click();
      expect((await retired).ok()).toBeTruthy();

      await page.goto(reportUrl);
      await page.locator("#select-unitActivityUnit").click();
      await expect(page.getByRole("option", { name: /^عدد(?: \(.*\))?$/ })).toBeVisible();
      await expect(page.getByRole("option", { name, exact: true })).toHaveCount(0);

      await page.goto(editorUrl);
      await page.locator('[data-tour="measurement-unit"] button[role="combobox"]').click();
      await expect(page.getByRole("option", { name: /^عدد(?: \(.*\))?$/ })).toBeVisible();
      await expect(page.getByRole("option", { name, exact: true })).toHaveCount(0);
    } finally {
      await page.request.patch(availability, { headers, data: { is_active: false } });
    }
  });

  test("offline: buildings pending row persists locally -> syncs via v2 on reconnect -> single server row -> submit -> approval blocked", async ({
    page,
    context,
  }) => {
    page.setDefaultTimeout(20_000);
    await suppressTours(page);
    const { projectBase, projectId, activityId, headers } = await setupCr04001Project(page);
    const traffic = attachV2TrafficObserver(page);

    try {
      // 1. Prepare Buildings draft & hydrate WBS/activity/contractor catalogs while ONLINE
      await page.goto(`${projectBase}/buildings?date=${OFFLINE_REPORT_DATE}`);
      await expect(page.locator("#button-createUnitReportDraft")).toBeVisible({ timeout: 15_000 });
      await page.locator("#button-createUnitReportDraft").click();
      await expect(page.locator("#form-unitReportActivityRow")).toBeVisible({ timeout: 15_000 });

      // Ensure catalogs (WBS, activity, contractor) and offlineDB module are loaded before disconnecting
      await page.locator("#select-unitActivityWbs").click();
      await expect(page.locator('[role="listbox"] [role="option"]').filter({ hasText: "فونداسیون" }).first()).toBeVisible({ timeout: 10_000 });
      await page.keyboard.press("Escape");

      await page.locator("#select-unitActivityContractor").click();
      await expect(
        page.locator('[role="listbox"] [role="option"]').filter({ hasText: "پیمانکار ابنیه فونداسیون" }).first(),
      ).toBeVisible({ timeout: 10_000 });
      await page.keyboard.press("Escape");

      const currentReportBefore = (await (
        await page.request.get(
          `${API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/current/?date=${OFFLINE_REPORT_DATE}`,
          { headers },
        )
      ).json()) as { id: string };
      expect(currentReportBefore.id).toBeTruthy();

      await page.evaluate(async () => {
        await import("/src/app/lib/offlineDB.ts");
      });

      // 2. Disconnect network and save «کاشت میلگرد فونداسیون» (qty=15) WITHOUT approved measurement
      await context.setOffline(true);
      await expect(page.getByTestId("offline-indicator")).toBeVisible({ timeout: 10_000 });

      await fillAndSaveRebarRow(page, activityId, "15");

      // Verify row renders immediately from offline queue & IndexedDB stores the pending operation + local snapshot
      await expect(page.getByTestId("unit-activity-row")).toHaveCount(1, { timeout: 15_000 });
      await expect(page.getByTestId("unit-activity-row").first()).toContainText("کاشت میلگرد فونداسیون");

      await expect
        .poll(async () => {
          const ops = await readQueueEvidence(page);
          return ops.filter(
            (op) => op.target_type === "activities" && op.operation_kind === "create" && op.status === "pending",
          ).length;
        }, { timeout: 15_000 })
        .toBe(1);

      const queueOffline = await readQueueEvidence(page);
      const pendingOp = queueOffline.find(
        (op) => op.target_type === "activities" && op.operation_kind === "create" && op.status === "pending",
      )!;
      expect(pendingOp.operation_id).toBeTruthy();
      expect(pendingOp.client_id).toBeTruthy();

      // Verify durable IndexedDB local_snapshots storage for the queued Buildings row
      const localSnapshotInfo = await page.evaluate(async (repId: string) => {
        const mod = await import("/src/app/lib/offlineDB.ts");
        const snap = await mod.getLocalSnapshot(repId);
        const overlayActivities = (snap?.overlay_rows?.activities ?? []) as Array<{
          activity_ref?: string;
          quantity?: string | number;
          client_id?: string;
        }>;
        return {
          exists: Boolean(snap),
          unit: snap?.unit ?? null,
          reportDate: snap?.report_date ?? null,
          overlayCount: overlayActivities.length,
          firstQty: overlayActivities[0]?.quantity ?? null,
          firstActivityRef: overlayActivities[0]?.activity_ref ?? null,
        };
      }, currentReportBefore.id);
      expect(localSnapshotInfo.exists).toBe(true);
      expect(localSnapshotInfo.unit).toBe("buildings");
      expect(localSnapshotInfo.reportDate).toBe(OFFLINE_REPORT_DATE);
      expect(localSnapshotInfo.overlayCount).toBe(1);
      expect(Number(localSnapshotInfo.firstQty)).toBe(15);
      expect(localSnapshotInfo.firstActivityRef).toBe(activityId);

      // 3. Reopen activities form while STILL offline: unmount via labor tab & remount activities tab from IndexedDB
      await page.getByTestId("unit-section-tab-labor").click();
      await expect(page.locator("#form-unitReportActivityRow")).toHaveCount(0, { timeout: 10_000 });
      await expect(page.getByTestId("unit-activity-row")).toHaveCount(0, { timeout: 10_000 });
      await page.getByTestId("unit-section-tab-activities").click();

      // After reopening activities form while still offline, local IndexedDB row MUST persist!
      await expect(page.locator("#form-unitReportActivityRow")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("unit-activity-row")).toHaveCount(1, { timeout: 15_000 });
      await expect(page.getByTestId("unit-activity-row").first()).toContainText("کاشت میلگرد فونداسیون");

      // 4. Reconnect network and observe REAL `/daily-reports/sync-operations/v2/` sync
      await context.setOffline(false);

      await expect
        .poll(
          async () => {
            const ops = await readQueueEvidence(page);
            return ops.filter((op) => op.status === "pending" || op.status === "syncing").length;
          },
          { timeout: 60_000 },
        )
        .toBe(0);

      // Verify v2 sync API actually processed our operation_id with outcome === "success"
      await expect
        .poll(() => {
          return traffic.entries.some(
            (entry) =>
              entry.status === 200 &&
              entry.responseResults.some(
                (r) => r.operation_id === pendingOp.operation_id && r.outcome === "success",
              ),
          );
        }, { timeout: 15_000 })
        .toBe(true);

      const queueAfterSync = await readQueueEvidence(page);
      const syncedRow = queueAfterSync.find((op) => op.operation_id === pendingOp.operation_id);
      expect(syncedRow?.status).toBe("synced");

      // 5. Reconnect / retry check: toggling offline -> online again MUST NOT create a duplicate row
      await context.setOffline(true);
      await page.waitForTimeout(400);
      await context.setOffline(false);
      await page.waitForTimeout(1_000);

      // 6. Independent server API verification: strictly 1 row with preserved data & pending readiness
      const serverRowsRes = await page.request.get(
        `${API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/${currentReportBefore.id}/activities/`,
        { headers },
      );
      expect(serverRowsRes.ok()).toBeTruthy();
      const serverRows = (await serverRowsRes.json()) as Array<{
        id: string;
        activity_ref: string;
        quantity: string | number;
        measurement_readiness_status: string;
        next_action: string;
      }>;
      expect(serverRows).toHaveLength(1);
      expect(serverRows[0]!.activity_ref).toBe(activityId);
      expect(Number(serverRows[0]!.quantity)).toBe(15);
      expect(serverRows[0]!.measurement_readiness_status).toBe("pending_measurement_approval");
      expect(serverRows[0]!.next_action).toContain("دفتر فنی");

      // 7. Online reload: row count stays 1, pending measurement status & Technical Office next action visible
      await page.reload({ waitUntil: "networkidle" });
      await expect(page.getByTestId("unit-activity-row")).toHaveCount(1, { timeout: 15_000 });
      await expect(
        page.locator('[data-testid="unit-activity-measurement-readiness"][data-readiness-status="pending_measurement_approval"]'),
      ).toBeVisible();
      await expect(page.getByTestId("unit-activity-next-action")).toContainText("دفتر فنی");

      // 8. Submit report and verify Approver approval is REJECTED until Technical Office approves measurement
      await page.locator("#button-submitUnitReport").click();
      await expect(page.locator("#button-submitUnitReport")).toBeHidden({ timeout: 15_000 });

      await loginAs(page, E2E_USERS.approver);
      await page.goto(`${projectBase}/buildings?date=${OFFLINE_REPORT_DATE}`);
      await expect(page.locator("#button-approveUnitReport")).toBeVisible({ timeout: 15_000 });

      const offlineBlockedApproveWait = page.waitForResponse(
        (res) =>
          res.url().includes(`/units/buildings/daily-reports/${currentReportBefore.id}/approve/`) &&
          res.request().method() === "POST",
      );
      await page.locator("#button-approveUnitReport").click();
      const offlineBlockedRes = await offlineBlockedApproveWait;
      expect(offlineBlockedRes.status()).toBe(400);
      const offlineBlockedBody = (await offlineBlockedRes.json()) as { error?: { code?: string } };
      expect(offlineBlockedBody.error?.code).toBe("measurement_not_approved");

      await expect(
        page.locator('[data-testid="unit-report-action-error"][data-error-code="measurement_not_approved"]'),
      ).toBeVisible({ timeout: 15_000 });
      await expect(page.getByTestId("unit-report-approval-blockers")).toContainText("کاشت میلگرد فونداسیون");
    } finally {
      await context.setOffline(false).catch(() => {});
      traffic.dispose();
    }
  });
});
