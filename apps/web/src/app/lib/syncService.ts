/**
 * Offline queue sync service (Sprint 5).
 *
 * Daily reports sync via the batch endpoint; remaining child-only queue entries
 * sync individually after headers resolve.
 */
import { ApiRequestError, apiFetch } from "@/app/lib/api-client";
import i18n from "@/app/lib/i18n";
import { syncBatch, type SyncBatchResult } from "@/app/lib/api/daily-reports";
import { syncOperationsV2 } from "@/app/lib/api/unit-reports";
import {
  addConflict,
  clearSyncedItems,
  deletePendingPhoto,
  generateUUID,
  getOfflineReport,
  savePendingPhoto,
  getOperationsForReport,
  getPendingPhoto,
  getLocalSnapshot,
  getOperation,
  initDB,
  getPendingOperations,
  getPendingQueue,
  normalizePayloadWeather,
  type QueueItem,
  removeQueueItem,
  updateOfflineReport,
  saveLocalSnapshot,
  saveOfflineConflict,
  updateOfflineConflict,
  updateOperation,
  updateQueueItem,
} from "@/app/lib/offlineDB";
import { getStoredAccessToken, getStoredActorId } from "@/app/lib/auth-storage";
import { ackAllowed, CLAIM_LEASE_MS, decideClaim, recoverAbandonedSyncing } from "@/app/lib/offlineClaims";
import { buildSyncRequest, operationToV2, reconcileOperationAcks } from "@/app/lib/syncOperations";
import { reconcileServerChoice, retainUntilReceipts } from "@/app/lib/offlineConflictResolution";
import { confirmUpload, requestUploadUrl } from "@/app/lib/api/files";

export interface SyncResult {
  synced: number;
  failed: number;
  conflicts: number;
}

interface ConflictPayload {
  server_state?: unknown;
  fields?: string[];
}

const CHILD_RESOURCE_MAP: Record<string, string> = {
  activities: "activities",
  labor: "labor",
  equipment: "equipment",
  materials: "materials",
  "concrete-logs": "concrete_logs",
  "labor-camp": "labor_camp",
  incidents: "incidents",
};

async function parseBody(res: Response): Promise<Record<string, unknown>> {
  const raw = await res.text();
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, unknown>;
  } catch {
    return {};
  }
}

function extractConflict(body: Record<string, unknown>): ConflictPayload {
  const error = body.error as Record<string, unknown> | undefined;
  const details = (error?.details ?? body) as Record<string, unknown>;
  const conflict = (details?.conflict ?? body.conflict) as ConflictPayload | undefined;
  return conflict ?? {};
}

function parseChildEndpoint(endpoint: string): { resource: string; rowId: string | null } | null {
  const match = endpoint.match(/\/daily-reports\/[^/]+\/([^/]+)(?:\/([^/]+))?\/?$/);
  if (!match) return null;
  return { resource: match[1], rowId: match[2] ?? null };
}

async function updateChildEndpoints(projectId: string, actor: string, localReportId: string, serverReportId: string): Promise<void> {
  const pending = await getPendingQueue();
  for (const entry of pending) {
    const segment = `/daily-reports/${localReportId}/`;
    if (entry.actor_id === actor && entry.project_id === projectId && entry.local_id === localReportId
        && entry.entity_type !== "daily_report" && entry.endpoint.includes(segment)) {
      await updateQueueItem(entry.queue_id, {
        endpoint: entry.endpoint.replace(segment, `/daily-reports/${serverReportId}/`),
        local_id: serverReportId,
        server_id: serverReportId,
      });
    }
  }
}

function groupProjects(items: QueueItem[]): string[] {
  return [...new Set(items.map((i) => i.project_id))];
}

