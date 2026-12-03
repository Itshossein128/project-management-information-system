import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { reconcileOperationAcks, SYNC_OPERATIONS_V2_PATH } from "../syncOperations.ts";

describe("sync operation acknowledgements (US3 / T031)", () => {
  it("posts the versioned collection with a trailing slash", () => {
    assert.equal(SYNC_OPERATIONS_V2_PATH.endsWith("/"), true);
    assert.match(SYNC_OPERATIONS_V2_PATH, /sync-operations\/v2\/$/);
  });

  it("matches acknowledgements by operation id, not response order", () => {
    const decision = reconcileOperationAcks(["op-a", "op-b"], {
      contract_version: 2,
      synced_ids: ["op-b", "op-a"],
      results: [
        { operation_id: "op-b", outcome: "success", target: { client_id: "c-b", server_id: "s-b" } },
        { operation_id: "op-a", outcome: "success", target: { client_id: "c-a", server_id: "s-a" } },
      ],
    });
    assert.deepEqual(decision.acknowledged, ["op-a", "op-b"]);
    assert.deepEqual(decision.mappings, [
      { operationId: "op-a", clientId: "c-a", serverId: "s-a" },
      { operationId: "op-b", clientId: "c-b", serverId: "s-b" },
    ]);
  });

  it("retains operations when results are missing, duplicated, unknown, or inconsistent", () => {
    const decision = reconcileOperationAcks(["keep", "missing", "dup", "extra-synced"], {
      contract_version: 2,
      synced_ids: ["keep", "not-success", "unknown-id"],
      results: [
        { operation_id: "keep", outcome: "success", target: { client_id: "c", server_id: "s" } },
        { operation_id: "dup", outcome: "success", target: { client_id: "c1", server_id: "s1" } },
        { operation_id: "dup", outcome: "success", target: { client_id: "c2", server_id: "s2" } },
        { operation_id: "not-success", outcome: "validation_error", error: { code: "invalid" } },
        { operation_id: "unknown-id", outcome: "success" },
        { operation_id: "", outcome: "success" },
      ],
    });
    assert.deepEqual(decision.acknowledged, ["keep"]);
    assert.deepEqual(decision.retained, ["missing", "dup", "extra-synced"]);
  });

  it("retains create success without a server target mapping (A.8.02)", () => {
    const decision = reconcileOperationAcks(
      ["create-1", "create-2"],
      {
        contract_version: 2,
        synced_ids: ["create-1", "create-2"],
        results: [
          { operation_id: "create-1", outcome: "success" },
          { operation_id: "create-2", outcome: "success", target: { server_id: "s-2" } },
        ],
      },
      [
        {
          operation_id: "create-1",
          action: "create",
          target: { kind: "material", client_id: "c-1", server_id: null },
        },
        {
          operation_id: "create-2",
          action: "create",
          target: { kind: "material", client_id: "c-2", server_id: null },
        },
      ],
    );
    assert.deepEqual(decision.acknowledged, []);
    assert.deepEqual(decision.retained, ["create-1", "create-2"]);
  });

  it("retains success with contradictory client/server mapping (A.8.02)", () => {
    const decision = reconcileOperationAcks(
      ["op-x"],
      {
        contract_version: 2,
        synced_ids: ["op-x"],
        results: [
          {
            operation_id: "op-x",
            outcome: "success",
            target: { kind: "labor", client_id: "other-client", server_id: "s-1" },
          },
        ],
      },
      [
        {
          operation_id: "op-x",
          action: "create",
          target: { kind: "labor", client_id: "expected-client", server_id: null },
        },
      ],
    );
    assert.deepEqual(decision.acknowledged, []);
    assert.deepEqual(decision.retained, ["op-x"]);
  });

  it("acknowledges updates and deletes addressed by a local row id", () => {
    const requested = [
      { operation_id: "update-local", action: "update", target: { kind: "labor", client_id: "local-a", server_id: "local-a" } },
      { operation_id: "delete-local", action: "delete", target: { kind: "material", client_id: "local-b", server_id: "local-b" } },
      { operation_id: "update-server", action: "update", target: { kind: "labor", client_id: "local-c", server_id: "server-c" } },
    ];
    const ids = requested.map((operation) => operation.operation_id);
    const decision = reconcileOperationAcks(ids, {
      contract_version: 2,
      synced_ids: ids,
      results: [
        { operation_id: "update-local", outcome: "success", target: { kind: "labor", client_id: "local-a", server_id: "server-a" } },
        { operation_id: "delete-local", outcome: "success", target: { kind: "material", client_id: "local-b", server_id: "server-b" } },
        { operation_id: "update-server", outcome: "success", target: { kind: "labor", client_id: "local-c", server_id: "server-other" } },
      ],
    }, requested);
    assert.deepEqual(decision.acknowledged, ["update-local", "delete-local"]);
    assert.deepEqual(decision.retained, ["update-server"]);
  });
});
