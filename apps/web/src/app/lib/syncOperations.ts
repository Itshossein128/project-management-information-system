import type {
  SyncV2ActivityLocation,
  SyncV2Operation,
  SyncV2Request,
  SyncV2Response,
} from "./api/unit-reports.ts";
import type { OfflineOperation } from "./offlineDB.ts";

export const SYNC_OPERATIONS_V2_PATH = "/v1/projects/{project_id}/daily-reports/sync-operations/v2/";

const TARGET_KIND: Record<string, string> = {
  header: "header",
  activities: "activity",
  activity: "activity",
  labor: "labor",
  materials: "material",
  material: "material",
  machinery: "machinery",
  "general-activities": "general_activity",
  issues: "issue",
  visits: "visit",
  "hse-incidents": "hse",
};

export function operationToV2(
  operation: OfflineOperation,
  reportDate: string,
  serverReportId?: string | null,
): SyncV2Operation {
  const kind = TARGET_KIND[operation.target_type] ?? operation.target_type;
  const action = operation.operation_kind === "header_update" ? "update" : operation.operation_kind;
  // Unmapped drafts resolve through their create receipt. Keep the report
  // reference used at queue time so retries retain an identical envelope.
  const reportId = operation.base_report_id !== undefined
    ? operation.base_report_id
    : serverReportId ?? null;
  return {
    operation_id: operation.operation_id,
    local_report_id: operation.local_report_id,
    scope: {
      kind: "unit",
      unit: operation.unit,
      report_date: reportDate,
      report_id: reportId,
    },
    action,
    target: {
      kind,
      client_id: operation.client_id ?? null,
      server_id: operation.target_server_id ?? null,
    },
    base_revision: operation.base_target_revision ?? null,
    depends_on: operation.predecessor_ids,
    supersedes_operation_id: operation.supersedes_operation_id ?? null,
    payload: (operation.payload ?? {}) as Record<string, unknown>,
  };
}

export function buildSyncRequest(operations: SyncV2Operation[]): SyncV2Request {
  return { contract_version: 2, operations };
}

export interface AckDecision {
  acknowledged: string[];
  retained: string[];
  mappings: Array<{
    operationId: string;
    clientId: string | null;
    serverId: string | null;
    revision?: string | null;
    location?: SyncV2ActivityLocation | null;
  }>;
}

export interface AckRequestTarget {
  operation_id: string;
  action?: string;
  target?: {
    kind?: string | null;
    client_id?: string | null;
    server_id?: string | null;
  } | null;
}

function isSuccessItem(value: unknown): value is SyncV2Response["results"][number] {
  if (!value || typeof value !== "object") return false;
  const item = value as { operation_id?: unknown; outcome?: unknown };
  return typeof item.operation_id === "string" && item.outcome === "success";
}

/**
 * A success ack is valid only when the result target matches the requested
 * operation id and target identity. Creates must map client→server ids.
 */
export function isValidSuccessMapping(
  requested: AckRequestTarget | undefined,
  item: SyncV2Response["results"][number] | undefined,
): boolean {
  if (!requested || !item || !isSuccessItem(item)) return false;
  const reqTarget = requested.target ?? {};
  const resTarget = item.target ?? {};
  const reqClient = reqTarget.client_id ?? null;
  const reqServer = reqTarget.server_id ?? null;
  const resClient = resTarget.client_id ?? null;
  const resServer = resTarget.server_id ?? null;
  const reqKind = reqTarget.kind ?? null;
  const resKind = resTarget.kind ?? null;
  const { action } = requested;

  if (reqKind && resKind && reqKind !== resKind) return false;
  if (reqClient && reqClient !== resClient) return false;
  // The form uses the client id until a newly queued row has a server id.
  // Keep the original request intact so a replay still matches its receipt.
  const localRowTarget = (action === "update" || action === "delete") && reqServer === reqClient;
  if (reqServer && !localRowTarget && reqServer !== resServer) return false;
  if (action === "create" || action === "create_report" || action === "update" || action === "delete") {
    return Boolean(resServer);
  }
  return true;
}

/**
 * Acknowledge an operation only when its own result is a unique success,
 * `synced_ids` lists that same operation id, and the target mapping is valid
 * for the requested operation. Order is irrelevant.
 */
export function reconcileOperationAcks(
  requestedIds: string[],
  response: SyncV2Response | null | undefined,
  requestedOps?: AckRequestTarget[],
): AckDecision {
  const acknowledged: string[] = [];
  const retained: string[] = [];
  const mappings: AckDecision["mappings"] = [];
  const results = Array.isArray(response?.results) ? response.results : [];
  const synced = new Set(Array.isArray(response?.synced_ids) ? response.synced_ids : []);
  const requested = new Set(requestedIds);
  const byId = new Map((requestedOps ?? []).map((op) => [op.operation_id, op]));

  const grouped = new Map<string, SyncV2Response["results"]>();
  for (const item of results) {
    if (!item || typeof item.operation_id !== "string" || !requested.has(item.operation_id)) {
      continue;
    }
    const list = grouped.get(item.operation_id) ?? [];
    list.push(item);
    grouped.set(item.operation_id, list);
  }

  for (const operationId of requestedIds) {
    const matches = grouped.get(operationId) ?? [];
    const item = matches.length === 1 ? matches[0] : undefined;
    const requestedOp = byId.get(operationId);
    const consistent =
      isSuccessItem(item)
      && synced.has(operationId)
      && (requestedOps == null || isValidSuccessMapping(requestedOp, item));
    if (!consistent) {
      retained.push(operationId);
      continue;
    }
    acknowledged.push(operationId);
    mappings.push({
      operationId,
      clientId: item.target?.client_id ?? null,
      serverId: item.target?.server_id ?? null,
      revision: item.target?.revision ?? null,
      ...(item.location !== undefined ? { location: item.location } : {}),
    });
  }
  return { acknowledged, retained, mappings };
}
