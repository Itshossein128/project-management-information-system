import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { APIRequestContext, Page } from "@playwright/test";

export const A801_API_BASE = process.env.A801_API_BASE_URL ?? "http://127.0.0.1:8000/api";
const credentialFile = process.env.A801_TEST_CREDENTIALS_FILE;

export const A8_01_FIXTURE = {
  projectId: "a8010000-0000-0000-0000-000000000001",
  projectCode: "SIM-A8-01",
  projectName: "[SYNTHETIC A.8.01 RECONCILIATION] پروژه نمونه تطبیق",
  reportDate: "2027-05-22",
  reportDateJalali: "1406-03-01",
  dailyReportId: "a8010000-0000-0000-0000-000000000100",
  unitCivilId: "a8010000-0000-0000-0000-000000000200",
  unitMechId: "a8010000-0000-0000-0000-000000000201",
  isolatedDates: {
    us1Lifecycle: "2027-05-23", // 1406-03-02
    us2PreSend: "2027-05-24",
    us2PostCommit: "2027-05-25",
    us3StaleRevision: "2027-05-26",
    us3ApprovedConflict: "2027-05-27",
  },
  users: {
    submitter: { phone: "+18880000001", id: "a8010000-0000-0000-0000-000000000002" },
    approver: { phone: "+18880000002", id: "a8010000-0000-0000-0000-000000000003" },
    controller: { phone: "+18880000003", id: "a8010000-0000-0000-0000-000000000004" },
    unauthorized: { phone: "+18880000004", id: "a8010000-0000-0000-0000-000000000005" },
    outside: { phone: "+18880000005", id: "a8010000-0000-0000-0000-000000000006" },
  },
  expected: {
    defaultProgressPct: 72.5,
    overrideProgressPct: 75.0,
    activityA: {
      id: "a8010000-0000-0000-0000-000000000010",
      code: "ACT-A8-A",
      duration: 1,
      cost: 300,
      totalQty: 2.0,
      approvedQty: 1.0,
    },
    activityB: {
      id: "a8010000-0000-0000-0000-000000000020",
      code: "ACT-A8-B",
      duration: 3,
      cost: 100,
      totalQty: 1.0,
      approvedQty: 1.0,
    },
  },
} as const;

export type A8UserKey = keyof typeof A8_01_FIXTURE.users;

export interface A8AuthSession {
  access: string;
  refresh: string;
  user: { id: string | number; mobile: string; full_name: string };
}

export interface OfflineOpRow {
  operation_id: string;
  status: string;
  operation_kind: string;
  target_type: string;
  client_id?: string | null;
  target_server_id?: string | null;
  base_target_revision?: string | null;
  supersedes_operation_id?: string | null;
  error_code?: string | null;
  result?: unknown;
}

export interface OfflineConflictRow {
  conflict_id: string;
  reason_code: string;
  status: string;
  project_id: string;
  unit: string;
  local_snapshot?: unknown;
  server_snapshot?: unknown;
}

function resolvePassword(userKey: A8UserKey): string {
  const password = credentialFile
    ? JSON.parse(readFileSync(credentialFile, "utf8"))[userKey]
    : ["127.0.0.1", "localhost"].includes(new URL(A801_API_BASE).hostname)
      ? "devpass123"
      : undefined;
  if (typeof password !== "string" || !password) {
    throw new Error(`Missing test credential for ${userKey}`);
  }
  return password;
}

export async function getA8UserAuth(
  request: APIRequestContext,
  userKey: A8UserKey,
): Promise<A8AuthSession> {
  const user = A8_01_FIXTURE.users[userKey];
  const password = resolvePassword(userKey);
  const res = await request.post(`${A801_API_BASE}/auth/login/`, {
    data: { phone_number: user.phone, password },
  });
  if (!res.ok()) {
    throw new Error(`getA8UserAuth(${userKey}) failed: ${res.status()} ${await res.text()}`);
  }
  return (await res.json()) as A8AuthSession;
}

export async function setBrowserAuth(page: Page, auth: A8AuthSession): Promise<void> {
  await page.evaluate(
    ({ access, refresh, user }) => {
      localStorage.setItem("auth_access_token", access);
      localStorage.setItem("auth_refresh_token", refresh);
      localStorage.setItem("auth_user", JSON.stringify(user));
      document.cookie = `auth_token=${encodeURIComponent(access)}; path=/; max-age=${7 * 24 * 60 * 60}; SameSite=Lax`;
    },
    auth,
  );
}

