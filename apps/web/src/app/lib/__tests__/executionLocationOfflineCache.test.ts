import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { queryKeys } from "../react-query-keys.ts";
import {
  executionLocationCacheKey,
  type LocalReportSnapshot,
  type OfflineOperation,
} from "../offlineDB.ts";
import {
  isConnectivityOrTemporaryServiceError,
  isExecutionLocationAccessDeniedError,
  loadActiveExecutionLocationCatalog,
  type ExecutionLocationCacheRecord,
} from "../executionLocationCatalog.ts";
import { reconcileServerWithLocalSnapshot } from "../offlineHydration.ts";
import { reconcileOperationAcks } from "../syncOperations.ts";

describe("execution-locations query keys & actor-scoped cache keys (T041, T047)", () => {
  it("normalizes projectId across root, registry, and active picker query keys so mutations invalidate both", () => {
    const rootNum = queryKeys.executionLocationsRoot(42);
    const rootStr = queryKeys.executionLocationsRoot("42");
    const registry = queryKeys.executionLocations("42");
    const active = queryKeys.activeExecutionLocations("42");

    assert.deepEqual(rootNum, rootStr);
    assert.deepEqual(rootStr, ["projects", "42", "execution-locations"]);
    assert.deepEqual(registry.slice(0, rootStr.length), rootStr);
    assert.deepEqual(active.slice(0, rootStr.length), rootStr);
    assert.deepEqual(active[3], { activeOnly: true });
  });

  it("scopes offline execution-location catalog keys by both actor_id and project_id", () => {
    const a1p1 = executionLocationCacheKey("proj-1", "actor-a");
    const a2p1 = executionLocationCacheKey("proj-1", "actor-b");
    const a1p2 = executionLocationCacheKey("proj-2", "actor-a");

    assert.notEqual(a1p1, a2p1);
    assert.notEqual(a1p1, a1p2);
    assert.equal(a1p1, "actor-a:proj-1");
  });
});

describe("execution-locations explicit access denial eviction vs connectivity fallback (T048)", () => {
  const sampleCatalog = {
    results: [
      {
        id: "loc-1",
        code: "P1",
        name: "قطعه ۱",
        full_path: "قطعه ۱",
      },
    ],
    can_manage: true,
    cached_at: "2026-04-01T10:00:00.000Z",
  };

  function makeMemoryStore(initial?: Record<string, ExecutionLocationCacheRecord>) {
    const map = new Map<string, ExecutionLocationCacheRecord>(
      Object.entries(initial ?? {}),
    );
    return {
      map,
      readCache: async (projectId: string, actorId: string) =>
        map.get(executionLocationCacheKey(projectId, actorId)),
      writeCache: async (
        projectId: string,
        actorId: string,
        catalog: { results: unknown[]; can_manage: boolean },
      ) => {
        const cachedAt = "2026-04-02T12:00:00.000Z";
        map.set(executionLocationCacheKey(projectId, actorId), {
          results: catalog.results,
          can_manage: catalog.can_manage,
          cached_at: cachedAt,
        });
        return cachedAt;
      },
      deleteCache: async (projectId: string, actorId: string) => {
        map.delete(executionLocationCacheKey(projectId, actorId));
      },
    };
  }

  for (const deniedStatus of [401, 403, 404] as const) {
    it(`evicts actor/project cache and throws on explicit HTTP ${deniedStatus} denial`, async () => {
      const key = executionLocationCacheKey("proj-1", "actor-a");
      const otherKey = executionLocationCacheKey("proj-2", "actor-a");
      const store = makeMemoryStore({
        [key]: sampleCatalog,
        [otherKey]: sampleCatalog,
      });

      const httpError = Object.assign(new Error(`HTTP ${deniedStatus}`), {
        status: deniedStatus,
      });
      assert.equal(isExecutionLocationAccessDeniedError(httpError), true);
      assert.equal(isConnectivityOrTemporaryServiceError(httpError), false);

      await assert.rejects(
        () =>
          loadActiveExecutionLocationCatalog({
            projectId: "proj-1",
            actorId: "actor-a",
            isOffline: false,
            fetchRemote: async () => {
              throw httpError;
            },
            ...store,
          }),
        (err: unknown) => err === httpError,
      );

      // Revoked project cache is evicted; unrelated project cache remains intact
      assert.equal(store.map.has(key), false);
      assert.equal(store.map.has(otherKey), true);
    });
  }

  it("falls back to cached catalog on network TypeError and HTTP 503 temporary service failure", async () => {
    const key = executionLocationCacheKey("proj-1", "actor-a");
    const store = makeMemoryStore({ [key]: sampleCatalog });

    const netErr = new TypeError("Failed to fetch");
    assert.equal(isExecutionLocationAccessDeniedError(netErr), false);
    assert.equal(isConnectivityOrTemporaryServiceError(netErr), true);

    const fromNetErr = await loadActiveExecutionLocationCatalog({
      projectId: "proj-1",
      actorId: "actor-a",
      isOffline: false,
      fetchRemote: async () => {
        throw netErr;
      },
      ...store,
    });
    assert.equal(fromNetErr.fromCache, true);
    assert.equal(fromNetErr.results.length, 1);
    assert.equal(store.map.has(key), true);

    const svcErr = Object.assign(new Error("Service Unavailable"), { status: 503 });
    assert.equal(isConnectivityOrTemporaryServiceError(svcErr), true);

    const from503 = await loadActiveExecutionLocationCatalog({
      projectId: "proj-1",
      actorId: "actor-a",
      isOffline: false,
      fetchRemote: async () => {
        throw svcErr;
      },
      ...store,
    });
    assert.equal(from503.fromCache, true);
    assert.equal(from503.results.length, 1);
  });

  it("does not silently return cached data on HTTP 400 validation errors", async () => {
    const key = executionLocationCacheKey("proj-1", "actor-a");
    const store = makeMemoryStore({ [key]: sampleCatalog });
    const badReq = Object.assign(new Error("Bad Request"), { status: 400 });

    await assert.rejects(
      () =>
        loadActiveExecutionLocationCatalog({
          projectId: "proj-1",
          actorId: "actor-a",
          isOffline: false,
          fetchRemote: async () => {
            throw badReq;
          },
          ...store,
        }),
      (err: unknown) => err === badReq,
    );
  });
});

