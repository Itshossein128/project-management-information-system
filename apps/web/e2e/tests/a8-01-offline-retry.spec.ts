import { test, expect as baseExpect, type Page } from "@playwright/test";
import {
  A8_01_FIXTURE,
  A801_API_BASE,
  cleanupA801TestDates,
  getA8UserAuth,
  loginAsA8User,
  openAndRebuildDailyReportViaApi,
  openUnitReportViaApi,
  readOfflineOperations,
  suppressA801Tours,
} from "../fixtures/a8-01-reconciliation";

const expect = baseExpect.configure({ timeout: 45_000 });

interface SyncV2ResultItem {
  operation_id: string;
  outcome: string;
  target?: { server_id?: string | null; report_id?: string | null; client_id?: string | null };
}

async function queueActivityRowOffline(
  page: Page,
  opts: { description: string; quantity: string },
) {
  await expect(page.getByTestId("unit-activity-row-form")).toBeVisible();
  await page.locator("#select-unitActivityRef").click();
  await page.locator("#input-unitActivityRefSearch").fill("ACT-A8-A");
  const option = page.locator(`#option-unitActivityRef-${A8_01_FIXTURE.expected.activityA.id}`);
  await option.click();
  await page.locator("#input-unitActivityDescription").fill(opts.description);
  await page.locator("#input-unitActivityQuantity").fill(opts.quantity);
  await page.getByTestId("save-unit-activity-row-btn").click();
  await expect(
    page.getByTestId("unit-activity-row").filter({ hasText: opts.description }),
  ).toBeVisible();
}

