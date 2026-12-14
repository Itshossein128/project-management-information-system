/**
 * Helpers that translate daily-report writes into IndexedDB offline-queue
 * entries when the network is unavailable (Sprint 4, Section 4).
 */
import { PATHS } from "@/app/routeVars";
import {
  addToQueue,
  type EntityType,
  findLocalSnapshot,
  generateUUID,
  getLocalSnapshot,
  getOfflineReport,
  getOperationsForReport,
  getQueueByProject,
  getUnresolvedConflicts,
  isOfflineDBAvailable,
  type LocalReportSnapshot,
  type OfflineOperation,
  type OfflineReport,
  type OperationKind,
  type QueueMethod,
  saveLocalSnapshot,
  saveOfflineReport,
  saveOperation,
  saveSnapshotAndOperation,
  updateOfflineReport,
  updateOperation,
} from "@/app/lib/offlineDB";
import type { ChildResource, HeaderPayload } from "@/app/lib/api/daily-reports";
import { buildSupersedingRetry } from "@/app/lib/offlineRowRetry";
import { validateTemperatures } from "@/app/lib/temperatureValidation";

export type RowSyncStatus = "synced" | "pending" | "failed" | "conflict";

export interface LaborBatchMeta {
  report_date?: string;
  shift?: string;
  weather_condition?: string | null;
  site_status?: string;
  inactivity_reason?: string | null;
  weather_impact_notes?: string;
  general_notes?: string;
  temp_min?: number | string | null;
  temp_max?: number | string | null;
  /** Server-side labor rows used to seed IndexedDB on first offline save. */
  existing_labor?: unknown[];
}

const reportBase = (projectId: string) => `/${PATHS.API_PROJECTS}/${projectId}/daily-reports`;

const CHILD_ENTITY: Record<ChildResource, EntityType> = {
  activities: "daily_activity",
  labor: "daily_labor",
  equipment: "daily_equipment",
  materials: "daily_material",
  "concrete-logs": "daily_activity",
  "labor-camp": "daily_labor",
  incidents: "daily_activity",
};

export function isNetworkError(): boolean {
  return typeof navigator !== "undefined" && !navigator.onLine;
}

/** Queue a report header write and mirror it into offline_daily_reports. */
export async function queueReportHeader(
  projectId: string,
  reportRef: string | null,
  payload: HeaderPayload,
): Promise<string> {
  const tempCheck = validateTemperatures(
    payload.temp_min != null ? String(payload.temp_min) : "",
    payload.temp_max != null ? String(payload.temp_max) : "",
    { isBlurOrSubmit: true },
  );
  if (!tempCheck.isValid) {
    throw new Error(
      tempCheck.tempMaxError === "temp_max_must_be_gte_temp_min"
        ? "temp_max_must_be_gte_temp_min"
        : "invalid_temperature",
    );
  }

  const localId = reportRef ?? generateUUID();
  // Blank POST /daily-reports/ is retired — ensure-by-date for new shells.
  const method: QueueMethod = reportRef ? "PATCH" : "POST";
  const endpoint = reportRef
    ? `${reportBase(projectId)}/${reportRef}/`
    : `${reportBase(projectId)}/by-date/`;

  await saveOfflineReport({
    ...payload,
    local_id: localId,
    project_id: projectId,
    status: "draft",
    updated_at: new Date().toISOString(),
    _offline: true,
    _dirty: true,
  } as OfflineReport);

  await addToQueue({
    queue_id: generateUUID(),
    entity_type: "daily_report",
    project_id: projectId,
    method,
    endpoint,
    payload: reportRef
      ? { ...payload, local_id: localId }
      : {
          report_date: payload.report_date,
          date: payload.report_date,
          local_id: localId,
          shift: "full",
        },
    created_at: new Date().toISOString(),
    status: "pending",
    retry_count: 0,
    error_message: null,
    local_id: localId,
    server_id: reportRef ?? null,
  });

  return localId;
}

function extractRowId(endpoint: string, resource: ChildResource): string | null {
  const marker = `/${resource}/`;
  const idx = endpoint.indexOf(marker);
  if (idx === -1) return null;
  const rest = endpoint.slice(idx + marker.length).replace(/\/+$/, "");
  return rest.length > 0 ? rest : null;
}

/**
 * Build a map of `rowId → sync status` for a report's child rows by inspecting
 * the offline queue and unresolved conflicts. Rows with no queue entry are
 * considered synced (they came from the server).
 */