async function resolvePendingPhotoRefs(
  projectId: string,
  payload: Record<string, unknown>,
  photoIds: Set<string>,
  actor: string,
): Promise<Record<string, unknown>> {
  const clone = structuredClone(payload);
  for (const sectionKey of Object.values(CHILD_RESOURCE_MAP)) {
    const rows = clone[sectionKey];
    if (!Array.isArray(rows)) continue;
    for (const row of rows) {
      const photoRef = (row as { photo_file?: string }).photo_file;
      if (!photoRef || !String(photoRef).startsWith("pending:")) continue;
      const photoId = String(photoRef).slice("pending:".length);
      const pending = await getPendingPhoto(photoId);
      if (!pending || pending.project_id !== projectId || actor !== getStoredActorId()) {
        throw new Error("Pending photo unavailable");
      }
      photoIds.add(photoId);
      if (pending.uploaded_file_id) {
        row.photo_file = pending.uploaded_file_id;
        continue;
      }
      const { file_id, upload_url } = await requestUploadUrl(
        projectId,
        pending.filename,
        pending.content_type,
      );
      const put = await fetch(upload_url, {
        method: "PUT",
        body: pending.data,
        headers: { "Content-Type": pending.content_type },
      });
      if (!put.ok) throw new Error("photo upload failed");
      if (actor !== getStoredActorId()) throw new Error("Session changed");
      const confirmation = await confirmUpload(file_id, pending.data.byteLength);
      if (!confirmation.confirmed || confirmation.id !== file_id) throw new Error("Upload not confirmed");
      await savePendingPhoto({ ...pending, uploaded_file_id: file_id });
      row.photo_file = file_id;
    }
  }
  return clone;
}

async function buildReportBatchPayload(
  projectId: string,
  localId: string,
  headerItems: QueueItem[],
  childItems: QueueItem[],
): Promise<Record<string, unknown>> {
  const headers = headerItems.filter((item) => item.local_id === localId);
  const header = headers[0];
  const stored = await getOfflineReport(localId);
  const offline = stored && stored.project_id === projectId && stored.actor_id === header?.actor_id
    && (stored.unit ?? stored.canonical_unit) === (header?.unit ?? header?.canonical_unit)
    ? stored : undefined;
  const payload: Record<string, unknown> = {
    ...Object.assign({}, ...headers.map((item) => item.payload)),
    ...offline,
    local_id: localId,
  };
  delete payload.actor_id;

  for (const key of Object.values(CHILD_RESOURCE_MAP)) {
    if (Array.isArray(payload[key])) continue;
    const pendingKey = `_${key}` as keyof typeof payload;
    if (Array.isArray(payload[pendingKey])) {
      payload[key] = payload[pendingKey];
    }
  }

  for (const item of childItems.filter((i) => i.local_id === localId)) {
    const parsed = parseChildEndpoint(item.endpoint);
    if (!parsed || !Object.hasOwn(CHILD_RESOURCE_MAP, parsed.resource)) {
      throw new Error("Unrecognized report section");
    }
    const sectionKey = CHILD_RESOURCE_MAP[parsed.resource];
    const rows = payload[sectionKey];
    // The batch API replaces the whole section. Never infer an empty list
    // from a missing snapshot or apply a patch to a row we cannot identify.
    if (!Array.isArray(rows) || (item.method !== "POST" &&
        (!parsed.rowId || !rows.some((row) => row?.id === parsed.rowId)))) {
      throw new Error("Incomplete offline section");
    }
    if (item.method === "DELETE" && parsed.rowId) {
      payload[sectionKey] = rows.filter(
        (r) => String((r as { id?: string }).id) !== parsed.rowId,
      );
    } else if (item.method === "POST") {
      payload[sectionKey] = [...rows, item.payload];
    } else if (item.method === "PATCH" && parsed.rowId) {
      payload[sectionKey] = rows.map((r) =>
        String((r as { id?: string }).id) === parsed.rowId
          ? {
              ...(r as Record<string, unknown>),
              ...(item.payload as Record<string, unknown>),
            }
          : r,
      );
    }
  }

  for (const section of Object.values(CHILD_RESOURCE_MAP)) {
    if (section in payload && !Array.isArray(payload[section])) throw new Error("Invalid report section");
  }
  delete payload._offline;
  delete payload._dirty;
  delete payload.updated_at;
  delete payload.status;
  delete payload.project_id;
  return normalizePayloadWeather(payload);
}

