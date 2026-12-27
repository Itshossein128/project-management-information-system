import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import { E2E_USERS, getE2ECredentials } from "./auth";

const API_BASE = "http://127.0.0.1:8000/api";

async function authHeaders(page: Page): Promise<Record<string, string>> {
  // Prefer storageState-style read; fall back after ensuring a document is loaded.
  let access = await page
    .evaluate(() => localStorage.getItem("auth_access_token"))
    .catch(() => null);
  if (!access) {
    await page.goto("/projects", { waitUntil: "domcontentloaded" });
    access = await page.evaluate(() => localStorage.getItem("auth_access_token"));
  }
  if (!access) throw new Error("authHeaders requires loginAs first");
  return {
    Authorization: `Bearer ${access}`,
    "Content-Type": "application/json",
  };
}

/**
 * Add a distinct, project-scoped approver to a disposable E2E project.
 * Use real API membership and authentication; never change separation-of-duties rules.
 */
export async function reportApproverHeaders(page: Page, projectId: string): Promise<Record<string, string>> {
  const approver = await getE2ECredentials(page, E2E_USERS.approver);
  const headers = await authHeaders(page);
  if (headers.Authorization === `Bearer ${approver.access}`) {
    throw new Error("Use the preparer session to assign a different report approver");
  }
  const roles = await page.request.get(`${API_BASE}/v1/roles/`, { headers });
  if (!roles.ok()) throw new Error(`List E2E roles: ${roles.status()} ${await roles.text()}`);
  const manager = ((await roles.json()) as { id: string; role_name: string }[])
    .find((role) => role.role_name === "project_manager");
  if (!manager) throw new Error("Missing seeded project_manager role");
  const member = await page.request.post(`${API_BASE}/v1/projects/${projectId}/members/`, {
    headers,
    data: { user_id: approver.user.id, role_ids: [manager.id] },
  });
  if (!member.ok() && !(member.status() === 409
    && (await member.json()).error?.code === "already_member")) {
    throw new Error(`Assign E2E report approver: ${member.status()} ${await member.text()}`);
  }
  return { Authorization: `Bearer ${approver.access}`, "Content-Type": "application/json" };
}

/** Create a project via API (authenticated) and return its `/projects/{uuid}` base path. */
export async function createProjectViaApi(page: Page): Promise<string> {
  const code = `s3-${Date.now()}`;
  const res = await page.request.post(`${API_BASE}/v1/projects/`, {
    headers: await authHeaders(page),
    data: {
      project_code: code,
      project_name: `Sprint3 ${code}`,
      employer: "E2E Employer",
      start_date: "2026-01-01",
    },
  });
  if (!res.ok()) {
    throw new Error(`createProjectViaApi failed: ${res.status()} ${await res.text()}`);
  }
  const body = (await res.json()) as { id?: string; project_id?: string };
  const id = body.project_id ?? body.id;
  if (!id) throw new Error(`createProjectViaApi missing id: ${JSON.stringify(body)}`);
  return `/projects/${id}`;
}

/** Create a root WBS node via API. Returns the node id. */
export async function createRootWbs(
  page: Page,
  projectBasePath: string,
  opts: { code?: string; name?: string } = {},
): Promise<string> {
  const projectId = projectBasePath.split("/").pop();
  if (!projectId) throw new Error("invalid projectBasePath");
  const headers = await authHeaders(page);
  let res = await page.request.post(`${API_BASE}/v1/projects/${projectId}/wbs/`, {
    headers,
    data: {
      wbs_code: opts.code ?? "1",
      wbs_name: opts.name ?? "Root Phase",
    },
  });
  if (!res.ok()) {
    await new Promise((r) => setTimeout(r, 200));
    res = await page.request.post(`${API_BASE}/v1/projects/${projectId}/wbs/`, {
      headers,
      data: {
        wbs_code: opts.code ?? "1",
        wbs_name: opts.name ?? "Root Phase",
      },
    });
  }
  if (!res.ok()) {
    throw new Error(`createRootWbs failed: ${res.status()} ${await res.text()}`);
  }
  const body = (await res.json()) as { wbs_id: string };
  return body.wbs_id;
}

/** Create a child WBS node via API. */
export async function createChildWbs(
  page: Page,
  projectBasePath: string,
  parentId: string,
  opts: { code: string; name: string },
): Promise<string> {
  const projectId = projectBasePath.split("/").pop();
  if (!projectId) throw new Error("invalid projectBasePath");
  const res = await page.request.post(`${API_BASE}/v1/projects/${projectId}/wbs/`, {
    headers: await authHeaders(page),
    data: {
      parent_id: parentId,
      wbs_code: opts.code,
      wbs_name: opts.name,
    },
  });
  if (!res.ok()) {
    throw new Error(`createChildWbs failed: ${res.status()} ${await res.text()}`);
  }
  const body = (await res.json()) as { wbs_id: string };
  return body.wbs_id;
}

