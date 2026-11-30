/**
 * Read-only A.8.02 evidence helpers: v2 traffic, queue state, independent server reads.
 * Never write tokens/cookies into shared evidence payloads.
 */
import type { Page, Request, Response } from "@playwright/test";
import {
  A8_02_FIXTURE,
  A802_API_BASE,
  fetchUnitReport,
  type A802UserKey,
} from "../fixtures/a8-02-offline-reconnect";

export interface V2TrafficEntry {
  url: string;
  method: string;
  requestOperationIds: string[];
  status: number | null;
  responseSyncedIds: string[];
  responseResults: Array<{
    operation_id: string;
    outcome: string;
    error_code?: string | null;
    target?: { client_id?: string | null; server_id?: string | null; kind?: string | null };
  }>;
  at: string;
}

export interface QueueEvidenceRow {
  operation_id: string;
  status: string;
  operation_kind: string;
  target_type: string;
  client_id?: string | null;
  target_server_id?: string | null;
  supersedes_operation_id?: string | null;
  error_code?: string | null;
  result?: unknown;
}

export interface ScenarioEvidenceContext {
  projectId: string;
  unit: string;
  reportDate: string;
  reportId: string;
  scenario: keyof typeof A8_02_FIXTURE.scenarios;
}

export function scenarioContext(
  scenario: keyof typeof A8_02_FIXTURE.scenarios,
): ScenarioEvidenceContext {
  const s = A8_02_FIXTURE.scenarios[scenario];
  return {
    projectId: A8_02_FIXTURE.projectId,
    unit: A8_02_FIXTURE.unit,
    reportDate: s.reportDate,
    reportId: s.reportId,
    scenario,
  };
}

export function attachV2TrafficObserver(page: Page): {
  entries: V2TrafficEntry[];
  dispose: () => void;
} {
  const entries: V2TrafficEntry[] = [];
  const onResponse = async (response: Response) => {
    const request = response.request();
    if (!isV2SyncUrl(request.url())) return;
    let requestOperationIds: string[] = [];
    try {
      const post = request.postDataJSON() as { operations?: Array<{ operation_id?: string }> } | null;
      requestOperationIds = (post?.operations ?? [])
        .map((op) => op.operation_id)
        .filter((id): id is string => typeof id === "string");
    } catch {
      /* ignore */
    }
    let body: {
      synced_ids?: string[];
      results?: V2TrafficEntry["responseResults"];
    } = {};
    try {
      body = (await response.json()) as typeof body;
    } catch {
      /* ignore */
    }
    entries.push({
      url: sanitizeUrl(request.url()),
      method: request.method(),
      requestOperationIds,
      status: response.status(),
      responseSyncedIds: Array.isArray(body.synced_ids) ? body.synced_ids : [],
      responseResults: Array.isArray(body.results) ? body.results : [],
      at: new Date().toISOString(),
    });
  };
  page.on("response", onResponse);
  return {
    entries,
    dispose: () => page.off("response", onResponse),
  };
}

function isV2SyncUrl(url: string): boolean {
  return /\/daily-reports\/sync-operations\/v2\/?(\?|$)/.test(url);
}

function sanitizeUrl(url: string): string {
  try {
    const u = new URL(url);
    u.searchParams.delete("token");
    return `${u.origin}${u.pathname}`;
  } catch {
    return url.split("?")[0] ?? url;
  }
}

/** Read offline_operations via raw IndexedDB (works on SSR release builds). */
export async function readQueueEvidence(page: Page): Promise<QueueEvidenceRow[]> {
  return page.evaluate(async () => {
    const DB_NAME = "ipcas-offline";
    const open = indexedDB.open(DB_NAME);
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error ?? new Error("idb open failed"));
    });
    if (!db.objectStoreNames.contains("offline_operations")) {
      db.close();
      return [];
    }
    const tx = db.transaction("offline_operations", "readonly");
    const store = tx.objectStore("offline_operations");
    const req = store.getAll();
    const all = await new Promise<QueueEvidenceRow[]>((resolve, reject) => {
      req.onsuccess = () => resolve((req.result as QueueEvidenceRow[]) ?? []);
      req.onerror = () => reject(req.error ?? new Error("idb getAll failed"));
    });
    db.close();
    return all.map((op) => {
      let result: unknown = op.result ?? null;
      if (result && typeof result === "object") {
        const copy = { ...(result as Record<string, unknown>) };
        delete copy.access;
        delete copy.refresh;
        delete copy.token;
        result = copy;
      }
      return {
        operation_id: op.operation_id,
        status: op.status,
        operation_kind: op.operation_kind,
        target_type: op.target_type,
        client_id: op.client_id ?? null,
        target_server_id: op.target_server_id ?? null,
        supersedes_operation_id: op.supersedes_operation_id ?? null,
        error_code: op.error_code ?? null,
        result,
      };
    });
  });
}

