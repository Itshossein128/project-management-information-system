# API & Service Contracts: Resource Discrepancies, Idempotency, & Reconciliation (`A.8.03`)

**Feature**: `067-a8-resource-discrepancies` (`A.8.03`) | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

All routes stay under the existing `/api/v1/projects/{project_pk}/...` namespace. Machine-readable identifiers, status codes, and error codes remain language-independent (Constitution Principle III).

---

## 1. Unified Online & Offline Idempotency Contract (FR-001, FR-004)

### 1.1 Direct Online Unit Section Creation
- **Endpoints**:
  - `POST /api/v1/projects/{project_pk}/units/{unit}/daily-reports/{pk}/activities/`
  - `POST /api/v1/projects/{project_pk}/units/{unit}/daily-reports/{pk}/labor/`
  - `POST /api/v1/projects/{project_pk}/units/{unit}/daily-reports/{pk}/machinery/`
  - `POST /api/v1/projects/{project_pk}/units/{unit}/daily-reports/{pk}/materials/`
- **Optional Header**: `Idempotency-Key: <UUIDv4>` (alias: `X-Operation-Id: <UUIDv4>`).
- **Permissions**: `IsAuthenticated`, `IsProjectMember`, `HasProjectPermission(edit_reports)`; unit report must be current and in `draft` or `rejected` state.
- **Behavior**:
  - If header absent: normal creation (backward-compatible).
  - If header present and malformed (non-UUID): `400 Bad Request` with `{"error": {"code": "invalid_idempotency_key", "message": "..."}}`.
  - Under the transaction locking `(project, report)`, lookup `OfflineOperationReceipt(project, actor=request.user, operation_id=key)`:
    - **First delivery**: validate & save rows; store `OfflineOperationReceipt(outcome='success', fingerprint=sha256(canonical_envelope), result={'status_code': 201, 'data': serialized_rows})`; return `201 Created` with serialized rows.
    - **Identical replay** (same `operation_id` and matching `fingerprint`): return stored `result['data']` with **`200 OK`** and header `X-Idempotent-Replay: true`, creating **0** additional rows or receipts.
    - **Conflicting reuse** (same `operation_id` with different `fingerprint`): return `409 Conflict` with `{"error": {"code": "operation_id_reused", "message": "..."}}`.
- **Offline Sync v2**: `POST /api/v1/projects/{project_pk}/daily-reports/sync-operations/v2/` continues using the identical `OfflineOperationReceipt` store and contract (`specs/037-daily-offline-sync/contracts/sync-v2.md`), enforcing single-row uniqueness for repeated `operation_id` and `client_row_id` creates and accepting the extended `return`/`waste`, nullable `quantity`, and explicit `0` activity/material payloads via `validate_material_rows` / `validate_activity_rows`.

### 1.2 Derived Daily Summary Read-Only Enforcement
- **Endpoints**: All `POST`, `PATCH`, `DELETE` paths on `DailyReportChildViewSet` (`activities`, `labor`, `equipment`, `materials`, `concrete-logs`, `labor-camp`, `incidents`), plus batch upserts and offline sync payloads targeting derived sections.
- **Response on attempt**: `403` / `400` / `409` per `field_reports.services.derived_lock.assert_child_row_mutable` with stable code `derived_readonly` and localized Persian/English message; **0** rows created, updated, or deleted.

---

## 2. Unit Material & Activity Validation Contract Extensions (FR-005, FR-014, FR-015)

### 2.1 Unit Materials (`POST` / `PATCH .../materials/`)
- `transaction_type`: required; allowed choices expanded to:
  - `'receipt'` (requires non-empty `warehouse_document_reference`)
  - `'consumption'` (requires non-empty `consumption_location`)
  - `'return'` (`warehouse_document_reference` optional; `consumption_location` optional)
  - `'waste'` (`warehouse_document_reference` optional; `consumption_location` optional)
- `quantity`: nullable `Decimal(18, 4)`:
  - `quantity < 0` → `422` with backward-compatible `code: 'quantity_must_be_positive'` and updated localized FA/EN message stating negative values are invalid (`>= 0` allowed).
  - `quantity == 0` (e.g. `0`, `0.00`, `0.0000`) → **accepted** and persisted as `Decimal('0.0000')` (explicit measured zero).
  - `quantity is None` → **accepted** and persisted as `None` (unrecorded/unset; never coerced to `0`).
- `material_ref`: must belong to `project_pk` and `is_deleted=False`, else `422` with `code: 'reference_not_in_project_scope'`.

### 2.2 Unit Executed Activities (`POST` / `PATCH .../activities/`)
- `quantity`: nullable `Decimal(18, 4)` per ratified `C02`:
  - `quantity < 0` → `422` with backward-compatible `code: 'quantity_must_be_positive'` and updated localized FA/EN message stating negative values are invalid (`>= 0` allowed).
  - `quantity == 0` / `0.00` → **accepted** as measured zero (`quantity_measured=True` in summary).
  - `quantity is None` → **accepted** as unset/not-measured (`quantity_measured=False` in summary; never coerced to `0`).
