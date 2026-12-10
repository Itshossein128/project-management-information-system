# Phase 0 Research: Resolve Resource Discrepancies, Duplicate Records, Zero-vs-Unknown Semantics, and Changed-Source Integrity (`A.8.03`)

**Feature**: `067-a8-resource-discrepancies` (`A.8.03`) | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

This document consolidates technical decisions grounded in the existing codebase, upstream contracts (`032`, `033`, `036`, `037`, `057`, `058`, `059`, `064`, `065`), and Project Constitution v1.1.0.

---

## R1. Unified Idempotency Across Online Submits & Offline Replays (FR-001, FR-002, SC-001)

- **Decision**: Reuse `sub_reports.models.OfflineOperationReceipt` (`UniqueConstraint(fields=['project', 'actor', 'operation_id'])`) as the single transactional idempotency receipt store for BOTH:
  1. Existing offline sync v2 (`POST /api/v1/projects/{project_pk}/daily-reports/sync-operations/v2/` via `sub_reports/services/offline_sync.py`), AND
  2. Direct online unit-section row creations (`POST .../units/{unit}/daily-reports/{pk}/{activities|labor|machinery|materials}/` in `sub_reports/unit_report_views.py`) when the caller supplies an optional `Idempotency-Key` (or `X-Operation-Id`) UUID header.
  On the frontend, unit section forms generate one UUID per logical submit attempt, attach it as `Idempotency-Key` on online `POST` requests, keep it stable across retries of the same attempt, and clear/rotate it only after confirmed success or payload edit.
  For concurrent daily summary rebuilds, keep `Project.objects.select_for_update()` + `DailyReport.objects.select_for_update()` transactional serialization in `rebuild_daily_report_summary` and add deterministic provenance cleanup so repeated or concurrent rebuilds produce strictly 0 duplicate rows or provenance links.
- **Rationale**: Verified in `sub_reports/unit_report_views.py` that direct online `POST` requests to section endpoints currently have no idempotency protection, so double-submits or retried online writes create duplicate rows. Reusing `OfflineOperationReceipt` obeys Constitution Principle V (no parallel idempotency table or competing mechanism) and guarantees uniform fingerprint mismatch protection (`operation_id_reused`) and single-receipt persistence across online and offline paths.
- **Alternatives considered**:
  - Creating a separate `OnlineIdempotencyRecord` table — rejected (duplicates `OfflineOperationReceipt` with identical `(project, actor, operation_id)` uniqueness semantics).
  - Deduplicating solely by matching payload values (e.g. description + quantity) — rejected because two legitimate distinct site entries can share identical description/quantity on the same day; logical operation identity (`operation_id` / `Idempotency-Key`) is authoritative.

---

## R2. Material Transaction Types (`receipt`, `consumption`, `return`, `waste`), Unset Quantity, & Unit-Compatible Document Reconciliation (FR-005–FR-009, FR-014, FR-015, FR-017)

