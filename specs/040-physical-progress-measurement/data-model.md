# Data Model: Physical Progress Measurement, Financial Governance & Technical Approval

## Feature: `specs/040-physical-progress-measurement`

### 1. Unified Enums

#### `MeasurementMethod` (Schedule Domain)
- `quantity_based`: Ratio of executed physical units to total estimated quantity (`quantity_actual / total_quantity`).
- `weighted_milestones`: Cumulative progress based on completed milestone steps whose weights sum to 100%.
- `evidence_based`: Documented and technical rule-governed progression with engineering sign-off.
- *Aliases for backward compatibility*:
  - `quantity` → normalizes to `quantity_based`
  - `evidence_percent` → normalizes to `evidence_based`

#### `MeasurementStatus`
- `draft`: Proposed or in-modification measurement definition. Not usable for progress writes until approved.
- `approved`: Officially stamped basis with an immutable snapshot version (`ActivityMeasurementVersion`).

#### `ActivityQuantityChangeStatus`
- `draft`: Requested quantity change pending approval.
- `approved`: Approved increase in total estimated quantity; increases the 100% ceiling.
- `rejected`: Rejected change request; original ceiling remains in force.

---

### 2. Entity Schemas & Relationships

#### `ActivityMeasurementDefinition`
```text
Table: activity_measurement_definitions
PK: id (UUID)
FK: project_id -> projects.Project (CASCADE)
OneToOne: activity_id -> projects.Activity (CASCADE)
Fields:
  - method: VARCHAR(30) (quantity_based | weighted_milestones | evidence_based)
  - status: VARCHAR(20) (draft | approved)
  - total_quantity: DECIMAL(18, 4), nullable
  - unit_id: FK -> master_data.Unit, nullable
  - milestones: JSONB (list of objects: [{"name": string, "weight": float}])
  - evidence_rules: TEXT, blank=True
  - pending_change_reason: TEXT, blank=True
  - current_version_id: FK -> ActivityMeasurementVersion, nullable
  - approved_at: TIMESTAMP WITH TIME ZONE, nullable
  - approved_by_id: FK -> auth.User, nullable
  - created_at, updated_at, created_by_id, updated_by_id
```

#### `ActivityMeasurementVersion`
```text
Table: activity_measurement_versions
PK: id (UUID)
FK: definition_id -> ActivityMeasurementDefinition (CASCADE)
Fields:
  - version_number: INTEGER (positive)
  - method: VARCHAR(30)
  - basis_snapshot: JSONB ({
      "method": string,
      "total_quantity": string | null,
      "unit_id": string | null,
      "unit_symbol": string,
      "milestones": list,
      "evidence_rules": string
    })
  - change_reason: TEXT, blank=True
  - approved_at: TIMESTAMP WITH TIME ZONE
  - approved_by_id: FK -> auth.User
Constraints:
  - UNIQUE (definition_id, version_number)
```

#### `ActivityQuantityChange`
```text
Table: activity_quantity_changes
PK: id (UUID)
FK: project_id -> projects.Project (CASCADE)
FK: activity_id -> projects.Activity (CASCADE)
Fields:
  - previous_total: DECIMAL(18, 4)
  - new_total: DECIMAL(18, 4)
  - status: VARCHAR(20) (draft | approved | rejected)
  - reason: TEXT
  - approved_at: TIMESTAMP WITH TIME ZONE, nullable
  - approved_by_id: FK -> auth.User, nullable
  - created_at, updated_at, created_by_id, updated_by_id
```