async function syncProjectBatch(
  projectId: string,
  pending: QueueItem[],
): Promise<{ synced: number; failed: number; conflicts: number }> {
  let synced = 0;
  let failed = 0;
  let conflicts = 0;

  const projectPending = pending.filter((i) => i.project_id === projectId);
  const headerItems = projectPending.filter((i) => i.entity_type === "daily_report");
  const childItems = projectPending.filter((i) => i.entity_type !== "daily_report");

  const localIds = new Set(headerItems.map((item) => item.local_id));
  const actor = getStoredActorId();
  if (!actor || projectPending.some((item) => item.actor_id !== actor)) return { synced, failed, conflicts };
  const batchPayloads: Record<string, unknown>[] = [];
  const batchQueueIds: string[][] = [];
  const photos: Set<string>[] = [];

  // Never discover extra work by scanning dirty snapshots across all accounts.
  for (const localId of localIds) {
    const related = projectPending.filter((item) => item.local_id === localId);
    const photoIds = new Set<string>();
    try {
      const units = new Set(related.map((item) => item.unit ?? item.canonical_unit));
      if (!localId || units.size !== 1 || units.has(undefined)) throw new Error("Ambiguous report scope");
      const payload = await buildReportBatchPayload(projectId, localId, headerItems, childItems);
      batchPayloads.push(await resolvePendingPhotoRefs(projectId, payload, photoIds, actor));
      photos.push(photoIds);
      batchQueueIds.push(related.map((item) => item.queue_id));
    } catch {
      for (const item of related) {
        await updateQueueItem(item.queue_id, { status: "failed", error_message: i18n.t("errors.sync_offline_error") });
      }
      failed += related.length;
    }
  }

  if (batchPayloads.length === 0) return { synced, failed, conflicts };

  for (const ids of batchQueueIds) {
    for (const id of ids) await updateQueueItem(id, { status: "syncing" });
  }

  let result: SyncBatchResult;
  try {
    if (actor !== getStoredActorId()) throw new Error("Session changed");
    result = await syncBatch(projectId, batchPayloads);
  } catch {
    for (const ids of batchQueueIds) {
      for (const id of ids) {
        await updateQueueItem(id, {
          status: "failed",
          error_message: i18n.t("errors.sync_offline_batch_failed"),
        });
      }
    }
    return { synced: 0, failed: failed + batchQueueIds.flat().length, conflicts: 0 };
  }

  type Receipt = SyncBatchResult["results"][number];
  const receipts = new Map<string, Receipt | null>();
  for (const row of Array.isArray(result?.results) ? result.results : []) {
    if (row?.local_id) receipts.set(row.local_id, receipts.has(row.local_id) ? null : row);
  }
  for (const [i, payload] of batchPayloads.entries()) {
    const localId = payload.local_id as string;
    const queueIds = batchQueueIds[i];
    const row = receipts.get(localId);
    const syncSucceeded = row && (row.status === "created" || row.status === "merged")
      && typeof row.server_id === "string" && row.server_id.trim() !== ""
      && (row.child_errors === undefined || (Array.isArray(row.child_errors) && !row.child_errors.length));

    if (syncSucceeded) {
      for (const id of queueIds) {
        await updateQueueItem(id, { status: "synced", server_id: row.server_id });
      }
      if (row.server_id && localId) {
        await updateChildEndpoints(projectId, actor, localId, row.server_id);
        const stored = await getOfflineReport(localId);
        if (stored?.actor_id === actor && stored.project_id === projectId) {
          await updateOfflineReport(localId, { _dirty: false, _offline: false });
        }
        for (const photoId of photos[i]) await deletePendingPhoto(photoId);
      }
      synced += queueIds.length;
    } else if (row?.status === "conflict") {
      const serverPayload =
        row.server_payload && typeof row.server_payload === "object"
          ? row.server_payload
          : { server_id: row.server_id, reason: row.conflict_reason };
      const conflictFields = row.conflict_fields ?? [];
      for (const id of queueIds) {
        await addConflict({
          conflict_id: generateUUID(),
          queue_id: id,
          project_id: projectId,
          entity_type: "daily_report",
          local_payload: batchPayloads[i],
          server_payload: serverPayload,
          conflict_fields: conflictFields,
          conflict_reason: row.conflict_reason,
          status: "unresolved",
          created_at: new Date().toISOString(),
        });
        await updateQueueItem(id, {
          status: "failed",
          error_message: row.conflict_reason ?? i18n.t("errors.sync_offline_conflict"),
        });
      }
      conflicts += queueIds.length;
    } else {
      // Partial sync (e.g. non-empty child_errors with created/merged) must not
      // clear the offline dirty flag — recovery requires a retry.
      for (const id of queueIds) {
        await updateQueueItem(id, {
          status: "failed",
          error_message: row?.conflict_reason ?? i18n.t("errors.sync_offline_error"),
        });
      }
      failed += queueIds.length;
    }
  }

  return { synced, failed, conflicts };
}