/** Move a WBS node under a new parent (reparent as sorted_child). */
export async function moveWbsViaApi(
  page: Page,
  projectBasePath: string,
  wbsId: string,
  newParentId: string,
): Promise<void> {
  const projectId = projectBasePath.split("/").pop();
  if (!projectId) throw new Error("invalid projectBasePath");
  const res = await page.request.post(
    `${API_BASE}/v1/projects/${projectId}/wbs/${wbsId}/move/`,
    {
      headers: await authHeaders(page),
      data: { new_parent_id: newParentId, position: "sorted_child" },
    },
  );
  if (!res.ok()) {
    throw new Error(`moveWbsViaApi failed: ${res.status()} ${await res.text()}`);
  }
}

/** Upsert a budget row via API. */
export async function createBudgetViaApi(
  page: Page,
  projectBasePath: string,
  opts: {
    wbsId?: string;
    activityId?: string;
    costCategory?: string;
    budgetAmount: number;
  },
): Promise<void> {
  const projectId = projectBasePath.split("/").pop();
  if (!projectId) throw new Error("invalid projectBasePath");
  const res = await page.request.post(`${API_BASE}/v1/projects/${projectId}/budgets/bulk/`, {
    headers: await authHeaders(page),
    data: [
      {
        wbs: opts.wbsId ?? null,
        activity: opts.activityId ?? null,
        cost_category: opts.costCategory ?? "labor",
        budget_amount: opts.budgetAmount,
      },
    ],
  });
  if (!res.ok()) {
    throw new Error(`createBudgetViaApi failed: ${res.status()} ${await res.text()}`);
  }
}

/** Submit + approve a draft project so protected-field CR rules apply. */
export async function activateProjectViaApi(
  page: Page,
  projectBasePath: string,
): Promise<void> {
  const projectId = projectBasePath.split("/").pop();
  if (!projectId) throw new Error("invalid projectBasePath");
  const headers = await authHeaders(page);
  const patch = await page.request.patch(`${API_BASE}/v1/projects/${projectId}/`, {
    headers,
    data: {
      scope_description: "E2E activation scope",
      contract_amount: "1000000",
    },
  });
  if (!patch.ok()) {
    throw new Error(`activateProjectViaApi patch failed: ${patch.status()} ${await patch.text()}`);
  }
  const submit = await page.request.post(
    `${API_BASE}/v1/projects/${projectId}/submit/`,
    { headers },
  );
  if (!submit.ok()) {
    throw new Error(`activateProjectViaApi submit failed: ${submit.status()} ${await submit.text()}`);
  }
  const approve = await page.request.post(
    `${API_BASE}/v1/projects/${projectId}/approve/`,
    { headers },
  );
  if (!approve.ok()) {
    throw new Error(
      `activateProjectViaApi approve failed: ${approve.status()} ${await approve.text()}`,
    );
  }
}

/** Disable or enable a project capability via API. */
export async function updateCapabilityViaApi(
  page: Page,
  projectBasePath: string,
  capabilityKey: string,
  enabled: boolean,
): Promise<void> {
  const projectId = projectBasePath.split("/").pop();
  if (!projectId) throw new Error("invalid projectBasePath");
  const res = await page.request.patch(
    `${API_BASE}/v1/projects/${projectId}/capabilities/${capabilityKey}/`,
    {
      headers: await authHeaders(page),
      data: {
        enabled,
        mode: enabled ? "optional" : "disabled",
      },
    },
  );
  if (!res.ok()) {
    throw new Error(
      `updateCapabilityViaApi failed: ${res.status()} ${await res.text()}`,
    );
  }
}

/** Create an active fiscal period lock via API. */
export async function createFiscalLockViaApi(
  page: Page,
  projectBasePath: string,
  opts: {
    periodStart?: string;
    periodEnd?: string;
    reason?: string;
  } = {},
): Promise<string> {
  const projectId = projectBasePath.split("/").pop();
  if (!projectId) throw new Error("invalid projectBasePath");
  const res = await page.request.post(
    `${API_BASE}/v1/projects/${projectId}/fiscal-period-locks/`,
    {
      headers: await authHeaders(page),
      data: {
        period_start: opts.periodStart ?? "2020-01-01",
        period_end: opts.periodEnd ?? "2030-12-31",
        reason: opts.reason ?? "E2E fiscal lock",
      },
    },
  );
  if (!res.ok()) {
    throw new Error(
      `createFiscalLockViaApi failed: ${res.status()} ${await res.text()}`,
    );
  }
  const body = (await res.json()) as { id?: string };
  if (!body.id) {
    throw new Error(`createFiscalLockViaApi missing id: ${JSON.stringify(body)}`);
  }
  return body.id;
}