- Domain-invalid positive-only fields remain unchanged: concrete `volume_m3 > 0` (`volume_must_be_positive`) and hydrostatic `test_pressure_bar > 0` (`invalid_test_pressure_value`).

---

## 3. Document-Anchored Material Reconciliation Contract (FR-006–FR-009, FR-017, FR-021)

### 3.1 Read-Only Reconciliation Inspection
- **Endpoint**: `GET /api/v1/projects/{project_pk}/daily-reports/{pk}/materials-reconciliation/`
- **Permissions (`DailyReportViewSet.required_permission` & `get_permissions()` branching on `GET`)**: `IsAuthenticated`, `IsProjectMember` (supports Constitution Principle I bounded same-org admin/superuser read-only observation via `permissions/project.py`), `HasProjectPermission(view_reports)`.
- **Side Effects**: **STRICTLY NONE** (`persist=False`). Never modifies `DailyReportMaterial` rows or approved snapshots. Never discloses cross-project documents or restricted sensitive fields.

### 3.2 Explicit Authorized Reconciliation Refresh
- **Endpoint**: `POST /api/v1/projects/{project_pk}/daily-reports/{pk}/materials-reconciliation/`
- **Permissions (`DailyReportViewSet.required_permission` & `get_permissions()` branching on `POST`)**: `IsAuthenticated`, `HasProjectPermission(edit_reports)` (strictly requires active project membership + `edit_reports` with **zero** org-admin/superuser read-only observer bypass; read-only organizational observers and viewers WITHOUT `edit_reports` MUST receive `403 Forbidden`).
- **Lifecycle Guard**: Refuses `approved` (`report_locked`), `submitted` / `under_review` (`report_not_editable`), non-current (`historical_rebuild_rejected`), or soft-deleted (`rebuild_target_deleted`) reports with `400`/`409` and zero mutations.
- **Side Effects** (editable current draft/rejected only): Re-evaluates all active `DailyReportMaterial` rows via `reconcile_material_row` against current project-scoped `InventoryTransaction` records, persists `reconciliation_status`, `reconciliation_reason` (`discrepancy_reason or ''`), `reconciliation_document_id`, `reconciliation_document_quantity`, `reconciliation_document_unit`, `reconciliation_checked_at`, and updates `receipt_resolved` in BOTH directions (`True` ONLY when `transaction_type == 'receipt'`, `quantity is not None`, document is resolved in-project, and `unit_compatible is True`; `False` when `quantity_unset`, missing/deleted document, or `incompatible_unit`).

### 3.3 Response Envelope (`GET` and `POST`)
```json
{
  "report_id": "uuid",
  "report_status": "draft | submitted | under_review | approved | rejected",
  "persisted": false,
  "has_drift": false,
  "items": [
    {
      "material_entry_id": "uuid",
      "material_id": "uuid | null",
      "material_ref": "uuid | null",
      "material_description": "Portland Cement",
      "transaction_type": "receipt | issue | return | waste | unknown",
      "warehouse_document_reference": "WD-1406-001 | null",
      "recorded_qty": "25.0000 | null",
      "consumed_qty": "25.0000 | null",
      "quantity_is_unknown": false,
      "document_qty": "30.0000 | null",
      "reported_unit": "bag",
      "unit": "bag",
      "document_unit": "bag | null",
      "unit_compatible": true,
      "receipt_resolved": false,
      "status": "match | mismatch | insufficient_data",
      "discrepancy_reason": "quantity_mismatch | incompatible_unit | quantity_unset | document_reference_missing | document_not_found | document_quantity_missing | null",
      "snapshot_status": "match | mismatch | insufficient_data | null",
      "drift_detected": false,
      "evidence": {
        "resolved_document_id": "uuid | null",
        "basis": "specific_document"
      },
      "cross_check": {
        "global_balance": "120.0000 | null",
        "advisory_only": true
      }
    }
  ],
  "grouped_summary": [],
  "cross_check": {
    "basis": "global_balance_advisory_only"
  }
}
```
- Editable reports use the same live receipt decisions for reconciliation items and grouped quantities. Locked reports use stored receipt evidence for official totals. Live results remain available for drift inspection.
- Stored document IDs, quantities, units, and statuses are returned only when their evidence is attributable to the authorized project. A soft-deleted document in that project can still source historical evidence.
- **Status Resolution Rules**:
  1. `row.quantity is None` → `status: 'insufficient_data'`, `discrepancy_reason: 'quantity_unset'`, `recorded_qty: null`, `quantity_is_unknown: true`, `evidence.resolved_document_id: null` (for receipts, sets `receipt_resolved = False` so the row remains in `details` rather than verified-receipts `main_table` until quantity is recorded).
  2. Empty `warehouse_document_reference` → `status: 'insufficient_data'`, `discrepancy_reason: 'document_reference_missing'`.
  3. No `InventoryTransaction` in `project_pk` with matching `document_ref` and `is_deleted=False` (including when that `document_ref` exists ONLY in another project) → `status: 'insufficient_data'`, `discrepancy_reason: 'document_not_found'`, `evidence.resolved_document_id: null`.
  4. Resolved document has `quantity is None` → `status: 'insufficient_data'`, `discrepancy_reason: 'document_quantity_missing'`.
  5. Resolved document's `material.unit` exists and is incompatible with `row.unit` → `status: 'insufficient_data'`, `discrepancy_reason: 'incompatible_unit'`, `unit_compatible: false`, `document_unit: <unit>`, `evidence.resolved_document_id: <doc_id>`.
  6. Compatible units and `Decimal(row.quantity) == Decimal(doc.quantity)` → `status: 'match'`, `discrepancy_reason: null`, `unit_compatible: true`.
  7. Compatible units and `Decimal(row.quantity) != Decimal(doc.quantity)` → `status: 'mismatch'`, `discrepancy_reason: 'quantity_mismatch'`, `unit_compatible: true`.