#### `ActivityProgress`
```text
Table: activity_progress
PK: id (UUID)
FK: activity_id -> projects.Activity (CASCADE)
Fields:
  - report_date: DATE
  - planned_progress: DECIMAL(6, 3), nullable (fraction 0..1)
  - actual_progress: DECIMAL(6, 3), nullable (fraction 0..1)
  - cumulative_quantity: DECIMAL(18, 4), nullable
  - period_progress: DECIMAL(6, 3), nullable (delta in period)
  - approved_progress: DECIMAL(6, 3), nullable (officially approved fraction 0..1)
  - source: VARCHAR(20) ('daily_report' | 'manual')
  - notes: TEXT
  - measurement_version_id: FK -> ActivityMeasurementVersion, nullable
  - technical_approved_at: TIMESTAMP WITH TIME ZONE, nullable
  - technical_approved_by_id: FK -> auth.User, nullable
  - evidence_refs: JSONB (key-value technical references)
  - updated_by_id: FK -> auth.User, nullable
Constraints:
  - UNIQUE (activity_id, report_date)
```

#### `TechnicalApprovalLog` (Audit & Quantity-Basis Snapshot — Updated per CR-040-01)
```text
Table: technical_approval_logs
PK: id (UUID)
FK: progress_record_id -> schedule.ActivityProgress (CASCADE)
FK: activity_id -> projects.Activity (CASCADE)
FK: approved_by_id -> auth.User (SET_NULL, nullable)
FK: measurement_version_id -> ActivityMeasurementVersion (SET_NULL, nullable)
Fields:
  - previous_approved_progress: DECIMAL(6, 3), nullable
  - new_approved_progress: DECIMAL(6, 3)
  - basis_total_quantity: DECIMAL(18, 4), nullable  <-- Immutable active ceiling snapshot at approval time
  - approved_quantity: DECIMAL(18, 4), nullable     <-- Immutable approved cumulative quantity (= new_approved_progress * basis_total_quantity)
  - basis: VARCHAR(30) ('inspection' | 'measurement' | 'test_result' | 'other')
  - evidence_refs: JSONB
  - notes: TEXT
  - approved_at: TIMESTAMP WITH TIME ZONE
```

#### `IPCItem` (Contracts Domain)
```text
Table: ipc_items
PK: id (UUID)
FK: ipc_id -> contracts.IPC (CASCADE)
FK: contract_item_id -> contracts.ContractItem (CASCADE)
Fields:
  - description: VARCHAR(255)
  - unit: VARCHAR(40)
  - unit_price: DECIMAL(18, 2)
  - qty_previous: DECIMAL(18, 4)
  - qty_current: DECIMAL(18, 4)  <-- Computed strictly in quantity space from auditable TechnicalApprovalLog minus max(qty_previous, prior_approved_qty)
  - qty_cumulative: DECIMAL(18, 4)
  - amount_current: DECIMAL(18, 2)
  - amount_cumulative: DECIMAL(18, 2)
```

---

### 3. Derived View Representation: Four-Way Progress + Physical Period Quantity

When querying `GET /api/v1/projects/:projectId/progress/activities/`:
Each row is serialized with:
- `activity_id`: UUID string
- `activity_code`: string
- `activity_name`: string
- `wbs_code`, `wbs_name`: string
- `weight`: float
- `planned_progress_pct`: float (0..100)
- `actual_progress_pct` / `cumulative_progress_pct`: float (0..100)
- `period_progress_pct`: float (0..100)
- `approved_progress_pct`: float (0..100)
- `variance_pct`: float (signed)
- `total_quantity`: float | null (effective total approved quantity)
- `cumulative_quantity`: float | null
- `period_quantity`: float | null (physical volume executed in [period_start, period_end])
- `unit`: string (measurement unit symbol or name)
- `measurement_method`: string (`quantity_based` | `weighted_milestones` | `evidence_based`)
- `measurement_status`: string (`draft` | `approved` | `not_defined`)
- `measurement_version_id`: UUID string | null
- `status`: string (`not_started` | `in_progress` | `suspended` | `completed`)
- `is_behind`: boolean

---

### 4. Integrity and Validation Invariants