/** Create an actual cost via API. Returns cost id. */
export async function createActualCostViaApi(
  page: Page,
  projectBasePath: string,
  opts: {
    costDate?: string;
    costCategory?: string;
    amount: number;
    wbsId?: string;
    activityId?: string;
    description?: string;
  },
): Promise<string> {
  const projectId = projectBasePath.split("/").pop();
  if (!projectId) throw new Error("invalid projectBasePath");
  const res = await page.request.post(`${API_BASE}/v1/projects/${projectId}/costs/`, {
    headers: await authHeaders(page),
    data: {
      cost_date: opts.costDate ?? "2026-01-15",
      cost_category: opts.costCategory ?? "labor",
      amount: opts.amount,
      wbs: opts.wbsId ?? null,
      activity: opts.activityId ?? null,
      description: opts.description ?? "E2E actual cost",
    },
  });
  if (!res.ok()) {
    throw new Error(`createActualCostViaApi failed: ${res.status()} ${await res.text()}`);
  }
  const body = (await res.json()) as { id?: string };
  if (!body.id) throw new Error(`createActualCostViaApi missing id: ${JSON.stringify(body)}`);
  return body.id;
}

/** Create an activity via API. Returns activity id. */
export async function createActivityViaApi(
  page: Page,
  projectBasePath: string,
  opts: { code: string; name: string; wbsId: string; totalQuantity?: number },
): Promise<string> {
  const projectId = projectBasePath.split("/").pop();
  if (!projectId) throw new Error("invalid projectBasePath");
  const res = await page.request.post(`${API_BASE}/v1/projects/${projectId}/activities/`, {
    headers: await authHeaders(page),
    data: {
      activity_code: opts.code,
      activity_name: opts.name,
      wbs_id: opts.wbsId,
      status: "not_started",
      ...(opts.totalQuantity != null ? { total_quantity: opts.totalQuantity } : {}),
    },
  });
  if (!res.ok()) {
    throw new Error(`createActivityViaApi failed: ${res.status()} ${await res.text()}`);
  }
  const body = (await res.json()) as { activity_id?: string; id?: string };
  const id = body.activity_id ?? body.id;
  if (!id) throw new Error(`createActivityViaApi missing id: ${JSON.stringify(body)}`);
  return id;
}

/**
 * Seed a legacy report for form/validation coverage. The legacy create endpoint
 * was retired, so this fixture only uses the explicitly selected local test DB.
 */
export async function createLegacyReportFixture(page: Page, projectId: string): Promise<string> {
  const database = new URL(process.env.DATABASE_URL ?? "postgres://localhost/");
  if (!["127.0.0.1", "localhost"].includes(database.hostname)
    || !["/ipcas_e2e", "/ipcas_test"].includes(database.pathname)) {
    throw new Error("Legacy report fixture requires a disposable local E2E database");
  }
  const actor = await getE2ECredentials(page, E2E_USERS.admin);
  const root = fileURLToPath(new URL("../../../..", import.meta.url));
  return execFileSync("./apps/api/.venv/bin/python", ["apps/api/core/manage.py", "shell", "-c", [
    "import os",
    "from datetime import date",
    "from field_reports.models import DailyReport",
    "actor = os.environ['E2E_FIXTURE_ACTOR']",
    "print(DailyReport.objects.create(project_id=os.environ['E2E_FIXTURE_PROJECT'], report_date=date(2025, 7, 17), created_by_id=actor, updated_by_id=actor, weather_condition='clear').pk)",
  ].join("\n")], {
    cwd: root,
    encoding: "utf8",
    env: { ...process.env, E2E_FIXTURE_PROJECT: projectId, E2E_FIXTURE_ACTOR: String(actor.user.id) },
  }).trim();
}

