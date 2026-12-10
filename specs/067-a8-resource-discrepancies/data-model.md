# Data Model: Resolve Resource Discrepancies, Duplicate Records, Zero-vs-Unknown Semantics, and Changed-Source Integrity (`A.8.03`)

**Feature**: `067-a8-resource-discrepancies` (`A.8.03`) | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

This model extends existing `sub_reports` and `field_reports` models minimally and additively (Constitution Principles II & V). No new parallel tables are introduced; all migrations preserve existing rows and are cleanly reversible.

---

## 1. Schema Changes & Migrations

### 1.1 `sub_reports.models.DisciplineSubReportMaterial` (`sub_reports` additive migration)

| Field | Current | Target (`A.8.03`) | Migration & Rollback Strategy |
|---|---|---|---|
| `transaction_type` | `choices=[('receipt', ...), ('consumption', ...)]` | `choices=[('receipt', 'Receipt'), ('consumption', 'Consumption'), ('return', 'Return'), ('waste', 'Waste')]` (`max_length=12` already fits) | Metadata-only choice expansion; zero data rewrite. |
| `quantity` | `DecimalField(max_digits=18, decimal_places=4)` (`null=False`) | `DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)` | Nullable relaxation; preserves all existing numeric rows. Rollback requires backfilling or validating no `NULL` rows remain before restoring `NOT NULL`. |

### 1.2 `field_reports.models.DailyReportMaterial` (`field_reports` additive migration)

| Field | Current | Target (`A.8.03`) | Migration & Rollback Strategy |
|---|---|---|---|
| `quantity` | `DecimalField(max_digits=18, decimal_places=4)` (`null=False`) | `DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)` | Nullable relaxation; preserves all existing rows. |
| `reconciliation_reason` *(new)* | *(absent)* | `CharField(max_length=40, blank=True, default='')` — stable code (`''`, `'quantity_mismatch'`, `'quantity_unset'`, `'document_reference_missing'`, `'document_not_found'`, `'document_quantity_missing'`, `'incompatible_unit'`). Persisted snapshot equivalent of the live reconciliation endpoint's `discrepancy_reason` (`''` when `discrepancy_reason is None`). | Additive non-null default `''`; preserves existing rows and snapshots exact discrepancy reason on approved versions. |
| `reconciliation_document_quantity` *(new)* | *(absent)* | `DecimalField(max_digits=18, decimal_places=4, null=True, blank=True)` | Additive nullable snapshot of resolved document quantity at check time. |
| `reconciliation_document_unit` *(new)* | *(absent)* | `CharField(max_length=40, blank=True, default='')` | Additive snapshot of resolved document unit at check time. |

*Note on `correction_service.CHILD_CLONE_SPECS`*: Add `'reconciliation_reason'`, `'reconciliation_document_quantity'`, and `'reconciliation_document_unit'` to the `DailyReportMaterial` clone field set so correction drafts preserve exact prior reconciliation snapshots until rebuilt.

### 1.3 `field_reports.models.DailyReportMachineryRow` (`field_reports` additive migration)

| Field | Current | Target (`A.8.03`) | Migration & Rollback Strategy |
|---|---|---|---|
| `conflict_flags` *(new)* | *(absent)* | `JSONField(default=list, blank=True)` — ordered list of stable codes: `'conflicting_status'`, `'hours_exceed_day_limit'`, `'mixed_known_unknown_hours'` | Additive default `[]`; preserves existing rows and keeps conflict state immutable on approved snapshots. |

*Note on `correction_service.CHILD_CLONE_SPECS`*: Add `'conflict_flags'` to the `DailyReportMachineryRow` clone field set.

---

## 2. Reused Unchanged Entities & Invariants

