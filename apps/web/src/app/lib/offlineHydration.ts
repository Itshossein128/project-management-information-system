import type { SyncV2ActivityLocation } from "./api/unit-reports.ts";
import type { LocalReportSnapshot, OfflineOperation } from "./offlineDB.ts";

const CLEARED_EXECUTION_LOCATION_FIELDS: Record<string, null> = {
  execution_location_name: null,
  execution_location_code: null,
  execution_location_path: null,
  execution_location_grid_axis: null,
  execution_location_elevation: null,
  execution_location_is_active: null,
};

interface SyncedOperationResult {
  clientId?: string | null;
  serverId?: string | null;
  revision?: string | null;
  location?: SyncV2ActivityLocation | null;
}

function latestMatchingOperation(
  row: Record<string, unknown>,
  section: string,
  operations: OfflineOperation[],
  clientIdToServerId?: Map<string, string>,
): OfflineOperation | undefined {
  const rowClientId = row.client_id != null ? String(row.client_id) : "";
  const rowServerId = row.id != null ? String(row.id) : "";
  const mappedServerId = rowClientId ? clientIdToServerId?.get(rowClientId) : undefined;
  const matches = operations.filter((op) => {
    if (op.target_type !== section) return false;
    const mapping = op.result as SyncedOperationResult | null | undefined;
    const opServerId = mapping?.serverId || op.target_server_id || "";
    return (
      (Boolean(op.client_id) && Boolean(rowClientId) && op.client_id === rowClientId) ||
      (Boolean(op.target_server_id) && Boolean(rowServerId) && op.target_server_id === rowServerId) ||
      (Boolean(opServerId) && Boolean(rowServerId) && opServerId === rowServerId) ||
      (Boolean(opServerId) && Boolean(mappedServerId) && opServerId === mappedServerId)
    );
  });
  return matches.reduce<OfflineOperation | undefined>(
    (a, b) => (!a || b.created_at >= a.created_at ? b : a),
    undefined,
  );
}

function rowStatus(
  row: Record<string, unknown>,
  section: string,
  operations: OfflineOperation[],
  clientIdToServerId?: Map<string, string>,
) {
  const latest = latestMatchingOperation(row, section, operations, clientIdToServerId);
  if (!latest) return "pending";
  return latest.status === "syncing" ? "sending" : latest.status;
}

function mergeActivityOverlayRow(
  sRow: Record<string, unknown>,
  oRow: Record<string, unknown>,
  sectionKey: string,
): Record<string, unknown> {
  if (sectionKey !== "activities" || !("execution_location_ref" in oRow)) {
    return { ...sRow, ...oRow };
  }
  const baseRef = sRow.execution_location_ref ?? null;
  const nextRef = oRow.execution_location_ref ?? null;
  if (nextRef == null || nextRef === "" || nextRef !== baseRef) {
    // Never let stale server location display metadata bleed through when an
    // offline edit changed or cleared execution_location_ref.
    return {
      ...sRow,
      ...CLEARED_EXECUTION_LOCATION_FIELDS,
      ...oRow,
      execution_location_ref: nextRef === "" ? null : nextRef,
    };
  }
  return { ...sRow, ...oRow };
}

function applySyncedLocationAck(
  row: Record<string, unknown>,
  latestOp: OfflineOperation | undefined,
  options: { isServerRow: boolean },
): Record<string, unknown> {
  if (!latestOp || latestOp.status !== "synced") return row;
  const result = latestOp.result as SyncedOperationResult | null | undefined;
  if (!result) return row;

  const baseRevision = latestOp.base_target_revision ?? null;
  const rowRevision =
    typeof row.sync_revision === "string" && row.sync_revision
      ? row.sync_revision
      : null;

  // When reconciling against a fresher server GET whose revision has moved past
  // this synced op's base revision (and doesn't match), keep server row authoritative.
  if (
    options.isServerRow &&
    rowRevision &&
    result.revision &&
    rowRevision !== baseRevision &&
    rowRevision !== result.revision
  ) {
    return row;
  }

  return {
    ...row,
    ...(result.serverId ? { id: result.serverId } : {}),
    ...(result.revision ? { sync_revision: result.revision } : {}),
    ...(result.location ? result.location : {}),
  };
}

function fieldErrorFor(snapshot: LocalReportSnapshot, row: object) {
  const record = row as { client_id?: unknown; id?: unknown };
  const clientId = String(record.client_id ?? record.id ?? "");
  const fields = snapshot.field_errors?.[clientId];
  if (!fields) return {};
  const [field, code] = Object.entries(fields)[0] ?? [];
  if (!field || !code) return {};
  return { field_error: { field, code } };
}