async function syncRemainingItems(pending: QueueItem[]): Promise<SyncResult> {
  let synced = 0;
  let failed = 0;
  let conflicts = 0;

  for (const entry of pending) {
    await updateQueueItem(entry.queue_id, { status: "syncing" });
    try {
      if (entry.actor_id !== getStoredActorId()) throw new Error("Session changed");
      const res = await apiFetch(entry.endpoint, {
        method: entry.method,
        body: entry.method === "DELETE" ? undefined : JSON.stringify(entry.payload),
      });

      if (res.status === 409) {
        const body = await parseBody(res);
        const conflict = extractConflict(body);
        await addConflict({
          conflict_id: generateUUID(),
          queue_id: entry.queue_id,
          project_id: entry.project_id,
          entity_type: entry.entity_type,
          local_payload: entry.payload,
          server_payload: conflict.server_state ?? {},
          conflict_fields: conflict.fields ?? [],
          status: "unresolved",
          created_at: new Date().toISOString(),
        });
        await updateQueueItem(entry.queue_id, {
          status: "failed",
          error_message: i18n.t("errors.sync_offline_manual_review"),
        });
        conflicts++;
        continue;
      }

      if (!res.ok) throw new Error("sync failed");

      await updateQueueItem(entry.queue_id, { status: "synced" });
      synced++;
    } catch {
      await updateQueueItem(entry.queue_id, {
        status: "failed",
        error_message: i18n.t("errors.sync_server_error"),
      });
      failed++;
    }
  }

  return { synced, failed, conflicts };
}

async function persistFieldError(
  operationId: string,
  error: { field?: string; code?: string } | undefined,
): Promise<void> {
  if (!error?.field || !error.code) return;
  const operation = await getOperation(operationId);
  if (!operation?.client_id) return;
  const snapshot = await getLocalSnapshot(operation.local_report_id);
  if (!snapshot) return;
  const current = snapshot.field_errors[operation.client_id] ?? {};
  snapshot.field_errors = {
    ...snapshot.field_errors,
    [operation.client_id]: { ...current, [error.field]: error.code },
  };
  await saveLocalSnapshot(snapshot);
}

