/**
 * Feature 037 — US8: an abandoned syncing operation is recoverable (T062).
 */
import { expect, test, chromium, type Page } from "@playwright/test";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { E2E_USERS, loginAs } from "../helpers/auth";
import { createProjectViaApi } from "../helpers/project";
import { markToursSeen } from "../helpers/tour";

const API_BASE = "http://127.0.0.1:8000/api";

test.describe("US8 — interrupted sync (T062)", () => {
  test.setTimeout(180_000);

  test("reopens the same profile and does not leave the operation syncing forever", async () => {
    const profileDir = mkdtempSync(join(tmpdir(), "velora-us8-"));
    const context = await chromium.launchPersistentContext(profileDir, { baseURL: "http://127.0.0.1:5173" });
    const page = context.pages()[0] ?? (await context.newPage());
    await markToursSeen(
      page,
      "department-electrical",
      "unit-report-activities",
      "unit-report-measurement-error",
    );
    await loginAs(page, E2E_USERS.admin);
    const projectBase = await createProjectViaApi(page);
    const projectId = projectBase.split("/").pop() ?? "";
    const date = "2026-10-27";
    await page.goto(`${projectBase}/electrical?date=${date}`);
    const actorId = await page.evaluate(() => {
      const raw = localStorage.getItem("auth_user");
      const parsed = raw ? (JSON.parse(raw) as { id?: string | number }) : {};
      return parsed.id == null ? "" : String(parsed.id);
    });
    await page.evaluate(async ({ actorId, projectId, date }) => {
      const module = await import("/src/app/lib/offlineDB.ts");
      const localReportId = crypto.randomUUID();
      await module.saveLocalSnapshot({
        local_report_id: localReportId,
        actor_id: actorId,
        project_id: projectId,
        unit: "electrical",
        report_date: date,
        status: "draft",
        base_header: {},
        base_rows: {},
        overlay_header: { notes: "recover me" },
        overlay_rows: {},
        tombstones: {},
        field_errors: {},
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      });
      await module.saveOperation({
        operation_id: crypto.randomUUID(),
        local_report_id: localReportId,
        actor_id: actorId,
        project_id: projectId,
        unit: "electrical",
        operation_kind: "create_report",
        target_type: "header",
        payload: { form_code: "RECOVER" },
        predecessor_ids: [],
        created_at: new Date().toISOString(),
        status: "syncing",
      });
    }, { actorId, projectId, date });
    await context.close();

    const reopened = await chromium.launchPersistentContext(profileDir, { baseURL: "http://127.0.0.1:5173" });
    const page2 = reopened.pages()[0] ?? (await reopened.newPage());
    await page2.goto(`${projectBase}/electrical?date=${date}`);
    await expect.poll(async () => page2.evaluate(async () => {
      const module = await import("/src/app/lib/offlineDB.ts");
      const db = await module.initDB();
      const ops = await db.getAll("offline_operations");
      return ops.filter((item: { status: string }) => item.status === "syncing").length;
    })).toBe(0);
    const notes = await page2.evaluate(async () => {
      const module = await import("/src/app/lib/offlineDB.ts");
      const db = await module.initDB();
      const snapshots = await db.getAll("local_snapshots");
      return snapshots[0]?.overlay_header?.notes ?? "";
    });
    expect(notes).toBe("recover me");
    await reopened.close();
  });

  test("two tabs recover the same operation after a committed response is lost", async ({ page, context }) => {
    await markToursSeen(
      page,
      "department-electrical",
      "unit-report-activities",
      "unit-report-measurement-error",
    );
    await loginAs(page, E2E_USERS.admin);
    const projectBase = await createProjectViaApi(page);
    const projectId = projectBase.split("/").at(-1)!;
    const reportDate = "2026-10-28";
    const unitPage = `${projectBase}/electrical?date=${reportDate}`;
    const otherTab = await context.newPage();
    await Promise.all([page.goto(unitPage), otherTab.goto(unitPage)]);
    for (const tab of [page, otherTab]) {
      await expect(tab.getByRole("region", { name: /گزارش روزانه واحد|unit daily report/i })).toBeVisible();
    }

    const { actorId, access } = await page.evaluate(async () => {
      await import("/src/app/lib/offlineDB.ts");
      return {
        actorId: String(JSON.parse(localStorage.getItem("auth_user")!).id),
        access: localStorage.getItem("auth_access_token"),
      };
    });
    await context.setOffline(true);
    const operationId = await page.evaluate(async ({ projectId, reportDate, actorId }) => {
      const db = await import("/src/app/lib/offlineDB.ts");
      const localReportId = crypto.randomUUID();
      const operationId = crypto.randomUUID();
      const now = new Date().toISOString();
      await db.saveLocalSnapshot({
        local_report_id: localReportId, actor_id: actorId, project_id: projectId,
        unit: "electrical", report_date: reportDate, status: "draft", base_header: {},
        base_rows: {}, overlay_header: { form_code: "RECOVER-RECEIPT" }, overlay_rows: {},
        tombstones: {}, field_errors: {}, created_at: now, updated_at: now,
      });
      await db.saveOperation({
        operation_id: operationId, local_report_id: localReportId, actor_id: actorId,
        project_id: projectId, unit: "electrical", operation_kind: "create_report",
        target_type: "header", payload: { form_code: "RECOVER-RECEIPT" },
        predecessor_ids: [], created_at: now, status: "pending",
      });
      return operationId;
    }, { projectId, reportDate, actorId });

    const attempts: Array<{ operationIds: string[]; tab: Page }> = [];
    let firstReportId: string | undefined;
    await context.route(`**/projects/${projectId}/daily-reports/sync-operations/v2/`, async (route) => {
      const operations = route.request().postDataJSON().operations as Array<{ operation_id: string }>;
      attempts.push({ operationIds: operations.map(({ operation_id }) => operation_id), tab: route.request().frame().page() });
      if (attempts.length !== 1) return route.continue();
      const response = await route.fetch();
      const receipt = (await response.json()).results?.[0];
      await route.abort();
      firstReportId = receipt?.target?.report_id;
    });
    await context.setOffline(false);
    await expect.poll(() => firstReportId).toBeTruthy();
    const queued = () => page.evaluate(async (id) => {
      const db = await import("/src/app/lib/offlineDB.ts");
      return db.getOperation(id);
    }, operationId);
    expect((await queued())?.status).toBe("pending");

    await context.setOffline(true);
    await context.setOffline(false);
    await expect.poll(async () => (await queued())?.status).toBe("synced");
    expect(attempts.map(({ operationIds }) => operationIds)).toEqual([[operationId], [operationId]]);
    expect(attempts[1].tab).toBe(attempts[0].tab);
    expect((await queued())?.result).toMatchObject({ operationId, serverId: firstReportId });
    const current = await page.request.get(
      `${API_BASE}/v1/projects/${projectId}/units/electrical/daily-reports/current/?date=${reportDate}`,
      { headers: { Authorization: `Bearer ${access}` } },
    );
    await expect(current).toBeOK();
    expect(await current.json()).toMatchObject({ id: firstReportId, version_number: 1 });
    const history = await page.request.get(
      `${API_BASE}/v1/projects/${projectId}/units/electrical/daily-reports/${firstReportId}/history/`,
      { headers: { Authorization: `Bearer ${access}` } },
    );
    await expect(history).toBeOK();
    expect((await history.json()).versions).toMatchObject([{ id: firstReportId, version_number: 1 }]);
  });
});