- **Decision**:
  1. **Transaction types**: Extend `sub_reports.models.MaterialTransactionKind` to support all four canonical types: `receipt`, `consumption`, `return`, `waste`. Update `UnitReportMaterialSectionSerializer` to accept all four, keeping receipt-specific `warehouse_document_reference` requirement on `receipt` and `consumption_location` requirement on `consumption` (optional for `return` and `waste`). In `daily_report_aggregation.py`, map `receipt -> RECEIPT`, `consumption -> ISSUE`, `return -> RETURN`, `waste -> WASTE` (removing the silent fallback to `UNKNOWN` for `return`/`waste`). Keep the daily summary's main materials table strictly filtered to verified real receipts (`transaction_type == 'receipt' and receipt_resolved is True`), while `issue`/`return`/`waste` and unresolved receipts appear in visible details and reconciliation views.
  2. **Nullable quantity & measured zero**: Make `DisciplineSubReportMaterial.quantity` and `DailyReportMaterial.quantity` nullable (`null=True, blank=True`) via backwards-compatible additive Django migrations (existing non-null rows untouched). Accept `quantity >= 0` (preserving explicit `0` / `0.00`, e.g., zero waste) AND `quantity = None` (unrecorded/unset); reject negative values (`< 0`) with backward-compatible error code `quantity_must_be_positive` while updating its localized FA/EN message in `section_validation.py` (`ERROR_MESSAGES`) and `fa.json`/`en.json` to clarify that negative values are invalid (`>= 0` allowed). In `DailyReportDetailSerializer.get_materials_summary`, never coerce `None` quantities to `0`; exclude unset rows from numeric sums and expose `unknown_quantity_count` per material group.
  3. **Document-anchored reconciliation with unit compatibility & unset guard**: In `field_reports/services/material_reconciliation.py`:
     - If `row.quantity is None`: return `status = 'insufficient_data'`, `discrepancy_reason = 'quantity_unset'`, `resolved_doc = None` (never crash or coerce to `0`). Consequently, an unset-quantity receipt has `receipt_resolved = False` and stays in `details` (excluded from the verified-receipts `main_table`) until a numeric quantity is recorded.
     - Resolve `InventoryTransaction` strictly within `project_id` (`is_deleted=False`, matching `document_ref`, preferring `material_id == row.material_ref_id` when set). Cross-project documents are NEVER queried or disclosed; any foreign/missing/deleted reference resolves to `None` → `insufficient_data` with `discrepancy_reason = 'document_not_found'` (never distinguishing "exists in another project" from "not found").
     - Check unit compatibility when the resolved warehouse document's `material.unit` is present: normalize canonical unit tokens (case-insensitive trimmed code/symbol/name/FA name on `master_data.Unit`, plus common equivalent aliases like `kg`/`کیلوگرم`, `m3`/`مترمکعب`, `bag`/`کیسه`, `ton`/`تن`, `pcs`/`عدد`). If both row unit and document unit are present and incompatible, NEVER compare raw numeric magnitudes blindly: return `status = 'insufficient_data'` (with `discrepancy_reason = 'incompatible_unit'`, `unit_compatible = False`, `document_unit = <doc_unit>`, `reported_unit = <row.unit>`), keeping `evidence.resolved_document_id` populated so the reviewer sees the exact unit discrepancy against that document.
     - When compatible: compare `Decimal(str(row.quantity)) == Decimal(str(resolved_doc.quantity))` → `match` or `mismatch` (with `discrepancy_reason = 'quantity_mismatch'` on mismatch, exposing both `recorded_qty` and `document_qty`).
     - Keep global warehouse stock balance (`compute_material_balance`) strictly under `cross_check: { global_balance, advisory_only: true }`, NEVER as reconciliation basis.
     - Single source of truth (Constitution Principle V): `daily_report_aggregation.py` delegates material reconciliation evaluation and `receipt_resolved` derivation directly to `reconcile_material_row` in `material_reconciliation.py` instead of duplicating unit-compatibility or document-lookup logic.
  4. **Read-only GET vs. authorized persistence & receipt-resolution clearing**:
     - Change `reconcile_report_materials(report, *, persist=True)` so:
       - `GET .../materials-reconciliation/` ALWAYS calls `reconcile_report_materials(instance, persist=False)` — strictly read-only, safe for read-only viewers and bounded organizational observers, and never mutates approved snapshots.
       - Add `POST .../materials-reconciliation/` (requiring `IsAuthenticated`, `HasProjectPermission` with `edit_reports` + active membership) which refuses approved/submitted/under-review/non-current/deleted reports (`report_locked` / `report_not_editable` / `historical_rebuild_rejected`) and persists refreshed reconciliation status on editable drafts.
       - Inside `reconcile_report_materials`, when `persist=True` AND report is editable/current, update `receipt_resolved` in BOTH directions (`True` when resolved, `False` when previously resolved document is now deleted/missing or unit-incompatible on a receipt!). When `report` is non-editable or `persist=False`, never call `row.save()`, and include `snapshot_status` + `drift_detected: bool` per item when live reconciliation differs from the stored snapshot!
  5. **Upstream warehouse document change tracking in fingerprint**: Include referenced project-scoped warehouse document snapshots (`document_ref`, resolved `id`, `quantity`, `material.unit`, `is_deleted`, `updated_at`) inside `compute_aggregation_fingerprint` so editing or deleting a referenced `InventoryTransaction` invalidates the fingerprint, prevents false rebuild short-circuiting on editable drafts, and causes `build_aggregation_meta(...).snapshot_source_comparison` to report `'changed'` on approved reports!