export async function buildChildRowSyncMap(
  projectId: string,
  reportRef: string,
  resource: ChildResource,
): Promise<Map<string, RowSyncStatus>> {
  const map = new Map<string, RowSyncStatus>();
  if (!isOfflineDBAvailable()) return map;
  try {
    const queue = await getQueueByProject(projectId);
    const scoped = queue.filter(
      (q) => q.endpoint.includes(`/${reportRef}/`) && q.endpoint.includes(`/${resource}/`),
    );
    for (const q of scoped) {
      if (q.status === "synced") continue;
      const rowId = extractRowId(q.endpoint, resource);
      if (!rowId) continue;
      map.set(rowId, q.status === "failed" ? "failed" : "pending");
    }
    const conflicts = await getUnresolvedConflicts(projectId);
    for (const c of conflicts) {
      const q = scoped.find((x) => x.queue_id === c.queue_id);
      if (!q) continue;
      const rowId = extractRowId(q.endpoint, resource);
      if (rowId) map.set(rowId, "conflict");
    }
  } catch {
    /* db not ready */
  }
  return map;
}

function mergeLaborByCategory(existing: unknown[] | undefined, incoming: unknown[]): unknown[] {
  const prev = Array.isArray(existing) ? existing : [];
  const categories = new Set(
    incoming
      .map((row) => (row as { labor_category?: string }).labor_category)
      .filter((c): c is string => Boolean(c)),
  );
  const kept = prev.filter(
    (row) => !categories.has(String((row as { labor_category?: string }).labor_category ?? "")),
  );
  return [...kept, ...incoming];
}

/** Queue labor batch for offline sync via sync-batch payload. */
export async function queueLaborBatch(
  projectId: string,
  reportRef: string,
  rows: unknown[],
  meta: LaborBatchMeta = {},
): Promise<void> {
  const existing = await getOfflineReport(reportRef);
  const reportDate =
    (typeof existing?.report_date === "string" && existing.report_date) ||
    meta.report_date ||
    "";
  if (!reportDate) {
    throw new Error("تاریخ گزارش برای ذخیره آفلاین نیروی انسانی مشخص نیست");
  }

  const mergedLabor = mergeLaborByCategory(
    (existing?.labor as unknown[] | undefined) ?? meta.existing_labor,
    rows,
  );

  const base: OfflineReport = {
    ...(existing ?? {}),
    local_id: reportRef,
    project_id: projectId,
    report_date: reportDate,
    status: (existing?.status as string | undefined) ?? "draft",
    updated_at: new Date().toISOString(),
    shift: meta.shift ?? (existing?.shift as string | undefined) ?? "full",
    weather_condition: meta.weather_condition ?? existing?.weather_condition ?? null,
    site_status: meta.site_status ?? existing?.site_status ?? "active",
    inactivity_reason: meta.inactivity_reason ?? (existing?.inactivity_reason as string | null | undefined) ?? null,
    weather_impact_notes: meta.weather_impact_notes ?? (existing?.weather_impact_notes as string | undefined) ?? "",
    general_notes: meta.general_notes ?? existing?.general_notes ?? "",
    temp_min: meta.temp_min ?? existing?.temp_min ?? null,
    temp_max: meta.temp_max ?? existing?.temp_max ?? null,
    labor: mergedLabor,
    _dirty: true,
    _offline: true,
  };

  await saveOfflineReport(base);

  const queue = await getQueueByProject(projectId);
  const headerEntry = queue.find(
    (q) => q.entity_type === "daily_report" && q.local_id === reportRef && q.status === "pending",
  );
  const headerPayload = {
    local_id: reportRef,
    report_date: reportDate,
    shift: base.shift,
    weather_condition: base.weather_condition,
    site_status: base.site_status,
    inactivity_reason: base.inactivity_reason,
    weather_impact_notes: base.weather_impact_notes,
    general_notes: base.general_notes,
    temp_min: base.temp_min,
    temp_max: base.temp_max,
    labor: mergedLabor,
  };

  if (!headerEntry) {
    const hasServerId = Boolean(reportRef && reportRef.length > 20);
    await addToQueue({
      queue_id: generateUUID(),
      entity_type: "daily_report",
      project_id: projectId,
      method: hasServerId ? "PATCH" : "POST",
      endpoint: hasServerId
        ? `${reportBase(projectId)}/${reportRef}/`
        : `${reportBase(projectId)}/`,
      payload: headerPayload,
      created_at: new Date().toISOString(),
      status: "pending",
      retry_count: 0,
      error_message: null,
      local_id: reportRef,
      server_id: hasServerId ? reportRef : null,
    });
  } else {
    await updateOfflineReport(reportRef, { labor: mergedLabor, _dirty: true });
  }
}