- **Field Mapping Note**: `DailyReportMaterial.reconciliation_reason` stores `discrepancy_reason or ''` as the immutable snapshot string (`""` on `match`), whereas the live reconciliation endpoint returns `discrepancy_reason` (`null` on `match`).

---

## 4. Daily Summary Machinery, Labor, Materials & Drift Serializer Contracts (FR-010–FR-015, FR-020)

### 4.1 Machinery (`GET .../daily-reports/{pk}/` → `machinery`)
- Each row in `machinery.rows` includes:
  - `operating_hours`, `stoppage_hours`, `repair_hours`: numeric decimal string when recorded and valid (including `"0.00"`; non-conflicting multi-unit readings totaling `<= 24h` sum normally), **`null`** when unrecorded/unknown, when `mixed_known_unknown_hours` applies to that metric, OR when `hours_exceed_day_limit` (`combined operating + stoppage + repair > 24h`) triggers (all underlying unit source rows remain preserved intact in `provenance`).
  - `conflict_flags`: `string[]` (subset of `["conflicting_status", "hours_exceed_day_limit", "mixed_known_unknown_hours"]`).
  - `has_conflict`: `boolean` (`conflict_flags.length > 0`).
  - `provenance`: full multi-source list of every contributing unit, version, and source row.
- Each group in `machinery.type_summaries` includes:
  - `operating_hours`, `stoppage_hours`, `repair_hours`: numeric decimal string ONLY when ALL rows in the type have non-null values for that metric; **`null`** when ANY row in the type has `null` (unknown) for that metric.
  - `hours_incomplete`: `boolean`.
  - `has_conflict`: `boolean`.

### 4.2 Labor (`GET .../daily-reports/{pk}/` → `labor` & `labor_summary`)
- Each row in `labor`:
  - `work_hours` / `man_hours`: numeric decimal string **ONLY** when `report.worked_shifts` is non-empty AND every worked shift has a recorded `actual_duration_hours`; **`null`** whenever `worked_shifts` is empty or any worked shift lacks `actual_duration_hours` (NEVER falls back to `standard_shift_hours`, NEVER defaults to `8`h, NEVER coerces to `"0.00"`).
  - `man_hours_unknown`: `boolean`.
  - Confidential wage/rate fields (e.g., `daily_rate`) remain governed by Constitution Principle I and are never disclosed to read-only organizational observers lacking explicit sensitive-data permission.
- `labor_summary.totals`:
  - `counting_basis`: `'row_headcount_sum'` (explicitly not unique persons / `نفرروز`).
  - `indirect_man_hours`, `direct_man_hours`, `overall_man_hours` (and nested `indirect`/`direct`/`overall`.`man_hours`): numeric decimal string ONLY when all contributing rows have known `man_hours` from recorded actual worked-shift durations, else **`null`** with `man_hours_unknown: true`.

### 4.3 Materials Summary (`GET .../daily-reports/{pk}/` → `materials_summary`)
- `main_table`: strictly verified real receipts (`transaction_type == 'receipt' and receipt_resolved is True`, which requires non-null `quantity`, resolved same-project document, and compatible unit).
- `details`: all consumption (`issue`), `return`, `waste`, and unresolved/unclassified rows (including `quantity_unset` or `incompatible_unit` receipts).
- `grouped_summary`: per-material group includes `total_received`, `total_consumed`, `total_returned`, `total_waste`, `net_quantity`, plus `unknown_quantity_count` (rows with `quantity is None` excluded from numeric sums rather than coerced to `0`).
- Each serialized `DailyReportMaterial` row includes `reconciliation_reason` (snapshot code, `""` on `match`), `reconciliation_document_quantity`, `reconciliation_document_unit`, and `quantity_is_unknown` (`quantity is None`).

### 4.4 Changed-Source Drift (`aggregation.snapshot_source_comparison`)
- `compute_aggregation_fingerprint` incorporates both eligible unit-report rows AND referenced project-scoped warehouse documents (`InventoryTransaction` id, quantity, unit, `is_deleted`, `updated_at`).
- `aggregation.snapshot_source_comparison` returns `'changed'` whenever either an upstream unit report OR a referenced warehouse document changed since `aggregated_at`, without modifying approved snapshots.