export async function suppressA801Tours(page: Page): Promise<void> {
  await page.addInitScript(() => {
    for (const id of [
      "project-progress",
      "unit-report-activities",
      "unit-report-measurement-error",
      "department-buildings",
      "department-mechanical",
    ]) {
      localStorage.setItem(`tour_seen_${id}`, "true");
    }
  });
}

export async function loginAsA8User(page: Page, userKey: A8UserKey): Promise<A8AuthSession> {
  const auth = await getA8UserAuth(page.request, userKey);
  await page.goto("/login");
  await setBrowserAuth(page, auth);
  return auth;
}

/**
 * Clean up isolated synthetic test dates (> 2027-05-22) and offline receipts on SIM-A8-01
 * when running against the local dev database so repeated Playwright runs are 100% deterministic.
 */
export function cleanupA801TestDates(dates: string[]): void {
  const host = new URL(A801_API_BASE).hostname;
  if (!["127.0.0.1", "localhost", "[::1]"].includes(host)) return;
  const repoRoot = path.resolve(process.cwd());
  const apiCore = path.join(repoRoot, "apps/api/core");
  const pythonBin = path.join(repoRoot, "apps/api/.venv/bin/python");
  const envFile = path.join(repoRoot, ".env");

  const envVars: Record<string, string> = { ...process.env } as Record<string, string>;
  try {
    const raw = readFileSync(envFile, "utf8");
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith("#")) continue;
      const eq = trimmed.indexOf("=");
      if (eq <= 0) continue;
      const key = trimmed.slice(0, eq).trim();
      let val = trimmed.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (!(key in envVars)) envVars[key] = val;
    }
  } catch {
    /* ignore */
  }

  const pyCode = [
    "import json",
    "from datetime import date",
    "from django.db.models import QuerySet",
    "from field_reports.models import DailyReport, DailyReportActivity, DailyReportCorrectionRequest, DailyReportDerivedSource",
    "from projects.models import Project",
    "from sub_reports.models import DisciplineSubReport, DisciplineSubReportActivity, OfflineOperationReceipt",
    "def mgr(m): return getattr(m, 'all_objects', m.objects)",
    `pid = '${A8_01_FIXTURE.projectId}'`,
    `raw_dates = json.loads('${JSON.stringify(dates)}')`,
    "parsed = [date.fromisoformat(d) for d in raw_dates if d > '2027-05-22']",
    "if parsed:",
    "    dr_qs = mgr(DailyReport).filter(project_id=pid, report_date__in=parsed)",
    "    dr_ids = list(dr_qs.values_list('id', flat=True))",
    "    QuerySet.delete(mgr(DailyReportDerivedSource).filter(daily_report_id__in=dr_ids))",
    "    QuerySet.delete(mgr(DailyReportActivity).filter(report_id__in=dr_ids))",
    "    QuerySet.delete(mgr(DailyReportCorrectionRequest).filter(project_id=pid, source_report_id__in=dr_ids))",
    "    QuerySet.delete(mgr(DailyReportCorrectionRequest).filter(project_id=pid, result_report_id__in=dr_ids))",
    "    QuerySet.delete(dr_qs)",
    "    sub_qs = mgr(DisciplineSubReport).filter(project_id=pid, report_date__in=parsed)",
    "    sub_ids = list(sub_qs.values_list('id', flat=True))",
    "    QuerySet.delete(mgr(DisciplineSubReportActivity).filter(sub_report_id__in=sub_ids))",
    "    QuerySet.delete(sub_qs)",
    "    QuerySet.delete(OfflineOperationReceipt.objects.filter(project_id=pid))",
    "Project.objects.filter(id=pid).update(progress_time_weight_override=None, progress_cost_weight_override=None)",
  ].join("\n");

  execFileSync(pythonBin, ["manage.py", "shell", "-c", pyCode], {
    cwd: apiCore,
    env: envVars,
    stdio: "pipe",
  });
}

export async function readOfflineOperations(page: Page): Promise<OfflineOpRow[]> {
  return page.evaluate(async () => {
    const open = indexedDB.open("ipcas-offline");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error ?? new Error("idb open failed"));
    });
    if (!db.objectStoreNames.contains("offline_operations")) {
      db.close();
      return [];
    }
    const tx = db.transaction("offline_operations", "readonly");
    const req = tx.objectStore("offline_operations").getAll();
    const all = await new Promise<OfflineOpRow[]>((resolve, reject) => {
      req.onsuccess = () => resolve((req.result as OfflineOpRow[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error("idb getAll failed"));
    });
    db.close();
    return all.map((op) => ({
      operation_id: op.operation_id,
      status: op.status,
      operation_kind: op.operation_kind,
      target_type: op.target_type,
      client_id: op.client_id ?? null,
      target_server_id: op.target_server_id ?? null,
      base_target_revision: op.base_target_revision ?? null,
      supersedes_operation_id: op.supersedes_operation_id ?? null,
      error_code: op.error_code ?? null,
      result: op.result ?? null,
    }));
  });
}

