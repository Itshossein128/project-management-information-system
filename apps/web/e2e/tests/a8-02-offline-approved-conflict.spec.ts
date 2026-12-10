/**
 * A.8.02 US3 — offline edit vs live approve → conflict_report_approved;
 * reconnect alone must not create a correction; explicit + unauthorized paths.
 */
import { expect, test } from "@playwright/test";
import {
  A8_02_FIXTURE,
  A802_API_BASE,
  loginAsA802User,
  submitAndApproveUnitReport,
  unitReportPath,
} from "../fixtures/a8-02-offline-reconnect";
import {
  assertNoSecrets,
  attachV2TrafficObserver,
  readIndependentServerState,
  readQueueEvidence,
  scenarioContext,
} from "../helpers/a8-02-offline-evidence";
import { markToursSeen } from "../helpers/tour";

test.describe("A.8.02 US3 — approved-report conflict", () => {
  test.setTimeout(240_000);

  test("reconnect surfaces conflict; no auto-correction; unauthorized denied; explicit correction ok", async ({
    page,
    context,
    request,
  }) => {
    await markToursSeen(
      page,
      "department-mechanical",
      "unit-report-activities",
      "unit-report-measurement-error",
    );
    const registrar = await loginAsA802User(page, "registrar");
    const ctx = scenarioContext("us3");
    const traffic = attachV2TrafficObserver(page);

    // Baseline server state before offline edit
    const before = await readIndependentServerState(page, registrar.access, "us3");
    expect(before.status).toBe("draft");
    const versionBefore = before.version_number;

    await page.goto(unitReportPath("us3"));
    await expect(page.getByTestId("unit-report-general-notes")).toBeVisible({
      timeout: 60_000,
    });
    await context.setOffline(true);

    const localNotes = "A802-US3-OFFLINE-NOTES";
    await page.getByTestId("unit-report-general-notes").fill(localNotes);
    await page.getByTestId("unit-report-save-btn").click();
    await expect
      .poll(async () => (await readQueueEvidence(page)).some((op) => op.status === "pending"))
      .toBe(true);

    const queued = await readQueueEvidence(page);
    const offlineOp = queued.find(
      (op) =>
        op.status === "pending" &&
        (op.operation_kind === "header_update" || op.target_type === "header"),
    );
    expect(offlineOp, "offline header edit queued").toBeTruthy();
    assertNoSecrets({ ctx, queued });

    // Second session (API only): submitter + approver approve while registrar stays offline
    const submitterLogin = await request.post(`${A802_API_BASE}/auth/login/`, {
      data: {
        phone_number: A8_02_FIXTURE.users.submitter.phone,
        password: A8_02_FIXTURE.users.submitter.password,
      },
    });
    expect(submitterLogin.ok()).toBeTruthy();
    const submitter = (await submitterLogin.json()) as { access: string };

    const approverLogin = await request.post(`${A802_API_BASE}/auth/login/`, {
      data: {
        phone_number: A8_02_FIXTURE.users.approver.phone,
        password: A8_02_FIXTURE.users.approver.password,
      },
    });
    expect(approverLogin.ok()).toBeTruthy();
    const approver = (await approverLogin.json()) as { access: string };

    await submitAndApproveUnitReport(request, {
      submitterToken: submitter.access,
      approverToken: approver.access,
      scenario: "us3",
    });

    const approvedWhileOffline = await readIndependentServerState(
      page,
      approver.access,
      "us3",
    );
    expect(approvedWhileOffline.status).toBe("approved");

    // Count correction drafts for this lineage before reconnect (must stay unchanged by reconnect alone)
    const correctionsBeforeReconnect = await countCorrectionDrafts(
      request,
      approver.access,
    );

    // Reconnect alone — must surface conflict, must NOT auto-create correction
    await context.setOffline(false);

    await expect
      .poll(
        async () => {
          const q = await readQueueEvidence(page);
          const conflicted = q.find((op) => op.operation_id === offlineOp!.operation_id);
          return conflicted?.status ?? "";
        },
        { timeout: 120_000 },
      )
      .toBe("conflict");

    const queueAfterReconnect = await readQueueEvidence(page);
    const conflictOp = queueAfterReconnect.find(
      (op) => op.operation_id === offlineOp!.operation_id,
    );
    expect(conflictOp?.status).toBe("conflict");
    expect(
      conflictOp?.error_code === "conflict_report_approved" ||
        traffic.entries.some((e) =>
          e.responseResults.some(
            (r) =>
              r.operation_id === offlineOp!.operation_id &&
              (r.error_code === "conflict_report_approved" ||
                r.outcome === "conflict"),
          ),
        ),
    ).toBe(true);

    const correctionsAfterReconnect = await countCorrectionDrafts(
      request,
      approver.access,
    );
    expect(correctionsAfterReconnect).toBe(correctionsBeforeReconnect);

    const serverApproved = await readIndependentServerState(
      page,
      approver.access,
      "us3",
    );
    expect(serverApproved.status).toBe("approved");
    expect(serverApproved.version_number).toBeGreaterThanOrEqual(versionBefore ?? 1);

    // Conflict UI
    await page.goto(`/projects/${A8_02_FIXTURE.projectId}/sync-conflicts`);
    const conflictCard = page.getByTestId("v2-conflict-card");
    await expect(conflictCard).toBeVisible({ timeout: 30_000 });
    await expect(conflictCard).toHaveAttribute(
      "data-reason",
      /conflict_report_approved|sync_conflict/,
    );
    const reason = page.getByTestId("v2-conflict-reason");
    const transfer = page.getByTestId("v2-conflict-choice-correction");
    const confirm = page.getByTestId("v2-conflict-confirm");
    await expect(reason).toContainText("گزارش در سرور تأیید شده");
    await expect(transfer).toHaveAccessibleName("انتقال آگاهانه به اصلاحیه رسمی");
    await page.locator("#button-language-en").click();
    await expect(reason).toContainText("The report is approved on the server");
    await expect(transfer).toHaveAccessibleName("Explicitly transfer to an official correction");
    await transfer.press("Space");
    await expect(transfer).toBeChecked();
    await transfer.press("Tab");
    await expect(confirm).toBeFocused();
    await page.locator("#button-language-fa").click();
    await expect(page.getByTestId("v2-conflict-local")).toContainText(localNotes);
    const serverPreview = page.getByTestId("v2-conflict-server");
    await expect(serverPreview).toContainText('"report_status": "approved"');
    await expect(serverPreview).toContainText(`"report_version": ${serverApproved.version_number}`);
    await expect(serverPreview).toContainText('"notes"');
    assertNoSecrets({
      queueAfterReconnect,
      traffic: traffic.entries,
      serverApproved,
    });

    // --- Unauthorized denial: swap API credentials only (keep registrar IDB conflict) ---
    const unauthorizedAuth = await request.post(`${A802_API_BASE}/auth/login/`, {
      data: {
        phone_number: A8_02_FIXTURE.users.unauthorized.phone,
        password: A8_02_FIXTURE.users.unauthorized.password,
      },
    });
    expect(unauthorizedAuth.ok()).toBeTruthy();
    const unauthorizedTokens = (await unauthorizedAuth.json()) as {
      access: string;
      refresh: string;
      user: { id: string | number; mobile: string; full_name: string };
    };

    const correctionsBeforeDenied = await countCorrectionDrafts(
      request,
      approver.access,
    );

    await page.evaluate(
      ({ access, refresh, user }) => {
        localStorage.setItem("auth_access_token", access);
        localStorage.setItem("auth_refresh_token", refresh);
        localStorage.setItem("auth_user", JSON.stringify(user));
        document.cookie = `auth_token=${encodeURIComponent(access)}; path=/; max-age=${7 * 24 * 60 * 60}; SameSite=Lax`;
      },
      {
        access: unauthorizedTokens.access,
        refresh: unauthorizedTokens.refresh,
        user: unauthorizedTokens.user,
      },
    );

    await page.getByTestId("v2-conflict-choice-correction").check();
    await page.getByTestId("v2-conflict-confirm").check();
    await page.getByTestId("v2-conflict-apply").click();

    await expect(
      page.getByText(/انتقال اصلاحیه مجاز نبود|Correction transfer was not permitted/i),
    ).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId("v2-conflict-card")).toBeVisible();
    await expect(page.getByTestId("v2-conflict-local")).toContainText(localNotes);

    const correctionsAfterDenied = await countCorrectionDrafts(
      request,
      approver.access,
    );
    expect(correctionsAfterDenied).toBe(correctionsBeforeDenied);

    const stillApproved = await readIndependentServerState(
      page,
      approver.access,
      "us3",
    );
    expect(stillApproved.status).toBe("approved");

    // --- Explicit correction with registrar credentials (authorized path) ---
    await page.evaluate(
      ({ access, refresh, user }) => {
        localStorage.setItem("auth_access_token", access);
        localStorage.setItem("auth_refresh_token", refresh);
        localStorage.setItem("auth_user", JSON.stringify(user));
        document.cookie = `auth_token=${encodeURIComponent(access)}; path=/; max-age=${7 * 24 * 60 * 60}; SameSite=Lax`;
      },
      {
        access: registrar.access,
        refresh: registrar.refresh,
        user: registrar.user,
      },
    );

    await page.getByTestId("v2-conflict-choice-correction").check();
    await page.getByTestId("v2-conflict-confirm").check();
    await page.getByTestId("v2-conflict-apply").click();

    await expect
      .poll(
        async () => countCorrectionDrafts(request, registrar.access),
        { timeout: 60_000 },
      )
      .toBeGreaterThan(correctionsBeforeDenied);

    // Approved source version remains approved (correction is a separate draft)
    const afterCorrection = await readIndependentServerState(
      page,
      approver.access,
      "us3",
    );
    expect(afterCorrection.status).toBe("approved");
    const { projectId, unit, scenarios } = A8_02_FIXTURE;
    const sourcePath = `${A802_API_BASE}/v1/projects/${projectId}/units/${unit}/daily-reports/`;
    const headers = { Authorization: `Bearer ${registrar.access}` };
    const history = await request.get(`${sourcePath}${scenarios.us3.reportId}/history/`, { headers });
    expect(history.ok()).toBeTruthy();
    const destination = (await history.json()).versions.find(
      (version: { supersedes?: string; status: string }) =>
        version.supersedes === scenarios.us3.reportId && version.status === "draft",
    );
    expect(destination).toBeTruthy();
    const draft = await request.get(`${sourcePath}${destination.id}/`, { headers });
    const approved = await request.get(`${sourcePath}${scenarios.us3.reportId}/`, { headers });
    expect(draft.ok() && approved.ok()).toBeTruthy();
    expect((await draft.json()).notes).toBe(localNotes);
    expect((await approved.json()).notes).not.toBe(localNotes);

    // Post-reload persistence check (SC-004): resolved conflict stays cleared, v2 correction draft & v1 approved both persist
    await page.reload();
    await expect(page.getByTestId("v2-conflict-card")).toHaveCount(0);

    await page.goto(unitReportPath("us3"));
    await expect(page.getByTestId("unit-report-general-notes")).toBeVisible({
      timeout: 60_000,
    });
    await page.reload();
    await expect(page.getByTestId("unit-report-general-notes")).toHaveValue(localNotes, {
      timeout: 60_000,
    });

    const draftAfterReload = await request.get(`${sourcePath}${destination.id}/`, { headers });
    const approvedAfterReload = await request.get(`${sourcePath}${scenarios.us3.reportId}/`, {
      headers,
    });
    expect(draftAfterReload.ok() && approvedAfterReload.ok()).toBeTruthy();
    const draftJsonAfterReload = await draftAfterReload.json();
    const approvedJsonAfterReload = await approvedAfterReload.json();
    expect(draftJsonAfterReload.status).toBe("draft");
    expect(draftJsonAfterReload.notes).toBe(localNotes);
    expect(approvedJsonAfterReload.status).toBe("approved");
    expect(approvedJsonAfterReload.notes).not.toBe(localNotes);

    assertNoSecrets({
      stillApproved,
      afterCorrection,
      traffic: traffic.entries,
    });

    traffic.dispose();
  });
});

async function countCorrectionDrafts(
  request: import("@playwright/test").APIRequestContext,
  accessToken: string,
): Promise<number> {
  const { projectId, unit, scenarios } = A8_02_FIXTURE;
  const reportId = scenarios.us3.reportId;
  const history = await request.get(
    `${A802_API_BASE}/v1/projects/${projectId}/units/${unit}/daily-reports/${reportId}/history/`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  );
  if (!history.ok()) return 0;
  const body = (await history.json()) as {
    versions?: Array<{
      id?: string;
      status?: string;
      supersedes?: string | null;
      version_number?: number;
    }>;
  };
  const versions = body.versions ?? [];
  return versions.filter(
    (v) =>
      v.status === "draft" &&
      (v.supersedes === reportId ||
        (typeof v.version_number === "number" && v.version_number > 1)),
  ).length;
}