/** Configure and approve an activity's measurement method so linked daily reports can be approved. */
export async function approveActivityMeasurementViaApi(
  page: Page,
  projectBasePath: string,
  activityId: string,
): Promise<void> {
  const projectId = projectBasePath.split("/").pop();
  if (!projectId) throw new Error("invalid projectBasePath");
  const headers = await authHeaders(page);
  const measurementUrl = `${API_BASE}/v1/projects/${projectId}/activities/${activityId}/measurement/`;
  const patchRes = await page.request.patch(measurementUrl, {
    headers,
    data: { method: "evidence_based", evidence_rules: "E2E fixture measurement" },
  });
  if (!patchRes.ok()) {
    throw new Error(
      `approveActivityMeasurementViaApi patch failed: ${patchRes.status()} ${await patchRes.text()}`,
    );
  }
  const approveRes = await page.request.post(`${measurementUrl}approve/`, {
    headers,
    data: {},
  });
  if (!approveRes.ok()) {
    throw new Error(
      `approveActivityMeasurementViaApi approve failed: ${approveRes.status()} ${await approveRes.text()}`,
    );
  }
}

/**
 * Ensure project daily summary for a date (auto-aggregation) and seed via specialty sub-report.
 * Returns the project daily report id. Blank POST /daily-reports/ is retired.
 */
export async function createDailyReportViaApi(
  page: Page,
  projectBasePath: string,
  opts: {
    reportDate?: string;
    shift?: "day" | "night" | "full";
    activityId?: string;
    activityDescription?: string;
    quantity?: number;
    discipline?: string;
  } = {},
): Promise<string> {
  const projectId = projectBasePath.split("/").pop();
  if (!projectId) throw new Error("invalid projectBasePath");
  const headers = await authHeaders(page);
  const reportDate = opts.reportDate ?? "1404/04/26";

  if (opts.activityId) {
    await approveActivityMeasurementViaApi(page, projectBasePath, opts.activityId);
  }

  const unit = opts.discipline === "electrical" ? "electrical" : opts.discipline === "mechanical" ? "mechanical" : "buildings";
  const openRes = await page.request.post(`${API_BASE}/v1/projects/${projectId}/units/${unit}/daily-reports/open/`, {
    headers,
    data: {
      report_date: reportDate,
    },
  });
  if (!openRes.ok()) {
    throw new Error(`createDailyReportViaApi open unit-report failed: ${openRes.status()} ${await openRes.text()}`);
  }
  const reportData = (await openRes.json()) as { id?: string };
  const unitReportId = reportData.id;
  if (!unitReportId) throw new Error(`createDailyReportViaApi missing report id: ${JSON.stringify(reportData)}`);

  const updateRes = await page.request.patch(
    `${API_BASE}/v1/projects/${projectId}/units/${unit}/daily-reports/${unitReportId}/`,
    {
      headers,
      data: {
        weather_condition: "clear",
        activities: [
          {
            row_number: 1,
            shift: "shift_1",
            worker_count: 2,
            activity_description: opts.activityDescription ?? "E2E activity row",
            activity_ref: opts.activityId ?? null,
            unit: "m3",
            quantity: opts.quantity ?? 10,
          },
        ],
      },
    },
  );
  if (!updateRes.ok()) {
    throw new Error(`createDailyReportViaApi patch failed: ${updateRes.status()} ${await updateRes.text()}`);
  }

  const submitRes = await page.request.post(
    `${API_BASE}/v1/projects/${projectId}/units/${unit}/daily-reports/${unitReportId}/submit/`,
    { headers },
  );
  if (!submitRes.ok()) {
    throw new Error(
      `createDailyReportViaApi submit failed: ${submitRes.status()} ${await submitRes.text()}`,
    );
  }

  const approveRes = await page.request.post(
    `${API_BASE}/v1/projects/${projectId}/units/${unit}/daily-reports/${unitReportId}/approve/`,
    { headers: await reportApproverHeaders(page, projectId) },
  );
  if (!approveRes.ok()) {
    throw new Error(
      `createDailyReportViaApi approve failed: ${approveRes.status()} ${await approveRes.text()}`,
    );
  }

  const ensureRes = await page.request.get(
    `${API_BASE}/v1/projects/${projectId}/daily-reports/by-date/?date=${encodeURIComponent(reportDate)}`,
    { headers },
  );
  if (!ensureRes.ok()) {
    throw new Error(`createDailyReportViaApi by-date failed: ${ensureRes.status()} ${await ensureRes.text()}`);
  }
  const ensured = (await ensureRes.json()) as { report_id?: string; id?: string };
  const reportId = ensured.report_id ?? ensured.id;
  if (!reportId) {
    throw new Error(`createDailyReportViaApi missing report id: ${JSON.stringify(ensured)}`);
  }
  return reportId;
}