describe("offline Buildings activity location change, clear, and sync reconciliation (T051)", () => {
  const baseServerRow = {
    id: "act-row-1",
    row_number: 1,
    activity_description: "قالب‌بندی سقف",
    sync_revision: "rev-1",
    execution_location_ref: "loc-a",
    execution_location_name: "زون شمالی",
    execution_location_code: "Z-N",
    execution_location_path: "قطعه ۱۰ › بلوک ۳۲ › طبقه ۲ › زون شمالی",
    execution_location_grid_axis: "A-C / 1-4",
    execution_location_elevation: "+6.40m",
    execution_location_is_active: true,
    parcel: "قطعه ۱۰",
    block: "بلوک ۳۲",
    floor: "طبقه ۲",
    zone: "زون شمالی",
  };

  function makeSnapshot(overlayActivities: Record<string, unknown>[]): LocalReportSnapshot {
    return {
      local_report_id: "rep-1",
      actor_id: "actor-a",
      project_id: "proj-1",
      unit: "buildings",
      report_date: "2026-04-01",
      status: "draft",
      server_report_id: "rep-1",
      base_header: {},
      base_rows: { activities: [baseServerRow] },
      overlay_header: {},
      overlay_rows: { activities: overlayActivities },
      tombstones: {},
      field_errors: {},
      created_at: "2026-04-01T08:00:00Z",
      updated_at: "2026-04-01T08:05:00Z",
    };
  }

  it("clears stale server breadcrumb & metadata when an offline edit clears execution_location_ref to null", () => {
    const snapshot = makeSnapshot([
      {
        id: "act-row-1",
        client_id: "act-row-1",
        execution_location_ref: null,
        parcel: null,
        block: null,
        floor: null,
        zone: null,
      },
    ]);
    const ops: OfflineOperation[] = [
      {
        operation_id: "op-clear-1",
        local_report_id: "rep-1",
        base_report_id: "rep-1",
        client_id: "act-row-1",
        actor_id: "actor-a",
        project_id: "proj-1",
        unit: "buildings",
        operation_kind: "update",
        target_type: "activities",
        target_server_id: "act-row-1",
        base_target_revision: "rev-1",
        payload: { execution_location_ref: null, parcel: null, block: null, floor: null, zone: null },
        predecessor_ids: [],
        created_at: "2026-04-01T08:05:00Z",
        status: "pending",
      },
    ];

    const { rows } = reconcileServerWithLocalSnapshot({}, [baseServerRow], snapshot, "activities", ops);
    assert.equal(rows.length, 1);
    const row = rows[0] as Record<string, unknown>;
    assert.equal(row.sync_status, "pending");
    assert.equal(row.execution_location_ref, null);
    assert.equal(row.execution_location_path, null);
    assert.equal(row.execution_location_name, null);
    assert.equal(row.execution_location_code, null);
    assert.equal(row.execution_location_grid_axis, null);
    assert.equal(row.execution_location_elevation, null);
    assert.equal(row.execution_location_is_active, null);
    assert.equal(row.parcel, null);
    assert.equal(row.block, null);
    assert.equal(row.floor, null);
    assert.equal(row.zone, null);
  });

  it("replaces stale server breadcrumb & derived spatial values when an offline edit changes locA -> locB", () => {
    const snapshot = makeSnapshot([
      {
        id: "act-row-1",
        client_id: "act-row-1",
        execution_location_ref: "loc-b",
        execution_location_name: "زون جنوبی",
        execution_location_code: "Z-S",
        execution_location_path: "قطعه ۲۰ › بلوک ۵ › طبقه ۱ › زون جنوبی",
        execution_location_grid_axis: "D-F / 5-8",
        execution_location_elevation: "+3.20m",
        execution_location_is_active: true,
        parcel: "قطعه ۲۰",
        block: "بلوک ۵",
        floor: "طبقه ۱",
        zone: "زون جنوبی",
      },
    ]);
    const ops: OfflineOperation[] = [
      {
        operation_id: "op-change-1",
        local_report_id: "rep-1",
        base_report_id: "rep-1",
        client_id: "act-row-1",
        actor_id: "actor-a",
        project_id: "proj-1",
        unit: "buildings",
        operation_kind: "update",
        target_type: "activities",
        target_server_id: "act-row-1",
        base_target_revision: "rev-1",
        payload: { execution_location_ref: "loc-b" },
        predecessor_ids: [],
        created_at: "2026-04-01T08:06:00Z",
        status: "pending",
      },
    ];

    const { rows } = reconcileServerWithLocalSnapshot({}, [baseServerRow], snapshot, "activities", ops);
    const row = rows[0] as Record<string, unknown>;
    assert.equal(row.execution_location_ref, "loc-b");
    assert.equal(row.execution_location_path, "قطعه ۲۰ › بلوک ۵ › طبقه ۱ › زون جنوبی");
    assert.equal(row.execution_location_code, "Z-S");
    assert.equal(row.parcel, "قطعه ۲۰");
    assert.equal(row.block, "بلوک ۵");
    assert.equal(row.floor, "طبقه ۱");
    assert.equal(row.zone, "زون جنوبی");
  });

  it("preserves canonical location & revision in sync v2 acks and applies them on post-sync hydration", () => {
    const ackLocation = {
      execution_location_ref: "loc-b",
      execution_location_name: "زون جنوبی جدید",
      execution_location_code: "Z-S",
      execution_location_path: "قطعه ۲۰ › بلوک ۵ › طبقه ۱ › زون جنوبی جدید",
      execution_location_grid_axis: "D-F / 5-8",
      execution_location_elevation: "+3.20m",
      execution_location_is_active: true,
      parcel: "قطعه ۲۰",
      block: "بلوک ۵",
      floor: "طبقه ۱",
      zone: "زون جنوبی جدید",
    };

    const decision = reconcileOperationAcks(
      ["op-sync-1"],
      {
        contract_version: 2,
        synced_ids: ["op-sync-1"],
        results: [
          {
            operation_id: "op-sync-1",
            outcome: "success",
            target: {
              kind: "activity",
              client_id: "act-row-1",
              server_id: "act-row-1",
              report_id: "rep-1",
              revision: "rev-2",
            },
            location: ackLocation,
          },
        ],
      },
      [
        {
          operation_id: "op-sync-1",
          action: "update",
          target: { kind: "activity", client_id: "act-row-1", server_id: "act-row-1" },
        },
      ],
    );

    assert.deepEqual(decision.acknowledged, ["op-sync-1"]);
    assert.equal(decision.mappings[0]?.revision, "rev-2");
    assert.deepEqual(decision.mappings[0]?.location, ackLocation);

    const snapshot = makeSnapshot([
      {
        id: "act-row-1",
        client_id: "act-row-1",
        execution_location_ref: "loc-b",
        execution_location_path: "قدیمی پیش از همگام‌سازی",
      },
    ]);
    const syncedOp: OfflineOperation = {
      operation_id: "op-sync-1",
      local_report_id: "rep-1",
      base_report_id: "rep-1",
      client_id: "act-row-1",
      actor_id: "actor-a",
      project_id: "proj-1",
      unit: "buildings",
      operation_kind: "update",
      target_type: "activities",
      target_server_id: "act-row-1",
      base_target_revision: "rev-1",
      payload: { execution_location_ref: "loc-b" },
      predecessor_ids: [],
      created_at: "2026-04-01T08:07:00Z",
      status: "synced",
      result: decision.mappings[0],
    };

    // Hydrating against pre-sync base_rows (rev-1) applies canonical server location (rev-2)
    const { rows: hydratedFromBase } = reconcileServerWithLocalSnapshot(
      {},
      [baseServerRow],
      snapshot,
      "activities",
      [syncedOp],
    );
    const syncedRow = hydratedFromBase[0] as Record<string, unknown>;
    assert.equal(syncedRow.sync_status, "synced");
    assert.equal(syncedRow.sync_revision, "rev-2");
    assert.equal(syncedRow.execution_location_path, ackLocation.execution_location_path);
    assert.equal(syncedRow.zone, "زون جنوبی جدید");

    // Hydrating against a fresher server GET (rev-3) preserves server authority
    const fresherServerRow = {
      ...baseServerRow,
      sync_revision: "rev-3",
      execution_location_path: "قطعه ۳۰ › بلوک ۷",
    };
    const { rows: hydratedFromFreshServer } = reconcileServerWithLocalSnapshot(
      {},
      [fresherServerRow],
      snapshot,
      "activities",
      [syncedOp],
    );
    assert.equal(
      (hydratedFromFreshServer[0] as Record<string, unknown>).execution_location_path,
      "قطعه ۳۰ › بلوک ۷",
    );
  });
});