export async function readOfflineConflicts(page: Page): Promise<OfflineConflictRow[]> {
  return page.evaluate(async () => {
    const open = indexedDB.open("ipcas-offline");
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error ?? new Error("idb open failed"));
    });
    if (!db.objectStoreNames.contains("offline_conflicts")) {
      db.close();
      return [];
    }
    const tx = db.transaction("offline_conflicts", "readonly");
    const req = tx.objectStore("offline_conflicts").getAll();
    const all = await new Promise<OfflineConflictRow[]>((resolve, reject) => {
      req.onsuccess = () => resolve((req.result as OfflineConflictRow[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error("idb getAll failed"));
    });
    db.close();
    return all.map((c) => ({
      conflict_id: c.conflict_id,
      reason_code: c.reason_code,
      status: c.status,
      project_id: c.project_id,
      unit: c.unit,
      local_snapshot: c.local_snapshot ?? null,
      server_snapshot: c.server_snapshot ?? null,
    }));
  });
}

export async function openUnitReportViaApi(
  request: APIRequestContext,
  accessToken: string,
  unit: "buildings" | "mechanical",
  reportDate: string,
): Promise<{ id: string; status: string; version_number: number; sync_revision?: string }> {
  const res = await request.post(
    `${A801_API_BASE}/v1/projects/${A8_01_FIXTURE.projectId}/units/${unit}/daily-reports/open/`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: { report_date: reportDate },
    },
  );
  if (!res.ok()) {
    throw new Error(`openUnitReportViaApi(${unit}, ${reportDate}) failed: ${res.status()} ${await res.text()}`);
  }
  return res.json();
}

export async function addUnitActivityViaApi(
  request: APIRequestContext,
  accessToken: string,
  unit: "buildings" | "mechanical",
  reportId: string,
  opts: { activityRef: string; description: string; quantity: string; unitLabel?: string },
): Promise<{ id: string; quantity: string }> {
  const res = await request.post(
    `${A801_API_BASE}/v1/projects/${A8_01_FIXTURE.projectId}/units/${unit}/daily-reports/${reportId}/activities/`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
      data: {
        activity_ref: opts.activityRef,
        activity_description: opts.description,
        shift: "shift_1",
        quantity: opts.quantity,
        unit: opts.unitLabel ?? "m³",
        worker_count: 1,
        foreman_count: 0,
        shift_hours: "8.00",
      },
    },
  );
  if (!res.ok()) {
    throw new Error(`addUnitActivityViaApi(${unit}) failed: ${res.status()} ${await res.text()}`);
  }
  return res.json();
}

export async function openAndRebuildDailyReportViaApi(
  request: APIRequestContext,
  accessToken: string,
  reportDate: string,
): Promise<{ id: string; status: string; version_number: number }> {
  const headers = { Authorization: `Bearer ${accessToken}` };
  const base = `${A801_API_BASE}/v1/projects/${A8_01_FIXTURE.projectId}/daily-reports`;
  const byDateRes = await request.post(`${base}/by-date/`, {
    headers,
    data: { report_date: reportDate },
  });
  if (!byDateRes.ok()) {
    throw new Error(`by-date(${reportDate}) failed: ${byDateRes.status()} ${await byDateRes.text()}`);
  }
  const daily = (await byDateRes.json()) as {
    id?: string;
    report_id?: string;
    status: string;
    version_number: number;
  };
  const reportId = daily.report_id ?? daily.id;
  if (!reportId) {
    throw new Error(`by-date(${reportDate}) returned no report_id: ${JSON.stringify(daily)}`);
  }
  const rebuildRes = await request.post(`${base}/${reportId}/rebuild/`, { headers });
  if (!rebuildRes.ok()) {
    throw new Error(`rebuild(${reportId}) failed: ${rebuildRes.status()} ${await rebuildRes.text()}`);
  }
  const rebuilt = (await rebuildRes.json()) as {
    id?: string;
    report_id?: string;
    status: string;
    version_number: number;
  };
  return {
    id: rebuilt.report_id ?? rebuilt.id ?? reportId,
    status: rebuilt.status,
    version_number: rebuilt.version_number,
  };
}