export async function readV2ConflictEvidence(page: Page): Promise<
  Array<{ conflict_id: string; reason_code: string; status: string; project_id: string }>
> {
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
    const all = await new Promise<
      Array<{ conflict_id: string; reason_code: string; status: string; project_id: string }>
    >((resolve, reject) => {
      req.onsuccess = () => resolve((req.result as typeof all) ?? []);
      req.onerror = () => reject(req.error ?? new Error("idb getAll failed"));
    });
    db.close();
    return all.map((c) => ({
      conflict_id: c.conflict_id,
      reason_code: c.reason_code,
      status: c.status,
      project_id: c.project_id,
    }));
  });
}

export async function readIndependentServerState(
  page: Page,
  accessToken: string,
  scenario: keyof typeof A8_02_FIXTURE.scenarios,
) {
  const report = await fetchUnitReport(page.request, accessToken, scenario);
  const ctx = scenarioContext(scenario);
  const headers = { Authorization: `Bearer ${accessToken}` };
  const base = `${A802_API_BASE}/v1/projects/${ctx.projectId}/units/${ctx.unit}/daily-reports/${ctx.reportId}`;
  const [activitiesRes, laborRes, materialsRes] = await Promise.all([
    page.request.get(`${base}/activities/`, { headers }),
    page.request.get(`${base}/labor/`, { headers }),
    page.request.get(`${base}/materials/`, { headers }),
  ]);
  const activitiesBody = activitiesRes.ok() ? await activitiesRes.json() : [];
  const laborBody = laborRes.ok() ? await laborRes.json() : [];
  const materialsBody = materialsRes.ok() ? await materialsRes.json() : [];
  return {
    ...ctx,
    status: (report as { status?: string }).status ?? null,
    version_number: (report as { version_number?: number }).version_number ?? null,
    activities: summarizeRows(unwrapResults(activitiesBody)),
    labor: summarizeRows(unwrapResults(laborBody)),
    materials: summarizeRows(unwrapResults(materialsBody)),
  };
}

function unwrapResults(body: unknown): unknown[] {
  if (Array.isArray(body)) return body;
  if (body && typeof body === "object" && Array.isArray((body as { results?: unknown[] }).results)) {
    return (body as { results: unknown[] }).results;
  }
  return [];
}

function summarizeRows(rows: unknown[] | undefined) {
  if (!Array.isArray(rows)) return [];
  return rows.map((row) => {
    const r = row as Record<string, unknown>;
    return {
      id: r.id ?? null,
      client_id: r.client_id ?? null,
      label:
        r.activity_description
        ?? r.job_title
        ?? r.material_description
        ?? null,
      quantity: r.quantity ?? r.present_count ?? null,
    };
  });
}

export function matchOperationEvidence(opts: {
  ctx: ScenarioEvidenceContext;
  operationId: string;
  traffic: V2TrafficEntry[];
  queue: QueueEvidenceRow[];
  serverLabels: string[];
  expectDeletedLabel?: string;
}): {
  operationId: string;
  projectId: string;
  unit: string;
  reportDate: string;
  reportId: string;
  queueStatus: string | null;
  v2Outcome: string | null;
  mapping: { clientId: string | null; serverId: string | null } | null;
  serverMatch: boolean;
} {
  const queueRow = opts.queue.find((q) => q.operation_id === opts.operationId) ?? null;
  let v2Outcome: string | null = null;
  let mapping: { clientId: string | null; serverId: string | null } | null = null;
  for (const entry of opts.traffic) {
    const result = entry.responseResults.find((r) => r.operation_id === opts.operationId);
    if (!result) continue;
    v2Outcome = result.outcome;
    mapping = {
      clientId: result.target?.client_id ?? null,
      serverId: result.target?.server_id ?? null,
    };
  }
  const labelFromQueue = String(
    (queueRow?.result as { label?: string } | null)?.label
      ?? "",
  );
  const serverMatch = opts.expectDeletedLabel
    ? !opts.serverLabels.includes(opts.expectDeletedLabel)
    : opts.serverLabels.some((label) => label && (labelFromQueue ? label === labelFromQueue : true));

  return {
    operationId: opts.operationId,
    projectId: opts.ctx.projectId,
    unit: opts.ctx.unit,
    reportDate: opts.ctx.reportDate,
    reportId: opts.ctx.reportId,
    queueStatus: queueRow?.status ?? null,
    v2Outcome,
    mapping,
    serverMatch,
  };
}

export function assertNoSecrets(evidence: unknown): void {
  const raw = JSON.stringify(evidence);
  if (/Bearer\s+[A-Za-z0-9\-._~+/]+=*/i.test(raw) || /"access"\s*:/.test(raw) || /auth_token=/.test(raw)) {
    throw new Error("evidence payload must not include tokens or cookies");
  }
}

export { A802_API_BASE, A8_02_FIXTURE };
export type { A802UserKey };

/** Ignore unused Request import warning by re-exporting type usage. */
export type TrafficRequest = Request;