test.describe("A.8.01 Offline Retry and Idempotency Journey (US2 — FR-007, SC-003)", () => {
  test.setTimeout(240_000);

  test("Case A (pre-send transport abort): replays same operation_id into 1 persisted row & 1 receipt across reload", async ({
    page,
    context,
    request,
  }) => {
    const { projectId, isolatedDates } = A8_01_FIXTURE;
    const testDate = isolatedDates.us2PreSend; // 2027-05-24
    cleanupA801TestDates([testDate]);

    await suppressA801Tours(page);

    const submitter = await loginAsA8User(page, "submitter");
    const headers = { Authorization: `Bearer ${submitter.access}` };
    const report = await openUnitReportViaApi(request, submitter.access, "buildings", testDate);

    try {
      await page.goto(`/projects/${projectId}/buildings?date=${testDate}`);
      await expect(page.getByTestId("unit-report-sections-tabs")).toBeVisible();

      // Queue a real activity row while offline
      await context.setOffline(true);
      const description = "A801-US2-CASE-A-PRE-SEND";
      await queueActivityRowOffline(page, { description, quantity: "0.25" });

      const pendingOps = (await readOfflineOperations(page)).filter(
        (op) => op.status === "pending" && op.target_type === "activities",
      );
      expect(pendingOps).toHaveLength(1);
      const operationId = pendingOps[0]!.operation_id;

      // Intercept real v2 sync endpoint: abort attempt 1 BEFORE it reaches the server
      const attemptOperationIds: string[][] = [];
      let secondAttemptResult: SyncV2ResultItem | undefined;
      await context.route(`**/api/v1/projects/${projectId}/daily-reports/sync-operations/v2/`, async (route) => {
        const body = route.request().postDataJSON() as {
          operations?: Array<{ operation_id: string }>;
        };
        const ids = (body?.operations ?? []).map((op) => op.operation_id);
        attemptOperationIds.push(ids);
        if (attemptOperationIds.length === 1) {
          await route.abort("failed");
          return;
        }
        const response = await route.fetch();
        const json = (await response.json()) as { results?: SyncV2ResultItem[] };
        secondAttemptResult = json.results?.find((r) => r.operation_id === operationId);
        await route.fulfill({ response });
      });

      // Reconnect #1 -> aborted before server receipt
      await context.setOffline(false);
      await expect.poll(() => attemptOperationIds.length).toBeGreaterThanOrEqual(1);

      // Operation remains pending and server still has 0 activity rows
      const opsAfterAbort = await readOfflineOperations(page);
      expect(opsAfterAbort.find((op) => op.operation_id === operationId)?.status).toBe("pending");
      const rowsBeforeRetryRes = await request.get(
        `${A801_API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/${report.id}/activities/`,
        { headers },
      );
      expect(rowsBeforeRetryRes.ok()).toBeTruthy();
      const rowsBeforeRetry = await rowsBeforeRetryRes.json();
      expect(Array.isArray(rowsBeforeRetry) ? rowsBeforeRetry : rowsBeforeRetry.results).toHaveLength(0);

      // Reconnect #2 -> retries with the EXACT SAME immutable operation_id
      await context.setOffline(true);
      await context.setOffline(false);

      await expect
        .poll(async () => {
          const ops = await readOfflineOperations(page);
          return ops.find((op) => op.operation_id === operationId)?.status ?? "";
        })
        .toBe("synced");

      expect(attemptOperationIds.length).toBeGreaterThanOrEqual(2);
      expect(attemptOperationIds[0]).toContain(operationId);
      expect(attemptOperationIds[1]).toContain(operationId);
      expect(secondAttemptResult?.outcome).toBe("success");
      const serverRowId = secondAttemptResult?.target?.server_id;
      expect(serverRowId).toBeTruthy();

      // Verify exactly 1 persisted row on server and after browser reload
      const rowsAfterRes = await request.get(
        `${A801_API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/${report.id}/activities/`,
        { headers },
      );
      expect(rowsAfterRes.ok()).toBeTruthy();
      const rowsAfterBody = await rowsAfterRes.json();
      const rowsAfter = Array.isArray(rowsAfterBody) ? rowsAfterBody : rowsAfterBody.results;
      expect(rowsAfter).toHaveLength(1);
      expect(rowsAfter[0].id).toBe(serverRowId);
      expect(rowsAfter[0].activity_description).toBe(description);

      await page.reload();
      await expect(page.getByTestId("unit-activity-row").filter({ hasText: description })).toHaveCount(1);
    } finally {
      cleanupA801TestDates([testDate]);
    }
  });

  test("Case B (post-commit lost response): replay returns same receipt & server row and contributes once to daily & progress after reload", async ({
    page,
    context,
    request,
  }) => {
    const { projectId, isolatedDates } = A8_01_FIXTURE;
    const testDate = isolatedDates.us2PostCommit; // 2027-05-25
    cleanupA801TestDates([testDate]);

    await suppressA801Tours(page);

    const submitter = await loginAsA8User(page, "submitter");
    const approver = await getA8UserAuth(request, "approver");
    const submitterHeaders = { Authorization: `Bearer ${submitter.access}` };
    const approverHeaders = { Authorization: `Bearer ${approver.access}` };
    const report = await openUnitReportViaApi(request, submitter.access, "buildings", testDate);

    try {
      await page.goto(`/projects/${projectId}/buildings?date=${testDate}`);
      await expect(page.getByTestId("unit-report-sections-tabs")).toBeVisible();

      // Queue real activity row offline: ACT-A8-A qty = 0.50
      await context.setOffline(true);
      const description = "A801-US2-CASE-B-LOST-RESPONSE";
      await queueActivityRowOffline(page, { description, quantity: "0.50" });

      const pendingOps = (await readOfflineOperations(page)).filter(
        (op) => op.status === "pending" && op.target_type === "activities",
      );
      expect(pendingOps).toHaveLength(1);
      const operationId = pendingOps[0]!.operation_id;

      // Attempt 1: forward to REAL server (commits row + receipt), then DROP response to browser!
      // Attempt 2: forward to REAL server (idempotent replay), return SAME receipt & server_id!
      const attemptOperationIds: string[][] = [];
      let committedFirstReceipt: SyncV2ResultItem | undefined;
      let replayedSecondReceipt: SyncV2ResultItem | undefined;

      await context.route(`**/api/v1/projects/${projectId}/daily-reports/sync-operations/v2/`, async (route) => {
        const body = route.request().postDataJSON() as {
          operations?: Array<{ operation_id: string }>;
        };
        const ids = (body?.operations ?? []).map((op) => op.operation_id);
        attemptOperationIds.push(ids);

        const response = await route.fetch();
        const json = (await response.json()) as { results?: SyncV2ResultItem[] };
        const matched = json.results?.find((r) => r.operation_id === operationId);

        if (attemptOperationIds.length === 1) {
          committedFirstReceipt = matched;
          await route.abort("failed");
          return;
        }
        replayedSecondReceipt = matched;
        await route.fulfill({ response });
      });

      // Reconnect #1 -> server commits, browser loses response
      await context.setOffline(false);
      await expect.poll(() => committedFirstReceipt?.outcome ?? "").toBe("success");
      expect(committedFirstReceipt?.target?.server_id).toBeTruthy();

      // Browser still sees operation as pending because response was lost
      expect((await readOfflineOperations(page)).find((op) => op.operation_id === operationId)?.status).toBe(
        "pending",
      );

      // Reconnect #2 -> replays exact same operation_id -> receives identical receipt & server_id
      await context.setOffline(true);
      await context.setOffline(false);
      await expect
        .poll(async () => {
          const ops = await readOfflineOperations(page);
          return ops.find((op) => op.operation_id === operationId)?.status ?? "";
        })
        .toBe("synced");

      expect(attemptOperationIds[0]).toContain(operationId);
      expect(attemptOperationIds[1]).toContain(operationId);
      expect(replayedSecondReceipt?.outcome).toBe("success");
      expect(replayedSecondReceipt?.operation_id).toBe(committedFirstReceipt?.operation_id);
      expect(replayedSecondReceipt?.target?.server_id).toBe(committedFirstReceipt?.target?.server_id);

      // Independent server verification: EXACTLY 1 unit activity row (zero duplication)
      const unitRowsRes = await request.get(
        `${A801_API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/${report.id}/activities/`,
        { headers: submitterHeaders },
      );
      expect(unitRowsRes.ok()).toBeTruthy();
      const unitRowsBody = await unitRowsRes.json();
      const unitRows = Array.isArray(unitRowsBody) ? unitRowsBody : unitRowsBody.results;
      expect(unitRows).toHaveLength(1);
      expect(unitRows[0].id).toBe(committedFirstReceipt?.target?.server_id);
      expect(Number(unitRows[0].quantity)).toBe(0.5);

      await page.reload();
      await expect(page.getByTestId("unit-activity-row").filter({ hasText: description })).toHaveCount(1);

      // Complete online workflow: submit unit -> rebuild/submit daily -> approve daily as separate actor
      expect(
        (
          await request.post(
            `${A801_API_BASE}/v1/projects/${projectId}/units/buildings/daily-reports/${report.id}/submit/`,
            { headers: submitterHeaders },
          )
        ).ok(),
      ).toBeTruthy();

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

      // Verify reconciled progress on 2027-05-25 includes 0.50 ONCE:
      // ACT-A8-A cumulative = 1.00 (2027-05-22) + 0.50 (2027-05-25) = 1.50 / 2.00 = 75%
      // Official progress = 0.55 * 75 + 0.45 * 100 = 41.25 + 45 = 86.25% (NOT 100% duplicate!)
      await loginAsA8User(page, "controller");
      await page.goto(`/projects/${projectId}/progress?as_of=${testDate}`);
      const card = page.getByTestId("progress-reconciliation-card");
      const value = card.getByTestId("reconciled-progress-value");
      await expect(value).toHaveAttribute("data-value", "86.25");

      // Reload confirms persisted single contribution & lineage
      await page.reload();
      await expect(value).toHaveAttribute("data-value", "86.25");
      const actA = card.locator("details").filter({ hasText: "ACT-A8-A" });
      await actA.locator("summary").click();
      const matchingLinks = actA
        .getByTestId("reconciliation-unit-source-link")
        .filter({ has: page.locator(`[href*="${report.id}"]`) });
      // Also check via attribute directly
      const allUnitHrefs = await actA
        .getByTestId("reconciliation-unit-source-link")
        .evaluateAll((els) => els.map((el) => el.getAttribute("href") ?? ""));
      expect(allUnitHrefs.filter((href) => href.includes(report.id))).toHaveLength(1);
      void matchingLinks;
    } finally {
      cleanupA801TestDates([testDate]);
    }
  });
});