- **Rationale**: Directly resolves every verified material reconciliation and security gap found in `material_reconciliation.py`, `daily_report_views.py:759`, `daily_report_aggregation.py:628,1218`, and `sub_reports/serializers.py:581` while preserving backward compatibility with existing direct service tests (`test_material_reconciliation_documents.py`).
- **Alternatives considered**:
  - Classifying incompatible measurement units as `mismatch` instead of `insufficient_data` — considered; however `insufficient_data` with explicit `discrepancy_reason = 'incompatible_unit'` + `unit_compatible = False` + `document_unit` + `reported_unit` + `resolved_document_id` matches both `007`/`033` contracts ("unit incomparable -> insufficient_data") AND `A.8.03` FR-008 ("flagged as a discrepancy or insufficient comparison basis rather than comparing raw numeric values blindly") while showing a distinct localized unit-incompatibility warning in UI!
  - Adding a new `unit` column directly to `InventoryTransaction` — unnecessary; `InventoryTransaction.material.unit` (`master_data.Unit`) is already the authoritative unit of the warehouse document's material.

---

## R3. Machinery Identity Deduplication, Conflicting/Mixed Hours, & Zero-vs-Unknown Preservation (FR-010, FR-011, FR-014, FR-015)

- **Decision**:
  1. **Preserve explicit `0` vs. `None` (unknown) in unit machinery form and backend**:
     - On `apps/web/src/components/department/section-machinery.tsx`, stop pre-filling `operating_hours: "8.00"`, `stoppage_hours: "0.00"`, `repair_hours: "0.00"` as mandatory numbers and stop coercing empty string `""` to `0` in `parseDecimal`! Blank input MUST serialize as `null` (unknown/unrecorded); explicit `"0"` / `"0.00"` MUST serialize as `"0.00"` (measured zero). Update section-level totals so any unknown hour row prevents silently displaying a misleading `0.00` total (show unknown/incomplete badge alongside known subtotal or unknown indicator).
  2. **Mixed known/unknown & conflicting hours across units for the same `equipment_ref`**:
     - In `daily_report_aggregation.py` (`identity_buckets` loop):
       - Keep `status_total = 1` per unique `equipment_ref` (identity deduplication).
       - Detect three explicit conflict/incompleteness conditions when `len(contribs) > 1`:
         - `conflicting_status`: more than one distinct status flag reported across units (`len(reported) > 1`),
         - `hours_exceed_day_limit`: sum of recorded `operating + stoppage + repair > 24`,
         - `mixed_known_unknown_hours`: for any hour metric (`operating_hours`, `stoppage_hours`, `repair_hours`), at least one contributing row has a recorded number AND at least one contributing row has `None` (unknown).
       - Non-conflicting known readings across units totaling `<= 24h` sum normally.
       - Specifically for `hours_exceed_day_limit`: when combined `operating + stoppage + repair > 24h`, record `'hours_exceed_day_limit'` in `conflict_flags`, leave aggregated derived hour fields empty (`operating_hours = None`, `stoppage_hours = None`, `repair_hours = None` — never persisting an invalid `> 24h` total), and keep all underlying unit source rows intact in `DailyReportDerivedSource` and `DisciplineSubReportMachinery`.
       - Specifically for `mixed_known_unknown_hours`: if unit A reports `operating_hours = 6` and unit B reports `operating_hours = None` for the same `equipment_ref`, do NOT silently drop unit B's unknown and output `6.00`; set `operating_hours = None` on the derived row and record `'mixed_known_unknown_hours'` in `conflict_flags` so the reviewer sees the unknown/conflict badge and can drill into provenance to inspect both unit rows (`6` and `Unset`).
       - Persist `conflict_flags = models.JSONField(default=list, blank=True)` on `DailyReportMachineryRow` (and clone it in `correction_service.CHILD_CLONE_SPECS`) so immutable approved snapshots retain their exact conflict flags even if upstream unit rows are later modified.
  3. **Eliminate zero-coercion in `get_machinery` `type_summaries` and `DailyReportSummaryView.tsx` and exports**:
     - In `DailyReportDetailSerializer.get_machinery` (`serializers.py:1377-1418`): track `has_unknown_operating`, `has_unknown_stoppage`, `has_unknown_repair` per type. If ANY row in a type has `None` for a metric (or zero rows with recorded values), set that type summary metric to `None` (and include `hours_incomplete: true`), rather than initializing to `Decimal('0.00')` and emitting `"0.00"`!
     - In `DailyReportSummaryView.tsx:586-588`: replace `r.operating_hours ?? "0.00"` (and stoppage/repair) with an explicit zero-vs-unknown renderer: numeric value when non-null (including `0` / `0.00`), localized accessible `<UnsetQuantityBadge>` (`ثبت‌نشده` / `Unset`) when `null`, plus a localized bilingual conflict badge whenever `r.conflict_flags?.length > 0`!
     - In `shiraz_file4_excel.py:582`: preserve `None` repair/operating/stoppage hours as blank/dash (`—`), never `0`, while keeping explicit `0` as `0`.