/** Queue a child-row write against the report (server id or offline local id). */
export async function queueChildWrite(
  projectId: string,
  reportRef: string,
  resource: ChildResource,
  method: QueueMethod,
  payload: unknown,
  rowId?: string,
): Promise<void> {
  const suffix = rowId ? `${rowId}/` : "";
  const endpoint = `${reportBase(projectId)}/${reportRef}/${resource}/${suffix}`;
  await addToQueue({
    queue_id: generateUUID(),
    entity_type: CHILD_ENTITY[resource],
    project_id: projectId,
    method,
    endpoint,
    payload,
    created_at: new Date().toISOString(),
    status: "pending",
    retry_count: 0,
    error_message: null,
    local_id: reportRef,
    server_id: null,
  });
}

// ---------------------------------------------------------------------------
// Scope-aware unit report operations and snapshots (v2)
// ---------------------------------------------------------------------------

export interface QueueUnitReportOperationParams {
  actorId: string;
  projectId: string;
  unit: string;
  reportDate: string;
  localReportId?: string;
  operationKind: OperationKind;
  targetType: string;
  clientId?: string;
  targetServerId?: string | null;
  baseTargetRevision?: string | null;
  payload: unknown;
  /**
   * Optional display-only metadata (e.g. execution location breadcrumb/code/axis)
   * merged into `snapshot.overlay_rows` only — never added to `operation.payload`.
   */
  overlayExtras?: Record<string, unknown>;
  baseHeader?: Record<string, unknown>;
  baseRows?: Record<string, unknown[]>;
}

const CLEARED_EXECUTION_LOCATION_OVERLAY: Record<string, null> = {
  execution_location_ref: null,
  execution_location_name: null,
  execution_location_code: null,
  execution_location_path: null,
  execution_location_grid_axis: null,
  execution_location_elevation: null,
  execution_location_is_active: null,
};

function buildOverlayPatch(
  targetType: string,
  payload: unknown,
  overlayExtras?: Record<string, unknown>,
): Record<string, unknown> {
  const base =
    payload && typeof payload === "object" && !Array.isArray(payload)
      ? { ...(payload as Record<string, unknown>) }
      : {};
  if (targetType === "activities" && "execution_location_ref" in base) {
    const ref = base.execution_location_ref;
    if (ref == null || ref === "") {
      return {
        ...base,
        ...CLEARED_EXECUTION_LOCATION_OVERLAY,
        ...(overlayExtras ?? {}),
        execution_location_ref: null,
      };
    }
    return {
      ...CLEARED_EXECUTION_LOCATION_OVERLAY,
      ...base,
      ...(overlayExtras ?? {}),
      execution_location_ref: ref,
    };
  }
  return overlayExtras ? { ...base, ...overlayExtras } : base;
}

export interface QueueUnitReportOperationResult {
  operation: OfflineOperation;
  snapshot: LocalReportSnapshot;
}