export interface ReconciledReportData<THeader = Record<string, unknown>, TRow = Record<string, unknown>> {
  header: THeader;
  rows: TRow[];
}

export function reconcileServerWithLocalSnapshot<
  THeader extends Record<string, unknown> = Record<string, unknown>,
  TRow extends object = Record<string, unknown>,
>(
  serverHeader: THeader,
  serverRows: TRow[] = [],
  snapshot: LocalReportSnapshot | null | undefined,
  sectionKey?: string,
  operations: OfflineOperation[] = [],
): ReconciledReportData<THeader, TRow> {
  const mergedHeader: THeader = {
    ...serverHeader,
    ...(snapshot?.overlay_header as Partial<THeader> | undefined),
  };

  if (!sectionKey || !snapshot) {
    const rowsWithStatus = (serverRows || []).map((row) => ({
      ...row,
      sync_status: (row as any).sync_status ?? "synced",
    }));
    return { header: mergedHeader, rows: rowsWithStatus as TRow[] };
  }

  const tombstones = new Set(snapshot.tombstones?.[sectionKey] ?? []);
  const overlayRows = (snapshot.overlay_rows?.[sectionKey] ?? []) as Record<string, unknown>[];

  const clientIdToServerId = new Map<string, string>();
  for (const op of operations) {
    if (op.target_type !== sectionKey || op.status !== "synced") continue;
    const mapping = op.result as SyncedOperationResult | null | undefined;
    const cid = mapping?.clientId || op.client_id;
    const sid = mapping?.serverId || op.target_server_id;
    if (cid && sid) {
      clientIdToServerId.set(String(cid), String(sid));
    }
  }

  const matchedOverlayIndices = new Set<number>();
  const reconciledRows: Record<string, unknown>[] = [];

  for (const sRow of serverRows || []) {
    const sRecord = sRow as Record<string, unknown>;
    const sId = String(sRecord.id ?? "");
    const cId = String(sRecord.client_id ?? "");

    if ((sId && tombstones.has(sId)) || (cId && tombstones.has(cId))) {
      continue;
    }

    const overlayIdx = overlayRows.findIndex((oRow) => {
      const oCId = String(oRow.client_id ?? "");
      const mappedServerId = oCId ? clientIdToServerId.get(oCId) : undefined;
      return (
        (sId && String(oRow.id ?? "") === sId) ||
        (cId && oCId === cId) ||
        (sId && oCId === sId) ||
        (sId && mappedServerId === sId)
      );
    });

    if (overlayIdx >= 0) {
      matchedOverlayIndices.add(overlayIdx);
      const oRow = overlayRows[overlayIdx]!;
      const latestOp = latestMatchingOperation(oRow, sectionKey, operations, clientIdToServerId);
      const status = !latestOp ? "pending" : latestOp.status === "syncing" ? "sending" : latestOp.status;
      if (status === "synced") {
        reconciledRows.push({
          ...applySyncedLocationAck(sRecord, latestOp, { isServerRow: true }),
          sync_status: "synced",
        });
      } else {
        reconciledRows.push({
          ...mergeActivityOverlayRow(sRecord, oRow, sectionKey),
          ...fieldErrorFor(snapshot, oRow),
          sync_status: status,
          _offline: true,
        });
      }
    } else {
      reconciledRows.push({
        ...sRecord,
        sync_status: (sRecord as any).sync_status ?? "synced",
      });
    }
  }

  for (let i = 0; i < overlayRows.length; i++) {
    if (!matchedOverlayIndices.has(i)) {
      const oRow = overlayRows[i]!;
      const oId = String(oRow.id ?? "");
      const oCId = String(oRow.client_id ?? "");
      if ((oId && tombstones.has(oId)) || (oCId && tombstones.has(oCId))) {
        continue;
      }
      const latestOp = latestMatchingOperation(oRow, sectionKey, operations, clientIdToServerId);
      const status = rowStatus(oRow, sectionKey, operations, clientIdToServerId);
      if (status === "synced") {
        reconciledRows.push({
          ...applySyncedLocationAck(oRow, latestOp, { isServerRow: false }),
          sync_status: "synced",
          _offline: false,
        });
      } else {
        reconciledRows.push({
          ...oRow,
          ...fieldErrorFor(snapshot, oRow),
          sync_status: status,
          _offline: true,
        });
      }
    }
  }

  return {
    header: mergedHeader,
    rows: reconciledRows as TRow[],
  };
}