- **Rationale**: Closes the verified UI coercion bug (`DailyReportSummaryView.tsx:586-588`), serializer coercion bug (`serializers.py:1388-1415`), form coercion bug (`section-machinery.tsx:88-107`), and mixed/excess-hours aggregation bug (`daily_report_aggregation.py:1034-1065`) with immutable conflict snapshotting.
- **Alternatives considered**:
  - Computing `conflict_flags` only dynamically in serializer without persisting on `DailyReportMachineryRow` — rejected because modifying a unit row after daily report approval would alter the rendered conflict state on an immutable approved snapshot (violating FR-020).

---

## R4. Labor Actual Shift Durations, Unknown Person-Hours, & Counting Labels (FR-012, FR-013, FR-015)

- **Decision**:
  1. **Strict actual worked-shift duration rule (`FR-013` / ratified `C03` — final decision)**:
     - Official daily-report person-hours (`work_hours` / `man_hours`) MUST be calculated **strictly** from recorded actual working durations (`DailyReportWorkedShift.actual_duration_hours`) on that daily report.
     - **NEVER fall back to `ProjectReportingConfiguration.standard_shift_hours` (planned/configured shift hours) and NEVER fall back to a hardcoded `Decimal('8')`!**
     - Specifically:
       - If the daily report has **no** `worked_shifts` rows, OR if **any** worked shift on the report has `actual_duration_hours is None` (missing duration), official `work_hours` and `man_hours` MUST remain `None` (unknown/unrecorded) — never defaulted to `8`h, never substituted with `standard_shift_hours`, and never coerced to `0.00`.
       - Only when `report.worked_shifts` is non-empty AND every worked shift has a recorded `actual_duration_hours` does daily aggregation/serialization compute official person-hours from the recorded actual shift durations (plus recorded overtime where applicable).
       - In `field_reports/services/man_hours.py`, remove the hardcoded `standard_shift_hours or Decimal('8')` fallback so `compute_man_hours(...)` returns `None` whenever `standard_shift_hours is None`. Update `apps/api/core/field_reports/tests/test_labor_totals.py` to align with this strict `FR-013`/`C03` rule.
     - In `DailyReportLaborSerializer.get_man_hours` and `DailyReportDetailSerializer.get_labor_summary`:
       - Return `None` (not `"0.00"`) when `man_hours` is unknown; aggregate totals (`indirect_man_hours`, `direct_man_hours`, `overall_man_hours`) return `None` whenever any contributing row has unknown `man_hours` (with explicit `man_hours_unknown: true` flag), never summing `None` as `0.00`!
  2. **Unambiguous bilingual labor counting labels across all views and exports**:
     - Across `DailyReportSummaryView.tsx`, `LaborTab.tsx`, `section-labor.tsx`, `shiraz_file4_excel.py`, `pdf.py`, and `fa.json`/`en.json`: audit and align multi-unit labor count labels so summed row counts use accurate labels (`جمع نفرات ثبت‌شده (نفر-شیفت)` / `Recorded headcount sum (person-shifts)`) rather than mislabeling multi-unit sums as unique persons (`افراد یکتا`) or person-days (`نفرروز`). Verify alignment with `apps/api/core/field_reports/contracts/daily_report_contract_v1.json` and add `counting_basis: 'row_headcount_sum'` metadata on `labor_summary.totals`.