async function recoverOwnSyncing(actorId: string): Promise<void> {
  const db = await initDB();
  const syncing = await db.getAllFromIndex("offline_operations", "status", "syncing");
  for (const operation of recoverAbandonedSyncing(syncing.filter((item) => item.actor_id === actorId))) {
    if (operation.status === "pending") {
      await updateOperation(operation.operation_id, { status: "pending" });
    }
  }
  // Earlier clients classified valid receipts for local-id updates/deletes as
  // failed without an error. Replaying their original IDs recovers the receipt.
  const failed = await db.getAllFromIndex("offline_operations", "status", "failed");
  for (const operation of failed) {
    if (
      operation.actor_id === actorId
      && (operation.operation_kind === "update" || operation.operation_kind === "delete")
      && operation.client_id
      && operation.target_server_id === operation.client_id
      && !operation.error_code
      && !operation.error_message
    ) {
      await updateOperation(operation.operation_id, { status: "pending" });
    }
  }
}

const SYNC_OWNER_TAB_KEY = "ipcas-sync-owner-tab";

/** Stable per browser tab so auto-sync and row-retry share the claim lease. */
function getSyncOwnerTab(): string {
  if (typeof sessionStorage !== "undefined") {
    const existing = sessionStorage.getItem(SYNC_OWNER_TAB_KEY);
    if (existing) return existing;
    const created =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `tab-${Date.now()}`;
    sessionStorage.setItem(SYNC_OWNER_TAB_KEY, created);
    return created;
  }
  return typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : "tab";
}

async function claimProject(actorId: string, projectId: string, ownerTab: string) {
  const db = await initDB();
  const claimId = `${actorId}:${projectId}`;
  const tx = db.transaction("offline_claims", "readwrite");
  const existing = await tx.store.get(claimId);
  const now = Date.now();
  const decision = decideClaim(existing, {
    claim_id: claimId,
    scope: projectId,
    actor_id: actorId,
    project_id: projectId,
    owner_tab: ownerTab,
    acquired_at: new Date(now).toISOString(),
    expires_at: new Date(now + CLAIM_LEASE_MS).toISOString(),
  }, now);
  if (!decision.acquired) return null;
  await tx.store.put(decision.claim);
  await tx.done;
  return decision.claim.fencing_token;
}

