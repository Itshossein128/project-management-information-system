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
  readOfflineConflicts,
  readOfflineOperations,
  setBrowserAuth,
  suppressA801Tours,
} from "../fixtures/a8-01-reconciliation";

const expect = baseExpect.configure({ timeout: 45_000 });

test.describe("A.8.01 Offline Conflict Recovery Journey (US3 — FR-008, SC-004)", () => {
  test.setTimeout(240_000);

  test("Case A (stale_target_revision): two sessions trigger real revision conflict, FA/EN keyboard Use Server persists across reload without re-queue", async ({
    page,
    context,
    request,
  }) => {
    const { projectId, isolatedDates } = A8_01_FIXTURE;
    const testDate = isolatedDates.us3StaleRevision; // 2027-05-26
    cleanupA801TestDates([testDate]);

    await suppressA801Tours(page);

    const submitter = await loginAsA8User(page, "submitter");
    const approver = await getA8UserAuth(request, "approver");
    const approverHeaders = { Authorization: `Bearer ${approver.access}` };
    const report = await openUnitReportViaApi(request, submitter.access, "buildings", testDate);
    const reportUrl = `${A801_API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/${report.id}/`;

    // Seed initial server notes
    const initPatch = await request.patch(reportUrl, {
      headers: approverHeaders,
      data: { notes: "A801-INITIAL-DRAFT-NOTES" },
    });
    expect(initPatch.ok()).toBeTruthy();

    try {
      // Session 1 loads report at revision R0, then goes offline and queues a header edit
      await page.goto(`/projects/${projectId}/buildings?date=${testDate}`);
      await expect(page.getByTestId("unit-report-general-notes")).toHaveValue("A801-INITIAL-DRAFT-NOTES");

      await context.setOffline(true);
      const localNotes = "A801-SESSION1-OFFLINE-STALE-EDIT";
      await page.getByTestId("unit-report-general-notes").fill(localNotes);
      await page.getByTestId("unit-report-save-btn").click();

      await expect
        .poll(async () => (await readOfflineOperations(page)).some((op) => op.status === "pending"))
        .toBe(true);
      const queuedOp = (await readOfflineOperations(page)).find(
        (op) => op.status === "pending" && op.operation_kind === "header_update",
      );
      expect(queuedOp).toBeTruthy();
      expect(queuedOp!.base_target_revision).toBeTruthy();

      // Session 2 (independent authenticated actor) mutates the same draft on server -> rotates sync_revision to R1
      const serverTruthNotes = "A801-SESSION2-AUTHORITATIVE-EDIT";
      const session2Patch = await request.patch(reportUrl, {
        headers: approverHeaders,
        data: { notes: serverTruthNotes },
      });
      expect(session2Patch.ok()).toBeTruthy();

      // Session 1 reconnects -> server rejects with real stale_target_revision conflict
      await context.setOffline(false);
      await expect
        .poll(async () => {
          const ops = await readOfflineOperations(page);
          return ops.find((op) => op.operation_id === queuedOp!.operation_id)?.status ?? "";
        })
        .toBe("conflict");

      const conflictedOp = (await readOfflineOperations(page)).find(
        (op) => op.operation_id === queuedOp!.operation_id,
      );
      expect(conflictedOp?.error_code).toBe("stale_target_revision");

      // Authoritative server value must remain untouched before recovery
      const serverBeforeRecovery = await (await request.get(reportUrl, { headers: approverHeaders })).json();
      expect(serverBeforeRecovery.notes).toBe(serverTruthNotes);

      // Navigate to /sync-conflicts -> verify localized FA & EN reason + keyboard Use Server resolution
      await page.goto(`/projects/${projectId}/sync-conflicts`);
      const card = page.getByTestId("v2-conflict-card");
      await expect(card).toBeVisible();
      await expect(card).toHaveAttribute("data-reason", "stale_target_revision");
      await expect(page.getByTestId("v2-conflict-reason")).toContainText("تغییر کرده است");
      // Correction transfer must NOT be offered for stale_target_revision
      await expect(page.getByTestId("v2-conflict-choice-correction")).toHaveCount(0);

      // Switch to English and check localized English reason
      const enBtn = page.locator("#button-language-en");
      if (await enBtn.isVisible()) {
        await enBtn.click();
        await expect(page.getByTestId("v2-conflict-reason")).toContainText(
          "The target revision changed on the server",
        );
        await page.locator("#button-language-fa").click();
      }

      // Keyboard-accessible Use Server resolution: radio is already "server", Tab -> confirm checkbox -> Space -> Tab -> Apply -> Enter
      const useServerRadio = page.getByTestId("v2-conflict-choice-server");
      const confirmBox = page.getByTestId("v2-conflict-confirm");
      const applyBtn = page.getByTestId("v2-conflict-apply");
      await useServerRadio.focus();
      await expect(useServerRadio).toBeChecked();
      await useServerRadio.press("Tab");
      await expect(confirmBox).toBeFocused();
      await confirmBox.press("Space");
      await expect(confirmBox).toBeChecked();
      await confirmBox.press("Tab");
      await expect(applyBtn).toBeFocused();
      await applyBtn.press("Enter");

      // Conflict is persisted as resolved_server
      await expect
        .poll(async () => {
          const conflicts = await readOfflineConflicts(page);
          return conflicts.find((c) => c.conflict_id === queuedOp!.operation_id)?.status ?? "";
        })
        .toBe("resolved_server");

      // Reload /sync-conflicts -> stays empty and never re-queues discarded edit
      await page.goto(`/projects/${projectId}/sync-conflicts`);
      await page.reload();
      await expect(page.getByTestId("conflict-empty-state")).toBeVisible();

      let resentDiscarded = false;
      await context.route(`**/api/v1/projects/${projectId}/daily-reports/sync-operations/v2/`, async (route) => {
        const body = route.request().postDataJSON() as { operations?: Array<{ operation_id: string }> };
        if ((body?.operations ?? []).some((op) => op.operation_id === queuedOp!.operation_id)) {
          resentDiscarded = true;
        }
        await route.continue();
      });
      await context.setOffline(true);
      await context.setOffline(false);
      await page.waitForTimeout(1_500);
      expect(resentDiscarded).toBe(false);

      // Authoritative server value stays intact
      const serverAfterReload = await (await request.get(reportUrl, { headers: approverHeaders })).json();
      expect(serverAfterReload.notes).toBe(serverTruthNotes);
    } finally {
      cleanupA801TestDates([testDate]);
    }
  });

  test("Case B (conflict_report_approved): preserves approved server truth & official progress, blocks unauthorized transfer, and persists authorized Transfer to Correction across reload", async ({
    page,
    context,
    request,
  }) => {
    const { projectId, isolatedDates, expected } = A8_01_FIXTURE;
    const testDate = isolatedDates.us3ApprovedConflict; // 2027-05-27
    cleanupA801TestDates([testDate]);

    await suppressA801Tours(page);

    const submitter = await loginAsA8User(page, "submitter");
    const approver = await getA8UserAuth(request, "approver");
    const controller = await getA8UserAuth(request, "controller");
    const unauthorized = await getA8UserAuth(request, "unauthorized");
    const submitterHeaders = { Authorization: `Bearer ${submitter.access}` };
    const approverHeaders = { Authorization: `Bearer ${approver.access}` };
    const controllerHeaders = { Authorization: `Bearer ${controller.access}` };

    const report = await openUnitReportViaApi(request, submitter.access, "buildings", testDate);
    const reportUrl = `${A801_API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/${report.id}`;

    const approvedNotes = "A801-APPROVED-SERVER-TRUTH";
    expect(
      (await request.patch(`${reportUrl}/`, { headers: submitterHeaders, data: { notes: approvedNotes } })).ok(),
    ).toBeTruthy();
    await addUnitActivityViaApi(request, submitter.access, "buildings", report.id, {
      activityRef: expected.activityA.id,
      description: "A801 approved conflict activity",
      quantity: "0.20",
    });

    try {
      // Session 1 opens draft report, goes offline, and queues a local edit
      await page.goto(`/projects/${projectId}/buildings?date=${testDate}`);
      await expect(page.getByTestId("unit-report-general-notes")).toHaveValue(approvedNotes);

      await context.setOffline(true);
      const localOfflineNotes = "A801-OFFLINE-CONFLICT-TRANSFER-NOTES";
      await page.getByTestId("unit-report-general-notes").fill(localOfflineNotes);
      await page.getByTestId("unit-report-save-btn").click();

      await expect
        .poll(async () => (await readOfflineOperations(page)).some((op) => op.status === "pending"))
        .toBe(true);
      const queuedOp = (await readOfflineOperations(page)).find(
        (op) => op.status === "pending" && op.operation_kind === "header_update",
      );
      expect(queuedOp).toBeTruthy();

      // Session 2: submit & approve unit report AND approve daily report -> official progress = 78.0%
      // (ACT-A8-A cumulative = 1.00 + 0.20 = 1.20 / 2.00 = 60% -> 0.55*60 + 0.45*100 = 33 + 45 = 78%)
      expect((await request.post(`${reportUrl}/submit/`, { headers: submitterHeaders })).ok()).toBeTruthy();
      expect((await request.post(`${reportUrl}/approve/`, { headers: approverHeaders })).ok()).toBeTruthy();

      const daily = await openAndRebuildDailyReportViaApi(request, submitter.access, testDate);
      expect(
        (
          await request.post(`${A801_API_BASE}/v1/projects/${projectId}/daily-reports/${daily.id}/submit/`, {
            headers: submitterHeaders,
          })
        ).ok(),
      ).toBeTruthy();
      expect(
        (
          await request.post(`${A801_API_BASE}/v1/projects/${projectId}/daily-reports/${daily.id}/approve/`, {
            headers: approverHeaders,
          })
        ).ok(),
      ).toBeTruthy();

      // Session 1 reconnects -> real server conflict_report_approved
      await context.setOffline(false);
      await expect
        .poll(async () => {
          const ops = await readOfflineOperations(page);
          return ops.find((op) => op.operation_id === queuedOp!.operation_id)?.status ?? "";
        })
        .toBe("conflict");

      const conflictOp = (await readOfflineOperations(page)).find(
        (op) => op.operation_id === queuedOp!.operation_id,
      );
      expect(conflictOp?.error_code).toBe("conflict_report_approved");

      // Official progress & approved unit report remain completely unchanged before recovery
      const progressBefore = await (
        await request.get(
          `${A801_API_BASE}/v1/projects/${projectId}/progress/?reconciliation=true&as_of=${testDate}`,
          { headers: controllerHeaders },
        )
      ).json();
      expect(Number(progressBefore.reconciliation.approved_physical_progress_pct)).toBe(78);

      const historyBefore = await (await request.get(`${reportUrl}/history/`, { headers: approverHeaders })).json();
      expect(historyBefore.versions).toHaveLength(1);

      // Conflict UI shows localized FA & EN reason + both choices
      await page.goto(`/projects/${projectId}/sync-conflicts`);
      const card = page.getByTestId("v2-conflict-card");
      await expect(card).toBeVisible();
      await expect(card).toHaveAttribute("data-reason", "conflict_report_approved");
      await expect(page.getByTestId("v2-conflict-reason")).toContainText("گزارش در سرور تأیید شده");
      await expect(page.getByTestId("v2-conflict-local")).toContainText(localOfflineNotes);
      await expect(page.getByTestId("v2-conflict-server")).toContainText('"report_status": "approved"');

      const enBtn = page.locator("#button-language-en");
      if (await enBtn.isVisible()) {
        await enBtn.click();
        await expect(page.getByTestId("v2-conflict-reason")).toContainText(
          "The report is approved on the server",
        );
        await page.locator("#button-language-fa").click();
      }

      // Unauthorized actor cannot transfer to correction; local work is retained
      await setBrowserAuth(page, unauthorized);
      await page.getByTestId("v2-conflict-choice-correction").check();
      await page.getByTestId("v2-conflict-confirm").check();
      await page.getByTestId("v2-conflict-apply").click();
      await expect(
        page.getByText(/انتقال اصلاحیه مجاز نبود|Correction transfer was not permitted/i),
      ).toBeVisible();
      await expect(card).toBeVisible();
      await expect(page.getByTestId("v2-conflict-local")).toContainText(localOfflineNotes);

      const historyAfterDenied = await (await request.get(`${reportUrl}/history/`, { headers: approverHeaders })).json();
      expect(historyAfterDenied.versions).toHaveLength(1);

      // Authorized actor (submitter) executes keyboard-accessible Transfer to Correction
      await setBrowserAuth(page, submitter);
      const transferRadio = page.getByTestId("v2-conflict-choice-correction");
      await transferRadio.focus();
      await transferRadio.press("Space");
      await expect(transferRadio).toBeChecked();
      await page.getByTestId("v2-conflict-confirm").check();
      await page.getByTestId("v2-conflict-apply").click();

      // Wait for destination correction draft v2 on server
      await expect
        .poll(async () => {
          const hist = await (await request.get(`${reportUrl}/history/`, { headers: submitterHeaders })).json();
          return (hist.versions ?? []).length;
        })
        .toBe(2);

      const historyAfter = await (await request.get(`${reportUrl}/history/`, { headers: submitterHeaders })).json();
      const draftV2 = historyAfter.versions.find(
        (v: { supersedes?: string; status: string }) => v.supersedes === report.id && v.status === "draft",
      );
      expect(draftV2).toBeTruthy();

      const draftDetail = await (
        await request.get(
          `${A801_API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/${draftV2.id}/`,
          { headers: submitterHeaders },
        )
      ).json();
      const approvedDetail = await (
        await request.get(`${reportUrl}/`, { headers: approverHeaders })
      ).json();
      expect(draftDetail.notes).toBe(localOfflineNotes);
      expect(approvedDetail.status).toBe("approved");
      expect(approvedDetail.notes).toBe(approvedNotes);

      // Official progress remains 78% (unapproved correction draft does NOT alter official progress)
      const progressAfter = await (
        await request.get(
          `${A801_API_BASE}/v1/projects/${projectId}/progress/?reconciliation=true&as_of=${testDate}`,
          { headers: controllerHeaders },
        )
      ).json();
      expect(Number(progressAfter.reconciliation.approved_physical_progress_pct)).toBe(78);

      // Reload /sync-conflicts -> resolved state persists
      await page.goto(`/projects/${projectId}/sync-conflicts`);
      await page.reload();
      await expect(page.getByTestId("conflict-empty-state")).toBeVisible();
    } finally {
      cleanupA801TestDates([testDate]);
    }
  });
});