- **Rationale**: Enforces `FR-013` literally with zero ambiguity — removing both the hardcoded `Decimal('8')` fallback and the planned `standard_shift_hours` fallback in `daily_report_aggregation.py:835-837`, `serializers.py:456, 501`, and `man_hours.py:62`.
- **Alternatives considered**:
  - Falling back to `ProjectReportingConfiguration.standard_shift_hours` when no `worked_shifts` exist — rejected per stakeholder decision on `F1` (`FR-013` forbids assuming planned or default shift hours; official person-hours must stay unknown when actual shift working durations are absent).

---

## R5. Unit Activity Measured Zero (`0` / `0.00`) vs. Unset (`None`) Alignment with Ratified `C02` (FR-014, FR-015)

- **Decision**:
  - Align `UnitReportActivitySectionSerializer.validate_quantity` (`sub_reports/serializers.py:161-167`) and `section_validation._contract_errors` (`sub_reports/services/section_validation.py:267-270`) with ratified `C02` (`specs/057-a1-b01-data-contract/spec.md` FR-009/FR-010):
    - Accept `quantity == 0` / `0.00` (measured zero) and `quantity is None` (unset/unmeasured).
    - Reject `quantity < 0` with backward-compatible error code `quantity_must_be_positive`, and update its localized FA/EN user-facing message in `section_validation.py` (`ERROR_MESSAGES`) and `fa.json`/`en.json` to clearly state that negative quantities are invalid (`>= 0` allowed) rather than saying quantity must be `> 0`.
    - Keep `quantity_unset_invalid` submission validation on daily reports when an activity is marked `quantity_measured=True` with `quantity=None` (preserving `036`), and keep concrete volume (`volume_m3 > 0`) and hydrostatic pressure (`test_pressure_bar > 0`) strictly positive!
    - On the frontend (`section-activities.tsx`), ensure blank quantity submits `null` (unset) while `"0"` / `"0.00"` submits `0` (measured zero) and renders numerically as `0` (never replaced with `Unset`), whereas `null` renders with `<UnsetQuantityBadge>`.
- **Rationale**: `057` FR-010 explicitly superseded older `033` FR-002 ("zero forbidden") while keeping negative values and domain-invalid zeros (concrete/pressure) rejected. Updating the two unit-section tests (`test_section_contracts.py:150` and `test_materials_receipt_contract.py:177`) to enforce `< 0` rejection and `0` acceptance aligns unit authoring with daily summaries and exports end to end.
- **Alternatives considered**:
  - Leaving unit activity forms rejecting `0` while only allowing `0` on daily summary — rejected because operational data enters exclusively through unit pages (`C01`), making measured zero impossible to enter via the real workflow!