export async function queueUnitReportOperation(
  params: QueueUnitReportOperationParams,
): Promise<QueueUnitReportOperationResult> {
  const {
    actorId,
    projectId,
    unit,
    reportDate,
    operationKind,
    targetType,
    targetServerId = null,
    baseTargetRevision = null,
    payload,
    overlayExtras,
    baseHeader = {},
    baseRows = {},
  } = params;

  if (!actorId || actorId === "offline-user") throw new Error("offline_actor_unavailable");

  let snapshot: LocalReportSnapshot | undefined;
  if (params.localReportId) {
    snapshot = await getLocalSnapshot(params.localReportId);
    if (snapshot && (snapshot.actor_id !== actorId || snapshot.project_id !== projectId ||
      snapshot.unit !== unit || (reportDate && snapshot.report_date !== reportDate))) {
      throw new Error("offline_scope_mismatch");
    }
  }
  if (!snapshot) {
    snapshot = await findLocalSnapshot(projectId, unit, reportDate, actorId);
  }

  const localReportId = snapshot?.local_report_id ?? params.localReportId ?? generateUUID();
  const now = new Date().toISOString();
  const existingOps = await getOperationsForReport(localReportId);
  const localCreation = existingOps.find((op) => op.operation_kind === "create_report");

  if (!snapshot) {
    if (!reportDate) throw new Error("offline_report_date_unavailable");
    snapshot = {
      local_report_id: localReportId,
      actor_id: actorId,
      project_id: projectId,
      unit,
      report_date: reportDate,
      status: "draft",
      // When the caller passes an existing server report id as localReportId
      // (normal form path), keep it so v2 sync can set scope.report_id.
      server_report_id:
        operationKind === "create_report" ? null : localReportId,
      base_header: structuredClone(baseHeader),
      base_rows: structuredClone(baseRows),
      overlay_header: {},
      overlay_rows: {},
      tombstones: {},
      field_errors: {},
      created_at: now,
      updated_at: now,
    };
  } else if (operationKind !== "create_report") {
    if (localCreation && snapshot.server_report_id === snapshot.local_report_id) {
      // Older clients could mistake a browser-generated identity for a server id.
      snapshot.server_report_id = null;
    }
    if (!localCreation && !snapshot.server_report_id && params.localReportId === snapshot.local_report_id) {
      snapshot.server_report_id = params.localReportId;
    }
    if (
      targetType !== "header" &&
      Array.isArray(baseRows[targetType]) &&
      (!snapshot.base_rows[targetType] || snapshot.base_rows[targetType].length === 0)
    ) {
      snapshot.base_rows = {
        ...snapshot.base_rows,
        [targetType]: structuredClone(baseRows[targetType]),
      };
    }
  }

  const clientId =
    targetType === "header"
      ? undefined
      : params.clientId ?? generateUUID();

  const stableCreateId = operationKind === "create" ? params.clientId : undefined;
  if (stableCreateId) {
    const existing = existingOps.find((op) =>
      op.operation_id === stableCreateId &&
      op.operation_kind === "create" &&
      op.target_type === targetType &&
      ["pending", "syncing", "synced"].includes(op.status),
    );
    if (existing) return { operation: existing, snapshot };
  }

  const pendingOrSyncing = existingOps.filter((o) => o.status === "pending" || o.status === "syncing");
  // Real predecessors only: pending report creation and ordered changes to the same target.
  // Independent row ops must not fan-in to an unrelated failed sibling (A.8.02 US2).
  const predecessorIds = pendingOrSyncing
    .filter((o) => {
      if (o.operation_kind === "create_report") return true;
      if (targetType === "header" && operationKind === "header_update" && o.operation_kind === "header_update") {
        return true;
      }
      if (clientId && o.client_id && o.client_id === clientId) return true;
      if (targetServerId && o.target_server_id && o.target_server_id === targetServerId) return true;
      return false;
    })
    .map((o) => o.operation_id);
  const hasPendingHeaderPredecessor =
    targetType === "header" &&
    operationKind === "header_update" &&
    pendingOrSyncing.some((o) => o.operation_kind === "create_report" || o.operation_kind === "header_update");
  if (!snapshot.server_report_id && localCreation?.status === "synced") {
    predecessorIds.push(localCreation.operation_id);
  }

  const overlayPatch = buildOverlayPatch(targetType, payload, overlayExtras);

  if (operationKind === "header_update") {
    snapshot.overlay_header = {
      ...snapshot.overlay_header,
      ...(payload as Record<string, unknown>),
    };
  } else if (operationKind === "create") {
    const list = [...(snapshot.overlay_rows[targetType] ?? [])];
    list.push({ ...overlayPatch, client_id: clientId });
    snapshot.overlay_rows = {
      ...snapshot.overlay_rows,
      [targetType]: list,
    };
  } else if (operationKind === "update") {
    const list = [...(snapshot.overlay_rows[targetType] ?? [])];
    const idx = list.findIndex(
      (r: any) =>
        (clientId && r.client_id === clientId) ||
        (targetServerId && r.id === targetServerId),
    );
    if (idx >= 0) {
      list[idx] = { ...(list[idx] as Record<string, unknown>), ...overlayPatch, client_id: clientId };
    } else {
      list.push({ ...overlayPatch, client_id: clientId, id: targetServerId });
    }
    snapshot.overlay_rows = {
      ...snapshot.overlay_rows,
      [targetType]: list,
    };
    const latestCreate = existingOps.filter((op) =>
      op.operation_kind === "create" && op.target_type === targetType && op.client_id === clientId,
    ).at(-1);
    if (latestCreate?.status === "failed") {
      // The row has no server identity yet. Keep the corrected values locally
      // so its retry can supersede the unsuccessful create.
      snapshot.updated_at = now;
      await saveLocalSnapshot(snapshot);
      return { operation: latestCreate, snapshot };
    }
  } else if (operationKind === "delete") {
    const list = (snapshot.overlay_rows[targetType] ?? []).filter(
      (r: any) =>
        (clientId ? r.client_id !== clientId : true) &&
        (targetServerId ? r.id !== targetServerId : true),
    );
    snapshot.overlay_rows = {
      ...snapshot.overlay_rows,
      [targetType]: list,
    };
    const tombstoneKey = clientId || targetServerId;
    if (tombstoneKey) {
      const tombstones = snapshot.tombstones[targetType] ?? [];
      if (!tombstones.includes(tombstoneKey)) {
        snapshot.tombstones = {
          ...snapshot.tombstones,
          [targetType]: [...tombstones, tombstoneKey],
        };
      }
    }
  }

  snapshot.updated_at = now;

  const operation: OfflineOperation = {
    operation_id: stableCreateId ?? generateUUID(),
    local_report_id: localReportId,
    base_report_id: operationKind === "create_report" ? null : snapshot.server_report_id ?? null,
    client_id: clientId,
    actor_id: actorId,
    project_id: projectId,
    unit,
    operation_kind: operationKind,
    target_type: targetType,
    target_server_id: targetServerId,
    base_target_revision: hasPendingHeaderPredecessor ? null : baseTargetRevision,
    payload: structuredClone(payload),
    predecessor_ids: predecessorIds,
    created_at: now,
    status: "pending",
  };

  await saveSnapshotAndOperation(snapshot, operation);

  return { operation, snapshot };
}