/** User-initiated retry waits out another tab's lease instead of silently no-oping. */
async function claimProjectForRetry(actorId: string, projectId: string, ownerTab: string) {
  const deadline = Date.now() + CLAIM_LEASE_MS + 2_000;
  while (Date.now() <= deadline) {
    const token = await claimProject(actorId, projectId, ownerTab);
    if (token != null) return token;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return null;
}

export async function syncSelectedUnitOperations(
  actorId: string,
  operationIds: string[],
): Promise<SyncResult> {
  if (!actorId || actorId !== getStoredActorId() || !getStoredAccessToken() || operationIds.length === 0) {
    return { synced: 0, failed: 0, conflicts: 0 };
  }
  const selected = new Set(operationIds);
  const pending = (await getPendingOperations(actorId)).filter((op) =>
    selected.has(op.operation_id),
  );
  return syncUnitOperationBatch(actorId, pending, { waitForClaim: true });
}

export async function syncPendingUnitOperations(actorId: string): Promise<SyncResult> {
  if (!actorId || actorId !== getStoredActorId() || !getStoredAccessToken()) return { synced: 0, failed: 0, conflicts: 0 };
  await recoverOwnSyncing(actorId);
  const pending = await getPendingOperations(actorId);
  return syncUnitOperationBatch(actorId, pending);
}

async function syncUnitOperationBatch(
  actorId: string,
  pending: Awaited<ReturnType<typeof getPendingOperations>>,
  options: { waitForClaim?: boolean } = {},
): Promise<SyncResult> {
  let synced = 0;
  let failed = 0;
  let conflicts = 0;
  const byProject = new Map<string, typeof pending>();
  for (const operation of pending) {
    const list = byProject.get(operation.project_id) ?? [];
    list.push(operation);
    byProject.set(operation.project_id, list);
  }
  const ownerTab = getSyncOwnerTab();
  for (const [projectId, operations] of byProject) {
    const fencingToken = options.waitForClaim
      ? await claimProjectForRetry(actorId, projectId, ownerTab)
      : await claimProject(actorId, projectId, ownerTab);
    if (fencingToken == null) continue;
    const ready = [];
    for (const operation of operations) {
      const snapshot = await getLocalSnapshot(operation.local_report_id);
      if (!snapshot || snapshot.actor_id !== actorId || snapshot.project_id !== projectId || snapshot.unit !== operation.unit) {
        failed += 1;
        continue;
      }
      const legacyLocalReference = operation.base_report_id === undefined &&
        operation.operation_kind !== "create_report" && snapshot.server_report_id === snapshot.local_report_id &&
        (await getOperationsForReport(snapshot.local_report_id)).some((op) => op.operation_kind === "create_report");
      ready.push(operationToV2(operation, snapshot.report_date, legacyLocalReference ? null : snapshot.server_report_id));
    }
    if (ready.length === 0) continue;
    if (actorId !== getStoredActorId()) break;
    let response: Awaited<ReturnType<typeof syncOperationsV2>>;
    try {
      response = await syncOperationsV2(projectId, buildSyncRequest(ready));
    } catch (err) {
      if (actorId !== getStoredActorId()) break;
      if (err instanceof ApiRequestError && err.status === 403) {
        for (const operation of ready) {
          await updateOperation(operation.operation_id, {
            status: "failed",
            error_code: "permission_denied",
            error_message: i18n.t("errors.permission_revoked"),
          });
          failed += 1;
        }
        continue;
      }
      throw err;
    }
    const db = await initDB();
    const currentClaim = await db.get("offline_claims", `${actorId}:${projectId}`);
    if (actorId !== getStoredActorId() || !currentClaim || !ackAllowed(currentClaim, fencingToken)) continue;
    const decision = reconcileOperationAcks(
      ready.map((item) => item.operation_id),
      response,
      ready.map((item) => ({
        operation_id: item.operation_id,
        action: item.action,
        target: item.target,
      })),
    );
    for (const mapping of decision.mappings) {
      const queued = operations.find((op) => op.operation_id === mapping.operationId);
      if (queued?.operation_kind === "create_report" && mapping.serverId) {
        const tx = db.transaction(["local_snapshots", "offline_operations"], "readwrite");
        const snapshots = tx.objectStore("local_snapshots");
        const opStore = tx.objectStore("offline_operations");
        const snapshot = await snapshots.get(queued.local_report_id);
        const operation = await opStore.get(queued.operation_id);
        if (snapshot && operation) {
          await snapshots.put({ ...snapshot, server_report_id: mapping.serverId });
          await opStore.put({ ...operation, status: "synced", result: mapping });
        }
        await tx.done;
        if (!snapshot || !operation) continue;
      } else if (
        queued &&
        queued.target_type !== "header" &&
        (mapping.location !== undefined || mapping.serverId)
      ) {
        const tx = db.transaction(["local_snapshots", "offline_operations"], "readwrite");
        const snapshots = tx.objectStore("local_snapshots");
        const opStore = tx.objectStore("offline_operations");
        const snapshot = await snapshots.get(queued.local_report_id);
        const operation = await opStore.get(queued.operation_id);
        if (operation) {
          await opStore.put({ ...operation, status: "synced", result: mapping });
        }
        if (snapshot && queued.operation_kind !== "delete") {
          const matchesRow = (r: any) =>
            (mapping.clientId && r?.client_id === mapping.clientId) ||
            (queued.client_id && r?.client_id === queued.client_id) ||
            (mapping.serverId && String(r?.id ?? "") === mapping.serverId) ||
            (queued.target_server_id && String(r?.id ?? "") === queued.target_server_id);
          const canonicalPatch: Record<string, unknown> = {
            ...(mapping.serverId ? { id: mapping.serverId } : {}),
            ...(mapping.revision ? { sync_revision: mapping.revision } : {}),
            ...(mapping.location ? mapping.location : {}),
          };
          const patchList = (rows: unknown[] | undefined) =>
            Array.isArray(rows)
              ? rows.map((r) =>
                  matchesRow(r) ? { ...(r as Record<string, unknown>), ...canonicalPatch } : r,
                )
              : rows;
          const nextBase = patchList(snapshot.base_rows?.[queued.target_type]);
          const nextOverlay = patchList(snapshot.overlay_rows?.[queued.target_type]);
          await snapshots.put({
            ...snapshot,
            base_rows:
              nextBase !== undefined
                ? { ...snapshot.base_rows, [queued.target_type]: nextBase }
                : snapshot.base_rows,
            overlay_rows:
              nextOverlay !== undefined
                ? { ...snapshot.overlay_rows, [queued.target_type]: nextOverlay }
                : snapshot.overlay_rows,
          });
        }
        await tx.done;
        if (!operation) continue;
      } else {
        await updateOperation(mapping.operationId, { status: "synced", result: mapping });
      }
      synced += 1;
    }
    for (const operationId of decision.retained) {
      const matches = Array.isArray(response?.results)
        ? response.results.filter((item) => item?.operation_id === operationId) : [];
      if (matches.length !== 1) continue;
      const [match] = matches;
      if (match?.outcome === "conflict") {
        conflicts += 1;
        await updateOperation(operationId, { status: "conflict", error_code: match.error?.code ?? null, result: ready.find((item) => item.operation_id === operationId) });
        const sourceOp = operations.find((op) => op.operation_id === operationId);
        const snapshot = sourceOp ? await getLocalSnapshot(sourceOp.local_report_id) : undefined;
        if (sourceOp && snapshot) {
          await saveOfflineConflict({
            conflict_id: operationId,
            source_operation_ids: [operationId],
            local_report_id: sourceOp.local_report_id,
            actor_id: sourceOp.actor_id,
            project_id: sourceOp.project_id,
            unit: sourceOp.unit,
            reason_code: match.error?.code ?? "sync_conflict",
            local_snapshot: {
              overlay_header: snapshot.overlay_header,
              overlay_rows: snapshot.overlay_rows,
              report_date: snapshot.report_date,
              status: snapshot.status,
            },
            server_snapshot: match.target ?? null,
            status: "unresolved",
            created_at: new Date().toISOString(),
          });
        }
      } else if (match && match.outcome !== "retryable_failure" && match.outcome !== "success") {
        failed += 1;
        await updateOperation(operationId, {
          status: "failed",
          error_code: match.error?.code ?? null,
          error_message: match.error?.message ?? null,
        });
        await persistFieldError(operationId, match.error);
      }
    }
  }
  return { synced, failed, conflicts };
}

export async function syncPendingQueue(): Promise<SyncResult> {
  const pending = await getPendingQueue();
  if (pending.length === 0) return { synced: 0, failed: 0, conflicts: 0 };

  let synced = 0;
  let failed = 0;
  let conflicts = 0;

  for (const projectId of groupProjects(pending)) {
    const batchResult = await syncProjectBatch(projectId, pending);
    synced += batchResult.synced;
    failed += batchResult.failed;
    conflicts += batchResult.conflicts;
  }

  // Only child-only writes from this run may go directly to their endpoints.
  const reportKey = (entry: QueueItem) => `${entry.project_id}:${entry.local_id}`;
  const batched = new Set(pending.filter((item) => item.entity_type === "daily_report").map(reportKey));
  const remaining = pending.filter((entry) => !batched.has(reportKey(entry)));
  if (remaining.length > 0) {
    const rest = await syncRemainingItems(remaining);
    synced += rest.synced;
    failed += rest.failed;
    conflicts += rest.conflicts;
  }

  await clearSyncedItems();
  return { synced, failed, conflicts };
}

export async function retryFailedQueueItem(queueId: string): Promise<void> {
  await updateQueueItem(queueId, { status: "pending", retry_count: 0, error_message: null });
  await syncPendingQueue();
}

export async function discardFailedQueueItem(queueId: string): Promise<void> {
  await removeQueueItem(queueId);
}

export async function acceptServerConflictScope(localReportId: string, selectedOperationIds: string[]): Promise<boolean> {
  const snapshot = await getLocalSnapshot(localReportId);
  if (!snapshot) return false;
  const operations = await getOperationsForReport(localReportId);
  const resolved = reconcileServerChoice(snapshot, operations, selectedOperationIds);
  if (retainUntilReceipts(selectedOperationIds, [])) {
    snapshot.overlay_rows = resolved.snapshot.overlay_rows;
    await saveLocalSnapshot(snapshot);
  }
  return true;
}

export async function discardV2Conflict(conflictId: string): Promise<void> {
  await updateOfflineConflict(conflictId, { status: "resolved_server" });
  const op = await getOperation(conflictId);
  if (op && op.status === "conflict") {
    await updateOperation(conflictId, {
      status: "failed",
      error_code: op.error_code ?? "discarded_after_conflict",
    });
  }
}

/** Explicit user-chosen correction transfer for an approved-report v2 conflict. */
export async function requestCorrectionTransfer(conflict: {
  conflict_id: string;
  local_report_id: string;
  project_id: string;
  unit: string;
  source_operation_ids: string[];
}): Promise<boolean> {
  const snapshot = await getLocalSnapshot(conflict.local_report_id);
  const source = await getOperation(conflict.source_operation_ids[0]);
  const actorId = getStoredActorId();
  if (!snapshot?.server_report_id || !source || !actorId ||
      source.actor_id !== actorId || snapshot.actor_id !== actorId ||
      source.local_report_id !== conflict.local_report_id || source.project_id !== conflict.project_id ||
      source.unit !== conflict.unit || conflict.source_operation_ids.length !== 1) return false;

  const original = source.result && typeof source.result === "object" && "scope" in source.result
    ? source.result
    : operationToV2(source, snapshot.report_date, snapshot.server_report_id);
  const db = await initDB();
  const claim = db.transaction("offline_conflicts", "readwrite");
  const stored = await claim.store.get(conflict.conflict_id);
  if (!stored || stored.actor_id !== actorId || stored.status !== "unresolved") {
    await claim.done;
    return false;
  }
  const operationId = stored.transfer_operation_id ?? generateUUID();
  await claim.store.put({ ...stored, transfer_operation_id: operationId });
  await claim.done;
  const response = await syncOperationsV2(conflict.project_id, {
    contract_version: 2,
    operations: [{
      operation_id: operationId,
      local_report_id: conflict.local_report_id,
      scope: {
        kind: "unit", unit: conflict.unit,
        report_date: snapshot.report_date, report_id: snapshot.server_report_id,
      },
      action: "correct_transfer",
      target: { kind: "header", server_id: snapshot.server_report_id },
      base_revision: null,
      depends_on: [],
      payload: { reason: "a8_02_explicit_correction_transfer", source_operation: original },
    }],
  });
  const result = response.results.find((item) => item.operation_id === operationId);
  const destination = result?.target?.report_id;
  if (getStoredActorId() !== actorId || result?.outcome !== "success" ||
      !response.synced_ids.includes(operationId) ||
      !destination || destination === snapshot.server_report_id ||
      result.target?.supersedes !== snapshot.server_report_id || result.target.server_id !== destination ||
      !result.target.revision) return false;
  const ack = db.transaction(["offline_conflicts", "offline_operations"], "readwrite");
  await ack.objectStore("offline_conflicts").put({
    ...stored, transfer_operation_id: operationId, status: "resolved_correction", destination_transfer_id: destination,
  });
  await ack.objectStore("offline_operations").put({ ...source, status: "synced", result });
  await ack.done;
  return true;
}