---

## R6. Changed-Source Drift Visibility & Authorization Hardening (FR-016–FR-022)

- **Decision**:
  1. **Source-drift warning in `IncompletenessBanner.tsx` / `DailyReportSummaryView.tsx`**:
     - Render an explicit, keyboard-accessible, bilingual warning banner (`data-testid="daily-report-source-drift-banner"`) whenever `report.aggregation?.snapshot_source_comparison === 'changed'` (covering both upstream unit-report changes AND upstream warehouse-document changes). On editable drafts, offer an authorized refresh/rebuild cue; on approved reports, clearly state that the approved snapshot is immutable and requires opening an authorized correction cycle to reflect the changed sources.
  2. **Material reconciliation & advisory stock UI in `DailyReportSummaryView.tsx`**:
     - Fetch `GET .../materials-reconciliation/` (read-only) alongside report detail so each material row in both the main table and details panel displays:
       - Localized reconciliation badge (`match`, `mismatch`, `insufficient_data`) with non-color-only text and ARIA labels,
       - On `mismatch`: both reported quantity and warehouse document quantity side by side,
       - On `incompatible_unit`: explicit localized unit-mismatch explanation showing reported unit vs. document unit,
       - On `quantity_unset`: `<UnsetQuantityBadge>` instead of blank/`0`,
       - Explicitly labeled advisory global stock balance cross-check (`موجودی کل انبار (صرفاً راهنما)` / `Global warehouse balance (advisory only)`), visually and semantically separated from document-anchored reconciliation status,
       - For authorized editors on editable drafts only: an explicit "Refresh reconciliation" action calling `POST .../materials-reconciliation/` (never shown/permitted for read-only viewers, organizational observers, or locked approved reports).
  3. **Authorization & Principle I verification (`permissions/project.py` & `daily_report_views.py`)**:
     - Update `DailyReportViewSet.required_permission` and `DailyReportViewSet.get_permissions()` in `apps/api/core/field_reports/daily_report_views.py` (using `permissions/project.py`) to branch explicitly on `self.request.method.upper()` for `self.action == 'materials_reconciliation'` (mirroring `by_date` and `correction_requests`):
       - `GET`: `required_permission = 'view_reports'`, `permission_classes = [IsAuthenticated(), IsProjectMember(), HasProjectPermission()]` (supports Constitution Principle I bounded same-org admin/superuser read-only observation via `permissions/project.py`), strictly read-only (`persist=False`, 0 DB writes).
       - `POST`: `required_permission = 'edit_reports'`, `permission_classes = [IsAuthenticated(), HasProjectPermission()]` — strictly requires active project membership + `edit_reports` with **zero** read-only org-admin bypass (`403 Forbidden` for read-only org observers and viewers without `edit_reports`).
     - Verify `DailyReportChildViewSet`, offline sync v2, and legacy paths enforce `derived_readonly` on all derived operational rows regardless of version number.
     - Verify `DailyReportViewSet` (`retrieve`, `materials_reconciliation`, `provenance`) never leaks cross-project records and never discloses restricted sensitive fields (e.g., wages/pay rates such as `daily_rate`, confidential contact details, or permission-gated exports) to read-only organizational observers lacking the required sensitive-data permission.
- **Rationale**: Closes the verified UI gap where `snapshot_source_comparison === 'changed'` and document-vs-reported mismatch details / advisory stock separation were not surfaced to reviewers, and guarantees strict server-side enforcement of Constitution Principle I.
- **Alternatives considered**:
  - Auto-rebuilding approved reports when upstream sources change — strictly forbidden by FR-020 and `058` FR-011/FR-012.
