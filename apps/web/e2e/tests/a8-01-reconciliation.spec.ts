import { test, expect as baseExpect } from "@playwright/test";
import {
  A8_01_FIXTURE,
  A801_API_BASE,
  addUnitActivityViaApi,
  cleanupA801TestDates,
  getA8UserAuth,
  loginAsA8User,
  openAndRebuildDailyReportViaApi,
  openUnitReportViaApi,
  suppressA801Tours,
} from "../fixtures/a8-01-reconciliation";

const expect = baseExpect.configure({ timeout: 45_000 });

test.describe("A.8.01 Unit-to-Daily-to-Progress Reconciliation (US1 — SC-001, SC-002, SC-005)", () => {
  test.setTimeout(240_000);

  test("US1.1/US1.2/US1.4: drill-down links, 72.5% <-> 75% via card & settings, reload persistence, FA/EN & Jalali/Gregorian date resolution", async ({
    page,
    request,
  }) => {
    const { projectId, reportDate, reportDateJalali, dailyReportId, unitCivilId, unitMechId } =
      A8_01_FIXTURE;
    const controllerAuth = await getA8UserAuth(request, "controller");

    await suppressA801Tours(page);

    await loginAsA8User(page, "controller");

    try {
      // 1. Open progress page with canonical Gregorian report date
      await page.goto(`/projects/${projectId}/progress?as_of=${reportDate}`);
      const card = page.getByTestId("progress-reconciliation-card");
      const value = card.getByTestId("reconciled-progress-value");
      await expect(card).toBeVisible();
      await expect(value).toHaveAttribute("data-value", "72.5");
      await expect(card.getByTestId("reconciliation-weight-origin")).toContainText(/40|۴۰/);
      await expect(card.getByTestId("reconciliation-weight-origin")).toContainText(/60|۶۰/);

      // 2. Drill down into ACT-A8-A and ACT-A8-B via keyboard Enter, verify distinct daily vs unit statuses & deep links
      const expectedUnits: Record<string, { unit: string; sourceId: string }> = {
        "ACT-A8-A": { unit: "buildings", sourceId: unitCivilId },
        "ACT-A8-B": { unit: "mechanical", sourceId: unitMechId },
      };

      for (const [code, meta] of Object.entries(expectedUnits)) {
        const details = card.locator("details").filter({ hasText: code });
        const summary = details.locator("summary");
        await summary.focus();
        await summary.press("Enter");
        await expect(details.getByTestId("reconciliation-daily-status")).toBeVisible();
        await expect(details.getByTestId("reconciliation-unit-status")).toBeVisible();
        await expect(details.getByTestId("reconciliation-daily-report-link")).toHaveAttribute(
          "href",
          `/projects/${projectId}/daily-reports/${dailyReportId}/view`,
        );
        await expect(details.getByTestId("reconciliation-unit-source-link")).toHaveAttribute(
          "href",
          `/projects/${projectId}/${meta.unit}?date=${reportDate}&reportVersion=${meta.sourceId}`,
        );
      }

      // 3. Follow daily report link and return
      const actADetails = card.locator("details").filter({ hasText: "ACT-A8-A" });
      await actADetails.getByTestId("reconciliation-daily-report-link").click();
      await expect(page).toHaveURL(new RegExp(`/projects/${projectId}/daily-reports/${dailyReportId}/view`));
      await page.goBack();
      await expect(value).toHaveAttribute("data-value", "72.5");

      // 4. Follow unit source deep link and return + verify reload persistence
      await actADetails.locator("summary").click();
      await actADetails.getByTestId("reconciliation-unit-source-link").click();
      await expect(page).toHaveURL(
        new RegExp(`/projects/${projectId}/buildings\\?date=${reportDate}&reportVersion=${unitCivilId}`),
      );
      await page.goto(`/projects/${projectId}/progress?as_of=${reportDate}`);
      await page.reload();
      await expect(value).toHaveAttribute("data-value", "72.5");

      // 5. Update weights 40/60 -> 50/50 via ReconciledProgressCard -> 75% persists across reload
      const editBtn = card.getByRole("button", { name: /تغییر ضرایب محاسبه|Edit calculation weights/ });
      const restoreBtn = card.getByRole("button", { name: /بازگشت به ضرایب پیش‌فرض|Restore default weights/ });
      await editBtn.click();
      await card.getByRole("spinbutton").fill("50");
      await card.getByRole("button", { name: /ذخیرهٔ ضرایب|Save weights/ }).click();
      await expect(value).toHaveAttribute("data-value", "75");
      await page.reload();
      await expect(value).toHaveAttribute("data-value", "75");

      // Restore default 40/60 via card
      await editBtn.click();
      await restoreBtn.click();
      await expect(value).toHaveAttribute("data-value", "72.5");

      // 6. Update weights 40/60 -> 50/50 via /projects/{id}/settings -> 75% persists across reload
      await page.goto(`/projects/${projectId}/settings`);
      const weightsSection = page.getByTestId("project-settings-progress-weights");
      await expect(weightsSection).toBeVisible();
      await expect(weightsSection.getByTestId("settings-weight-origin")).toBeVisible();
      await weightsSection.getByTestId("settings-time-weight-input").fill("50");
      await expect(weightsSection.getByTestId("settings-cost-weight-display")).toHaveValue("50.00");
      await weightsSection.getByTestId("settings-save-weights-btn").click();
      await expect(weightsSection.getByTestId("settings-restore-weights-btn")).toBeEnabled();

      await page.goto(`/projects/${projectId}/progress?as_of=${reportDate}`);
      await expect(value).toHaveAttribute("data-value", "75");
      await page.reload();
      await expect(value).toHaveAttribute("data-value", "75");

      // Restore defaults via Project Settings
      await page.goto(`/projects/${projectId}/settings`);
      await expect(page.getByTestId("settings-restore-weights-btn")).toBeEnabled();
      await page.getByTestId("settings-restore-weights-btn").click();
      await expect(page.getByTestId("settings-restore-weights-btn")).toBeDisabled();

      // 7. FA/EN locale verification + Solar Hijri (1406-03-01) vs Gregorian (2027-05-22) date parity
      await page.goto(`/projects/${projectId}/progress?as_of=${reportDate}`);
      await expect(value).toHaveAttribute("data-value", "72.5");
      // Persian view renders Solar Hijri year 1406
      await expect(card).toContainText(/1406|۱۴۰۶/);
      // Switch to English -> Gregorian date & English labels
      const enLangBtn = page.locator("#button-language-en");
      if (await enLangBtn.isVisible()) {
        await enLangBtn.click();
        await expect(card).toContainText(reportDate);
        await expect(card).toContainText("Approved physical progress");
        await page.locator("#button-language-fa").click();
        await expect(card).toContainText(/1406|۱۴۰۶/);
      }

      // API parity check: Solar Hijri vs Gregorian resolves to identical canonical snapshot
      const [gregRes, jalaliRes] = await Promise.all([
        request.get(`${A801_API_BASE}/v1/projects/${projectId}/progress/?reconciliation=true&as_of=${reportDate}`, {
          headers: { Authorization: `Bearer ${controllerAuth.access}` },
        }),
        request.get(
          `${A801_API_BASE}/v1/projects/${projectId}/progress/?reconciliation=true&as_of=${reportDateJalali}`,
          { headers: { Authorization: `Bearer ${controllerAuth.access}` } },
        ),
      ]);
      expect(gregRes.ok()).toBeTruthy();
      expect(jalaliRes.ok()).toBeTruthy();
      const gregJson = await gregRes.json();
      const jalaliJson = await jalaliRes.json();
      expect(jalaliJson.reconciliation.report_date).toBe(reportDate);
      expect(Number(jalaliJson.reconciliation.approved_physical_progress_pct)).toBe(72.5);
      expect(jalaliJson.reconciliation.approved_physical_progress_pct).toBe(
        gregJson.reconciliation.approved_physical_progress_pct,
      );

      // Browser navigation with Solar Hijri query param
      await page.goto(`/projects/${projectId}/progress?as_of=${reportDateJalali}`);
      await expect(value).toHaveAttribute("data-value", "72.5");

      // 8. Invalid as_of renders localized progress-invalid-date-alert
      await page.goto(`/projects/${projectId}/progress?as_of=not-a-valid-date`);
      await expect(page.getByTestId("progress-invalid-date-alert")).toBeVisible();
    } finally {
      // Ensure weights are always restored to default 40/60
      await request.patch(`${A801_API_BASE}/v1/projects/${projectId}/progress/`, {
        headers: { Authorization: `Bearer ${controllerAuth.access}` },
        data: {
          progress_time_weight_override: null,
          progress_cost_weight_override: null,
        },
      });
    }
  });

  test("US1.1/US1.3/US1.4: full unit->daily->approval->progress + open/cancel/approve correction lifecycle persists across reload", async ({
    page,
    request,
  }) => {
    const { projectId, isolatedDates, expected } = A8_01_FIXTURE;
    const testDate = isolatedDates.us1Lifecycle; // 2027-05-23 / 1406-03-02
    cleanupA801TestDates([testDate]);

    const submitter = await getA8UserAuth(request, "submitter");
    const approver = await getA8UserAuth(request, "approver");
    const submitterHeaders = { Authorization: `Bearer ${submitter.access}` };
    const approverHeaders = { Authorization: `Bearer ${approver.access}` };
    const unitBase = `${A801_API_BASE}/v1/projects/${projectId}/units`;
    const dailyBase = `${A801_API_BASE}/v1/projects/${projectId}/daily-reports`;

    try {
      // 1. Two eligible unit contributions on 2027-05-23:
      //    - buildings: submitted (0.40)
      //    - mechanical: submitted -> approved by separate actor (0.20)
      const bldg = await openUnitReportViaApi(request, submitter.access, "buildings", testDate);
      await addUnitActivityViaApi(request, submitter.access, "buildings", bldg.id, {
        activityRef: expected.activityA.id,
        description: "A801 lifecycle buildings contribution",
        quantity: "0.40",
      });
      const bldgSubmit = await request.post(`${unitBase}/buildings/daily-reports/${bldg.id}/submit/`, {
        headers: submitterHeaders,
      });
      expect(bldgSubmit.ok()).toBeTruthy();

      // SoD check: submitter cannot approve a unit report
      const selfApproveUnit = await request.post(`${unitBase}/buildings/daily-reports/${bldg.id}/approve/`, {
        headers: submitterHeaders,
      });
      expect([400, 403]).toContain(selfApproveUnit.status());

      const mech = await openUnitReportViaApi(request, submitter.access, "mechanical", testDate);
      await addUnitActivityViaApi(request, submitter.access, "mechanical", mech.id, {
        activityRef: expected.activityA.id,
        description: "A801 lifecycle mechanical contribution",
        quantity: "0.20",
      });
      const mechSubmit = await request.post(`${unitBase}/mechanical/daily-reports/${mech.id}/submit/`, {
        headers: submitterHeaders,
      });
      expect(mechSubmit.ok()).toBeTruthy();
      const mechApprove = await request.post(`${unitBase}/mechanical/daily-reports/${mech.id}/approve/`, {
        headers: approverHeaders,
      });
      expect(mechApprove.ok()).toBeTruthy();

      // 2. Open & rebuild daily report for 2027-05-23 (still draft -> official progress must remain 72.5%)
      const daily = await openAndRebuildDailyReportViaApi(request, submitter.access, testDate);
      await page.addInitScript(() => {
        localStorage.setItem("tour_seen_project-progress", "true");
      });
      await loginAsA8User(page, "controller");
      await page.goto(`/projects/${projectId}/progress?as_of=${testDate}`);
      const card = page.getByTestId("progress-reconciliation-card");
      const value = card.getByTestId("reconciled-progress-value");
      await expect(value).toHaveAttribute("data-value", "72.5");

      // 3. Submit daily report as submitter, approve as separate actor (approver)
      const dailySubmit = await request.post(`${dailyBase}/${daily.id}/submit/`, {
        headers: submitterHeaders,
      });
      expect(dailySubmit.ok()).toBeTruthy();

      // SoD check: submitter cannot approve daily report
      const dailySelfApprove = await request.post(`${dailyBase}/${daily.id}/approve/`, {
        headers: submitterHeaders,
      });
      expect([400, 403]).toContain(dailySelfApprove.status());

      const dailyApprove = await request.post(`${dailyBase}/${daily.id}/approve/`, {
        headers: approverHeaders,
      });
      expect(dailyApprove.ok()).toBeTruthy();

      // Expected ACT-A8-A cumulative = 1.00 + 0.40 + 0.20 = 1.60 / 2.00 = 80%
      // Official progress = 0.55 * 80 + 0.45 * 100 = 89%
      await page.reload();
      await expect(value).toHaveAttribute("data-value", "89");

      // Drill down into ACT-A8-A -> distinct unit statuses (submitted + approved) and daily status (approved)
      const actA = card.locator("details").filter({ hasText: "ACT-A8-A" });
      await actA.locator("summary").click();
      const unitStatuses = await actA.getByTestId("reconciliation-unit-status").allTextContents();
      expect(unitStatuses.some((txt) => /ارسال‌شده|Submitted/i.test(txt))).toBe(true);
      expect(unitStatuses.some((txt) => /تأییدشده|Approved/i.test(txt))).toBe(true);

      // 4. Open a correction draft -> official progress must remain 89% (draft contributes 0)
      const cancelCorrRes = await request.post(`${dailyBase}/${daily.id}/correction-requests/`, {
        headers: approverHeaders,
        data: { reason: "A8.01 open then cancel correction check" },
      });
      expect(cancelCorrRes.status()).toBe(201);
      const cancelCorr = (await cancelCorrRes.json()) as { id: string; result_report_id: string };

      await page.reload();
      await expect(value).toHaveAttribute("data-value", "89");

      // Cancel correction -> previous approved version preserved at 89%
      const cancelRes = await request.post(`${dailyBase}/correction-requests/${cancelCorr.id}/cancel/`, {
        headers: approverHeaders,
      });
      expect(cancelRes.ok()).toBeTruthy();
      await page.reload();
      await expect(value).toHaveAttribute("data-value", "89");

      // 5. Open replacement correction with changed quantity (mechanical 0.20 -> 0.40) and approve it
      const mechCorrRes = await request.post(`${unitBase}/mechanical/daily-reports/${mech.id}/correct/`, {
        headers: submitterHeaders,
        data: { reason: "A8.01 unit correction qty increase" },
      });
      expect(mechCorrRes.ok()).toBeTruthy();
      const mechV2 = (await mechCorrRes.json()) as { id: string };

      const mechV2ActsRes = await request.get(`${unitBase}/mechanical/daily-reports/${mechV2.id}/activities/`, {
        headers: submitterHeaders,
      });
      expect(mechV2ActsRes.ok()).toBeTruthy();
      const mechV2ActsBody = await mechV2ActsRes.json();
      const mechV2Rows = Array.isArray(mechV2ActsBody) ? mechV2ActsBody : mechV2ActsBody.results;
      expect(mechV2Rows.length).toBeGreaterThanOrEqual(1);
      const patchRowRes = await request.patch(
        `${unitBase}/mechanical/daily-reports/${mechV2.id}/activities/${mechV2Rows[0].id}/`,
        {
          headers: submitterHeaders,
          data: { quantity: "0.40" },
        },
      );
      expect(patchRowRes.ok()).toBeTruthy();

      expect(
        (await request.post(`${unitBase}/mechanical/daily-reports/${mechV2.id}/submit/`, { headers: submitterHeaders }))
          .ok(),
      ).toBeTruthy();
      expect(
        (await request.post(`${unitBase}/mechanical/daily-reports/${mechV2.id}/approve/`, { headers: approverHeaders }))
          .ok(),
      ).toBeTruthy();

      const lateReason = "A8.01 late correction approved";
      const corrRes = await request.post(`${dailyBase}/${daily.id}/correction-requests/`, {
        headers: approverHeaders,
        data: { reason: lateReason },
      });
      expect(corrRes.status()).toBe(201);
      const corr = (await corrRes.json()) as { id: string; result_report_id: string };
      const corrReportId = corr.result_report_id;

      const rebuildCorr = await request.post(`${dailyBase}/${corrReportId}/rebuild/`, {
        headers: submitterHeaders,
      });
      expect(rebuildCorr.ok()).toBeTruthy();

      // Still unapproved correction draft -> official total stays 89%
      await page.reload();
      await expect(value).toHaveAttribute("data-value", "89");

      // Submit & approve replacement correction
      expect(
        (await request.post(`${dailyBase}/${corrReportId}/submit/`, { headers: submitterHeaders })).ok(),
      ).toBeTruthy();
      expect(
        (await request.post(`${dailyBase}/${corrReportId}/approve/`, { headers: approverHeaders })).ok(),
      ).toBeTruthy();

      // Expected ACT-A8-A cumulative = 1.00 + 0.40 + 0.40 = 1.80 / 2.00 = 90%
      // Official progress = 0.55 * 90 + 0.45 * 100 = 94.5%
      await page.reload();
      await expect(value).toHaveAttribute("data-value", "94.5");

      // Verify late-correction metadata (original date, actual timestamp, reason) persists across reload
      await actA.locator("summary").click();
      const correctionMeta = actA.getByTestId("reconciliation-correction-meta").first();
      await expect(correctionMeta).toBeVisible();
      await expect(correctionMeta).toContainText(lateReason);
      await expect(correctionMeta).toContainText(/1406|۱۴۰۶|2027-05-23/);

      await page.reload();
      await expect(value).toHaveAttribute("data-value", "94.5");
      await actA.locator("summary").click();
      await expect(actA.getByTestId("reconciliation-correction-meta").first()).toContainText(lateReason);
    } finally {
      cleanupA801TestDates([testDate]);
    }
  });

  test("US1.5 (SC-005): role matrix, cost/source redaction, read-only settings, and direct API authorization", async ({
    page,
    request,
  }) => {
    const { projectId, reportDate, dailyReportId } = A8_01_FIXTURE;

    await page.addInitScript(() => {
      localStorage.setItem("tour_seen_project-progress", "true");
    });

    // 1. Unauthorized member (viewer: has view_dashboard, lacks view_costs / view_reports / edit_project / edit_activities)
    const unauth = await loginAsA8User(page, "unauthorized");
    const unauthHeaders = { Authorization: `Bearer ${unauth.access}` };

    await page.goto(`/projects/${projectId}/progress?as_of=${reportDate}`);
    const card = page.getByTestId("progress-reconciliation-card");
    await expect(card).toBeVisible();
    await expect(card.getByTestId("reconciled-progress-value")).toHaveAttribute("data-value", "72.5");
    await expect(card.getByTestId("reconciliation-cost-redacted")).toBeVisible();
    await expect(card.getByTestId("reconciliation-sources-redacted")).toBeVisible();
    await expect(card.getByRole("button", { name: /تغییر ضرایب محاسبه|Edit calculation weights/ })).toHaveCount(0);
    await expect(card.getByTestId("reconciliation-unit-source-link")).toHaveCount(0);
    await expect(card.getByTestId("reconciliation-daily-report-link")).toHaveCount(0);

    // Settings page shows read-only weights notice, no save button
    await page.goto(`/projects/${projectId}/settings`);
    await expect(page.getByTestId("project-settings-progress-weights")).toBeVisible();
    await expect(page.getByTestId("settings-weights-readonly")).toBeVisible();
    await expect(page.getByTestId("settings-save-weights-btn")).toHaveCount(0);

    // Direct API: cannot edit weights or read restricted daily report
    const unauthSnap = await request.get(
      `${A801_API_BASE}/v1/projects/${projectId}/progress/?reconciliation=true&as_of=${reportDate}`,
      { headers: unauthHeaders },
    );
    expect(unauthSnap.ok()).toBeTruthy();
    const unauthSnapJson = await unauthSnap.json();
    expect(unauthSnapJson.can_edit_progress_weights).toBe(false);
    expect(unauthSnapJson.reconciliation.cost_redacted).toBe(true);
    expect(unauthSnapJson.reconciliation.sources_redacted).toBe(true);

    const unauthPatchProgress = await request.patch(`${A801_API_BASE}/v1/projects/${projectId}/progress/`, {
      headers: unauthHeaders,
      data: { progress_time_weight_override: "50.00", progress_cost_weight_override: "50.00" },
    });
    expect(unauthPatchProgress.status()).toBe(403);

    const unauthPatchProject = await request.patch(`${A801_API_BASE}/v1/projects/${projectId}/`, {
      headers: unauthHeaders,
      data: { progress_time_weight_override: "50.00", progress_cost_weight_override: "50.00" },
    });
    expect(unauthPatchProject.status()).toBe(403);

    const unauthDailyGet = await request.get(
      `${A801_API_BASE}/v1/projects/${projectId}/daily-reports/${dailyReportId}/`,
      { headers: unauthHeaders },
    );
    expect(unauthDailyGet.status()).toBe(403);

    // 2. Submitter (site_supervisor: lacks view_dashboard & weight edit)
    const submitter = await loginAsA8User(page, "submitter");
    const submitterHeaders = { Authorization: `Bearer ${submitter.access}` };
    await page.goto(`/projects/${projectId}/progress?as_of=${reportDate}`);
    await expect(page.getByTestId("progress-reconciliation-card")).toHaveCount(0);

    const subProgressGet = await request.get(
      `${A801_API_BASE}/v1/projects/${projectId}/progress/?reconciliation=true&as_of=${reportDate}`,
      { headers: submitterHeaders },
    );
    expect(subProgressGet.status()).toBe(403);

    // 3. Outside-project actor (non-member): blocked in UI and direct API
    const outside = await loginAsA8User(page, "outside");
    const outsideHeaders = { Authorization: `Bearer ${outside.access}` };
    await page.goto(`/projects/${projectId}/progress?as_of=${reportDate}`);
    await expect(page.getByTestId("progress-reconciliation-card")).toHaveCount(0);

    const outsideGet = await request.get(
      `${A801_API_BASE}/v1/projects/${projectId}/progress/?reconciliation=true&as_of=${reportDate}`,
      { headers: outsideHeaders },
    );
    expect([403, 404]).toContain(outsideGet.status());

    const outsidePatch = await request.patch(`${A801_API_BASE}/v1/projects/${projectId}/progress/`, {
      headers: outsideHeaders,
      data: { progress_time_weight_override: "50.00", progress_cost_weight_override: "50.00" },
    });
    expect([403, 404]).toContain(outsidePatch.status());
  });
});