1. **Approved Measurement Invariant & Strict Buildings Scope (Updated per CR-040-01)**:
   - Direct progress writes (`ActivityProgress` via `POST progress/manual/`), direct consolidated `DailyReportActivity` writes (`POST daily-reports/{id}/activities/`), and **non-buildings specialty unit reports** (`electrical`, `mechanical`, etc.) MUST synchronously reject writes if the activity has no approved `ActivityMeasurementVersion` (`400 measurement_not_approved`), has an incompatible unit (`400 measurement_unit_mismatch`), or exceeds the exact 100% ceiling (`400 progress_exceeds_100`).
   - **Workflow A2 Scope (`unit == 'buildings'` ONLY)**: Buildings unit report execution rows (`DisciplineSubReportActivity` where `sub_report.unit == 'buildings'`) MAY be saved once in `draft`/`rejected` (via section POST/PATCH, nested PATCH, or offline sync v2) and formally `submitted` without an approved `ActivityMeasurementVersion` (exposed as `pending_measurement_approval` with Technical Office next action). Final approval of **both** the Buildings unit report (`approve_unit_report`) and the consolidated `DailyReport` containing those rows (`approve_report`) MUST atomically validate approved measurement version, unit/method compatibility, and the exact 100% ceiling (`400`).
2. **Weight Sum Invariant**: Weighted milestones MUST sum to 1.0 (100%) within `±0.01%` tolerance before approval (`incomplete_measurement_basis`).
3. **Unified Exact 100% Ceiling & No Clamping Invariant**: All approval gates, progress recalculations, direct daily-report writes, and non-buildings unit writes MUST use the single exact `Decimal` comparison `exceeds_quantity_ceiling(cumulative, effective_total)` (zero slack above 100%, with unit conversion and approved `ActivityQuantityChange` included). Any value strictly greater than `effective_total` (e.g., `95 + 5.005` on ceiling `100`) MUST be rejected BEFORE any status transition with HTTP 400 and error code `progress_exceeds_100`, preserving entered user quantities for correction and leaving prior approved state untouched.
4. **Date-Scoped Historical Recalculation Invariant**: `recalculate_activity_progress(report)` MUST aggregate only approved, current, non-deleted consolidated reports with `report_date <= report.report_date` for both `quantity_based` and `weighted_milestones` methods. Re-running recalculation on an earlier date MUST preserve that date's historical cumulative quantity/percentage, create no duplicate rows, and NEVER overwrite an existing supervisor technical approval (`approve=False`).
5. **Monetization, Immutable Quantity Basis & Non-Double-Billing Invariant (Updated per CR-040-01)**:
   - `DailyReport.APPROVED` writes only actual physical progress (`actual_progress`, `cumulative_quantity`, `approve=False`) and NEVER populates or overwrites `approved_progress` or supervisor approval metadata.
   - `TechnicalApprovalLog` snapshots `measurement_version`, `basis_total_quantity`, and `approved_quantity` at approval time. Subsequent `ActivityQuantityChange` approvals NEVER retroactively inflate previously approved quantities. Legacy approvals recover their basis strictly from auditable evidence of that approval; if unverified, `qty_current = 0` and the item is flagged (`approval_basis_unverified`) rather than guessing from the current ceiling.
   - In `auto_populate_ipc`, already-billed finalized prior IPC quantities (`qty_previous`) are deducted exactly once: `already_accounted = max(qty_previous, approved_cum_before)`, `qty_current = max(approved_cum_end - already_accounted, 0)`. Without a valid `TechnicalApprovalLog`, `qty_current = 0`. Finalized IPCs (`status != draft`) remain immutable.
6. **Technical Approval & Measurement Approval Separation**: Photo-only basis (`basis: "photo"`) is rejected with HTTP 400 `photo_not_technical_approval`. Supervisor technical progress approval and report approval require `approve_reports`. Measurement method approval requires dedicated project-level permission `approve_measurement` (assignable to Technical Office without granting `approve_reports` or global admin access).