### 2.1 `sub_reports.models.OfflineOperationReceipt` (Unified Online + Offline Idempotency)
- **Fields**: `id`, `project`, `actor`, `operation_id` (UUID), `fingerprint` (SHA-256 canonical payload), `outcome` (`success` | `validation_error` | `conflict`), `result` (JSON), `created_at`.
- **Uniqueness Constraint**: `unique_offline_actor_operation` on `(project, actor, operation_id)`.
- **Usage**:
  - Offline sync v2 (`dispatch_operations` / `apply_idempotent_operation`).
  - Online section creates (`POST .../units/{unit}/daily-reports/{pk}/{activities|labor|machinery|materials}/`) when `Idempotency-Key` or `X-Operation-Id` UUID header is supplied:
    - Same `(project, actor, operation_id)` + matching fingerprint → returns stored receipt result with 0 duplicate rows created.
    - Same `(project, actor, operation_id)` + differing fingerprint → rejects with `409 Conflict` / `operation_id_reused`.

### 2.2 `field_reports.models.DailyReportDerivedSource` (Multi-Source Provenance)
- **Key Columns**: `(daily_report, derived_kind, derived_row_id, source_report_id_snapshot, source_row_kind, source_row_id)`, `source_report`, `source_report_version`, `source_unit`, `contribution_value`, `ordinal`.
- **Invariants**:
  - Every eligible source row contributes strictly once per `daily_report` version.
  - Shared aggregates (labor buckets, identity-deduped `equipment_ref` machinery rows) retain ALL contributing `source_row_id` rows ordered deterministically by `(source_unit, source_report_version, source_row_id)`.
  - On rebuild of an editable summary, any `DailyReportDerivedSource` whose derived row or source row is no longer eligible is deleted atomically in the same transaction.
  - On correction open, all `DailyReportDerivedSource` rows are cloned and remapped to the new revision's child row IDs (`correction_service._clone_children`).
  - On correction cancel, the draft revision is soft-deleted and the prior approved version's rows and `DailyReportDerivedSource` rows are restored untouched.

### 2.3 `resources.models.InventoryTransaction` (Authoritative Warehouse Document)
- **Scope Key**: `(project_id, document_ref, is_deleted=False)`, with `material` (`resources.Material`) → `material.unit` (`master_data.Unit`: `code`, `symbol`, `name`, `name_fa`) and `quantity` (`DecimalField`).
- **Isolation Rule**: Resolution ALWAYS filters `project_id=report.project_id` and `is_deleted=False`. Foreign-project `document_ref` rows are never queried across projects and never disclosed.

### 2.4 `field_reports.models.DailyReportWorkedShift` (Actual Shift Working Durations)
- **Fields**: `report`, `shift_id` (`1` | `2` | `3`), `actual_start_at`, `actual_end_at`, `actual_duration_hours` (`DecimalField`, nullable).
- **Official Labor Person-Hours Derivation Rule (`FR-013`, ratified `C03`)**:
  1. Official daily report `work_hours` / `man_hours` MUST be derived **strictly** from recorded `DailyReportWorkedShift.actual_duration_hours` on that daily report.
  2. If `report.worked_shifts` has **no rows**, OR if **any** worked shift on the report has `actual_duration_hours is None` → `work_hours` and `man_hours` MUST remain `None` (unknown/unrecorded; **NEVER** fall back to `ProjectReportingConfiguration.standard_shift_hours`, **NEVER** default to `8` hours, and **NEVER** coerce to `0.00`).
  3. Only when `report.worked_shifts` is non-empty AND every worked shift has a recorded `actual_duration_hours` → compute official person-hours from the actual recorded shift durations (plus recorded overtime where applicable).
  4. In `field_reports/services/man_hours.py`, `compute_man_hours(...)` MUST NOT apply any hardcoded `Decimal('8')` default (returning `None` when `standard_shift_hours is None`).

---

## 3. Validation & Semantic Rules Matrix