/** Normalize payloads so "3" and 3 compare equal for same-content retry. */
function stablePayload(value: unknown): string {
  return JSON.stringify(value, (_key, v) => {
    if (typeof v === "number" && Number.isFinite(v)) return String(v);
    if (v && typeof v === "object" && !Array.isArray(v)) {
      const sorted: Record<string, unknown> = {};
      for (const key of Object.keys(v as Record<string, unknown>).sort()) {
        sorted[key] = (v as Record<string, unknown>)[key];
      }
      return sorted;
    }
    return v;
  });
}

/**
 * Row UI may omit fields present on the queued op (e.g. material_ref).
 * Merge so unchanged retries keep the original operation_id (A.8.02 FR-004).
 */
function mergeRetryPayload(failedPayload: unknown, correctedPayload: unknown): unknown {
  if (correctedPayload == null) return failedPayload;
  if (
    failedPayload &&
    typeof failedPayload === "object" &&
    !Array.isArray(failedPayload) &&
    correctedPayload &&
    typeof correctedPayload === "object" &&
    !Array.isArray(correctedPayload)
  ) {
    return {
      ...(failedPayload as Record<string, unknown>),
      ...(correctedPayload as Record<string, unknown>),
    };
  }
  return correctedPayload;
}

export async function retryFailedTarget(
  failed: OfflineOperation,
  correctedPayload: unknown,
): Promise<OfflineOperation> {
  const original = structuredClone(failed.payload);
  if (JSON.stringify(failed.payload) !== JSON.stringify(original)) {
    throw new Error("failed operation payload was changed");
  }
  const merged = mergeRetryPayload(failed.payload, correctedPayload);
  const sameContent = stablePayload(failed.payload) === stablePayload(merged);
  const now = new Date().toISOString();

  let retry: OfflineOperation;
  if (sameContent) {
    // Unchanged payload keeps the same operation_id (A.8.02 US2 / FR-004).
    await updateOperation(failed.operation_id, {
      status: "pending",
      error_code: null,
      error_message: null,
    });
    retry = {
      ...failed,
      status: "pending",
      error_code: null,
      error_message: null,
    };
  } else {
    retry = buildSupersedingRetry(failed, merged, generateUUID(), now);
    await saveOperation(retry);
  }

  const snapshot = await getLocalSnapshot(failed.local_report_id);
  if (snapshot && failed.client_id) {
    const errors = { ...snapshot.field_errors };
    delete errors[failed.client_id];
    snapshot.field_errors = errors;
    if (!sameContent && retry.operation_kind !== "delete") {
      const list = [...(snapshot.overlay_rows[failed.target_type] ?? [])];
      const idx = list.findIndex((r) => (r as { client_id?: string }).client_id === failed.client_id);
      if (idx >= 0) {
        list[idx] = {
          ...(list[idx] as Record<string, unknown>),
          ...(merged as Record<string, unknown>),
          client_id: failed.client_id,
        };
        snapshot.overlay_rows = { ...snapshot.overlay_rows, [failed.target_type]: list };
      }
    }
    snapshot.updated_at = now;
    await saveLocalSnapshot(snapshot);
  }
  return retry;
}