| Domain / Section | Negative (`< 0`) | Explicit Zero (`0` / `0.00`) | Unset / Unrecorded (`None`) | Positive (`> 0`) |
|---|---|---|---|---|
| **Executed Activity `quantity`** | Rejected (`quantity_must_be_positive`, with updated non-negative `>= 0` localized FA/EN message) | Accepted & persisted as `0` (`quantity_measured=True`) | Accepted on draft (`quantity_measured=False` or unset); blocked at daily submit if `quantity_measured=True` (`quantity_unset_invalid`); displayed as `ثبت‌نشده` / `Unset` | Accepted (subject to cumulative ≤ 100% measurement rule) |
| **Material `quantity`** (`receipt`, `consumption`, `return`, `waste`) | Rejected (`quantity_must_be_positive`, with updated non-negative `>= 0` localized FA/EN message) | Accepted & persisted as `0.0000` (e.g., zero waste); reconciled normally against document | Accepted as `None` (unrecorded); excluded from numeric sums; reconciles strictly as `insufficient_data` (`quantity_unset`) with `receipt_resolved=False` (placed in `details`, not verified-receipts `main_table`); displayed as `ثبت‌نشده` / `Unset` | Accepted; reconciled against project-scoped warehouse document |
| **Machinery `operating_hours`, `stoppage_hours`, `repair_hours`** | Rejected (`status_count_must_be_non_negative`) | Accepted & persisted as `0.00`; displayed as `0` / `0.00` | Accepted as `None` (unknown); displayed as `ثبت‌نشده` / `Unset` (NEVER `"0.00"`). Mixed known+unknown across units for the same `equipment_ref` sets affected derived hour metric(s) to `None` + `conflict_flags` contains `'mixed_known_unknown_hours'`. | Non-conflicting known readings totaling `<= 24h` sum normally. If combined `operating + stoppage + repair > 24h` for the same `equipment_ref`, `conflict_flags` records `'hours_exceed_day_limit'`, aggregated derived hours (`operating_hours`, `stoppage_hours`, `repair_hours`) are left `None` (never persisting an invalid `> 24h` total), and all underlying unit source rows remain intact in `DailyReportDerivedSource`. `stoppage_hours > 0` requires controlled `stoppage_reason_code`. |
| **Labor `present_count`, `leave_count`, `overtime_hours`** | Rejected (`headcount_must_be_non_negative`) | Accepted as `0` | Absent `worked_shifts` or any worked shift missing `actual_duration_hours` → official `work_hours` / `man_hours = None` (displayed as unknown, NEVER falling back to `standard_shift_hours`, `8`h, or `0.00`) | Accepted; multi-unit sums labeled as recorded headcount sum / person-shifts (`counting_basis='row_headcount_sum'`), never unique persons or `نفرروز` |
| **Concrete `volume_m3` & Hydrostatic `test_pressure_bar`** | Rejected | Rejected (`volume_must_be_positive` / `invalid_test_pressure_value`) | Rejected when required | Accepted |

---

## 4. State Transitions & Drift Lifecycle

1. **Editable Daily Summary (`draft` / `rejected`, `is_current=True`)**:
   - Upstream unit report edit / row delete / reject / soft-delete OR upstream warehouse `InventoryTransaction` create / edit / soft-delete → changes `compute_aggregation_fingerprint(...)`.
   - `rebuild_daily_report_summary` refreshes all derived rows, clears obsolete derived rows and stale `DailyReportDerivedSource` rows, recalculates material reconciliation (including clearing `receipt_resolved=False` if document deleted/incompatible), updates `conflict_flags` on machinery rows, and updates `aggregation_fingerprint`.
2. **Locked / Approved Daily Summary (`approved`, `is_current=True`)**:
   - Immutable snapshot: automatic rebuild, `GET .../materials-reconciliation/`, and `POST .../materials-reconciliation/` NEVER mutate rows or snapshot metadata.
   - Upstream unit report or warehouse document change → `build_aggregation_meta` computes `snapshot_source_comparison = 'changed'` and `GET .../materials-reconciliation/` flags `drift_detected = True` alongside live comparison values (`live_status`, `live_document_qty`, `snapshot_status`).
3. **Correction Cycle (`open_correction` → edit/rebuild → `approve` OR `cancel_correction`)**:
   - `open_correction`: creates `v+1` draft (`is_current=True`), preserves `is_auto_summary`, clones all child rows (including `conflict_flags` and `reconciliation_*` snapshot fields) and remaps all `DailyReportDerivedSource` records; unapproved draft never leaks into official approved totals (`is_current=True, status='approved'`).
   - `cancel_correction`: soft-deletes `v+1` draft and restores `v` approved version as `is_current=True` with original totals, provenance, and reconciliation snapshots intact.
   - `approve` on `v+1`: `v+1` becomes the single `is_current=True, status='approved'` report; `v` remains in version history (`is_current=False`) with its historical provenance preserved.
