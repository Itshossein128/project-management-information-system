# Quickstart Validation Guide: Resolve Resource Discrepancies, Duplicate Records, Zero-vs-Unknown Semantics, and Changed-Source Integrity (`A.8.03`)

**Feature**: `067-a8-resource-discrepancies` (`A.8.03`) | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md) | **Plan**: [plan.md](plan.md)

This guide defines the reproducible verification sequence for `A.8.03` across all Constitution Principle VI evidence categories (`SC-001` through `SC-006`). Keep `A.8.03` marked `remaining` in `apps/web/src/app/data/delivery-plan.ts` until every check below passes on the final candidate tree.

---

## 1. Prerequisites & Services

Ensure PostgreSQL (port `5433`) and Redis (port `6379`) are running, and `.env` is configured for local dev (`DATABASE_URL`, `AUDIT_LOG_ASYNC=false`, `CELERY_TASK_ALWAYS_EAGER=true`, `V2_OFFLINE_SYNC_ENABLED=true`):

```bash
# Start native services if not already running (Docker-less VM)
sudo pg_ctlcluster 16 main start
sudo redis-server /etc/redis/redis.conf --daemonize yes

# Verify database & migrations
cd apps/api/core
set -a && source ../../../.env && set +a
../.venv/bin/python manage.py migrate --check
../.venv/bin/python manage.py verify_blueprint_schema
```

---

## 2. Category A — Migration & Schema Verification (`SC-006`)

Verify the additive migrations for `sub_reports` (`0018_a8_03_material_tx_kinds_and_nullable_qty.py`) and `field_reports` (`0029_a8_03_resource_reconciliation_and_conflict_flags.py`), including existing-row data preservation and rollback awareness (Constitution Quality Gates):

```bash
cd apps/api/core
set -a && source ../../../.env && set +a
../.venv/bin/python manage.py makemigrations --check --dry-run
../.venv/bin/python manage.py migrate
../.venv/bin/python manage.py verify_blueprint_schema
```

Also verify via an automated pytest migration/preservation check (or isolated test DB rollback round-trip `migrate sub_reports 0017` / `migrate field_reports 0028` → re-apply `0018` / `0029` with zero `NULL` quantities) that pre-existing `DisciplineSubReportMaterial` and `DailyReportMaterial` rows preserve their exact numeric quantities and that reverse migrations succeed cleanly when rollback preconditions are met.

**Expected outcome**: Zero pending drift, clean forward migration with existing rows preserved, verified rollback path, and blueprint schema check passes.

---

## 3. Category B — Server-Side Automated Regressions (`SC-001`–`SC-005`)

Run the targeted `A.8.03` backend pytest suite alongside existing `032`/`033`/`036`/`037`/`058`/`064`/`065` regressions:

```bash
cd apps/api/core
set -a && source ../../../.env && set +a

# New A.8.03 focused regression suites
../.venv/bin/python -m pytest \
  field_reports/tests/test_a8_03_resource_discrepancies.py \
  field_reports/tests/test_a8_03_zero_unknown_and_drift.py \
  field_reports/tests/test_a8_03_permissions.py \
  sub_reports/tests/test_a8_03_idempotency_and_materials.py

# Existing regression coverage (materials, machinery, labor, offline receipts, corrections, derived lock)
../.venv/bin/python -m pytest \
  field_reports/tests/test_material_reconciliation_documents.py \
  field_reports/tests/test_receipts_only_summary.py \
  field_reports/tests/test_machinery_derivation.py \
  field_reports/tests/test_labor_totals.py \
  field_reports/tests/test_b02_version_integrity.py \
  sub_reports/tests/test_section_contracts.py \
  sub_reports/tests/test_materials_receipt_contract.py \
  sub_reports/tests/test_offline_receipt_service.py \
  sub_reports/tests/test_sync_concurrent_replay.py \
  sub_reports/tests/test_sync_operation_validation.py
```

### Scenarios Verified by Category B
1. **SC-001 (Zero Duplicates)**:
   - Replaying identical online `POST` with same `Idempotency-Key` returns `200 OK` + `X-Idempotent-Replay: true` and stored result with 0 duplicate rows and 1 `OfflineOperationReceipt`; reusing the same key with a different payload returns `409 operation_id_reused`.
   - Replaying offline sync v2 operations (including repeated `operation_id` and `client_row_id` creates and new `return`/`waste`/nullable/zero payloads) and running concurrent `rebuild_daily_report_summary` calls produce 0 duplicate resource rows, 0 duplicate receipts, and 0 duplicate `DailyReportDerivedSource` entries while preserving `management_opinion` and authorized project-level overrides.
   - Shared `equipment_ref` across two specialty units counts strictly as `status_total == 1` with 2 provenance links.
   - Direct mutations against derived summary resource endpoints (single, batch, offline, legacy) are rejected with `derived_readonly`.
2. **SC-002 (Material Reconciliation & Warehouse Isolation)**:
   - `receipt`, `consumption` (`issue` in daily summary), `return`, and `waste` preserve distinct types; only resolved receipts (`receipt`, non-null quantity, in-project document resolved, compatible unit) appear in `materials_summary.main_table`, while `quantity_unset` and `incompatible_unit` receipts stay in `details`.
   - All 5 reconciliation cases verified: exact `match`, `mismatch` (showing both quantities), `incompatible_unit` (`insufficient_data` + `unit_compatible=false`), missing/deleted doc & unset quantity (`insufficient_data`), and cross-project document reference (`insufficient_data` with 0 cross-project leak).
   - Advisory global balance appears strictly under `cross_check.advisory_only=true` and never fabricates `match`.
   - Updating or deleting a referenced `InventoryTransaction` invalidates the aggregation fingerprint and refreshes reconciliation status & `receipt_resolved` on editable rebuild/`POST` refresh.
3. **SC-003 (Zero vs. Unknown Fidelity)**:
   - Explicit `0` / `0.00` accepted and preserved as numeric zero in activities, machinery hours, and materials; negative values (with updated non-negative `>= 0` localized error text) and non-positive concrete/pressure values rejected.
   - Unset/unknown values (`None` activity/material quantity, `None` machinery hours, `mixed_known_unknown_hours`, `hours_exceed_day_limit > 24h` with aggregated derived hours left `None` and source rows preserved, and absent/incomplete worked-shift actual durations with zero fallback to `standard_shift_hours` or `8`h) remain `None` / unknown across serializers, `type_summaries`, `labor_summary`, Excel (`FILE 4`), and PDF — never coerced to `0`.
   - Multi-unit labor totals carry `counting_basis='row_headcount_sum'` and never mislabel sums as unique persons or `نفرروز` across unit views, `LaborTab`, daily summary, and Excel/PDF exports.
4. **SC-004 (Changed-Source & Correction Lineage)**:
   - Editing or deleting a resource row, rejecting/soft-deleting a unit report, or including a valid empty eligible unit report keeps totals exact with 0 orphaned derived rows or stale provenance links while preserving `management_opinion` and overrides.
   - Opening a correction draft does not leak into official approved totals; cancelling restores prior approved version and provenance intact; approving a replacement correction applies the successor once while keeping superseded provenance in history.
   - Upstream unit or warehouse document edits after approval leave the approved snapshot untouched and set `snapshot_source_comparison == 'changed'` and `drift_detected == True`.
5. **SC-005 (Authorization & Principle I)**:
   - `GET .../materials-reconciliation/` performs 0 DB writes even for authorized viewers and bounded same-org admin observers, and read-only organizational observers receive **0** restricted sensitive/confidential fields (such as wages/`daily_rate` or confidential contacts) without explicit sensitive-data permission.
   - `POST .../materials-reconciliation/` (via method-branched `required_permission` & `get_permissions()`), summary rebuilds, and correction mutations strictly require active project membership + `edit_reports` (rejecting unauthorized project members, outside-project actors, and read-only org observers with `403`/`404`) and enforce separation of duties on approvals.

---

## 4. Category C — Frontend Static Typecheck (`SC-006`)

```bash
pnpm --filter @ipcas/web typecheck
# or from repo root:
pnpm typecheck
```

**Expected outcome**: Zero new TypeScript errors in any file touched by `A.8.03` (note any pre-existing unrelated repo error explicitly if still present on `develop`, per `AGENTS.md`).

---

## 5. Category D — Real-Stack Bilingual Browser E2E (`SC-001`–`SC-006`)

Start the live API and Web dev servers (against native Postgres + Redis):

```bash
# Terminal 1
pnpm dev:api
# Terminal 2
pnpm dev:web
```

Run the Playwright E2E acceptance spec covering all 4 User Stories in both **Persian (`fa`)** and **English (`en`)** with browser reload persistence checks:

```bash
pnpm exec playwright test apps/web/e2e/tests/a8-03-resource-discrepancies.spec.ts
```

### End-to-End Browser Verification Checklist
- [ ] **US1 (Duplicates & Read-Only)**: Double-submit online resource entry and reload → exactly 1 row persisted; multi-unit shared equipment shows count `1` with 2 provenance links; derived daily summary rows expose no direct edit controls.
- [ ] **US2 (Materials Reconciliation)**: Main table displays verified receipts only; details panel lists consumption, return, waste, and unresolved receipts; `match`, `mismatch` (with reported vs. document quantities), `incompatible_unit`, and `insufficient_data` badges render with non-color-only text in FA and EN alongside the explicitly labeled advisory global stock cross-check; updating upstream warehouse document and refreshing updates the status and survives reload.
- [ ] **US3 (Zero vs. Unknown & Labor/Machinery)**: Explicit `0` renders numerically as `0` / `0.00`, while unset material quantities, unknown machinery hours, conflicting/mixed machinery hours, and missing shift durations render visibly as unknown/unset badges (never `"0.00"` or assumed 8h) in both FA and EN; multi-unit labor headers/totals never show `نفرروز`.
- [ ] **US4 (Changed-Source, Corrections & Access Control)**: Editing/deleting a unit resource row updates summary with 0 orphans after reload; opening & cancelling a correction restores prior approved state; approving a replacement correction applies new totals once; upstream change after approval displays the source-drift banner without altering the approved snapshot; read-only viewer / org observer sees no reconciliation-refresh write action and direct unauthorized write requests fail with `403`.
- [ ] **Keyboard & Bilingual Accessibility**: Toggle material details, open provenance popover, inspect reconciliation/conflict badges, and verify keyboard focus + `aria-label` in both FA and EN.

---

## 6. Evidence Recording & Governance

Record separate verification evidence files under `specs/067-a8-resource-discrepancies/evidence/` (`migration.md`, `backend.md`, `typecheck.md`, `browser.md`, `acceptance.md`) against the final candidate commit before updating `A.8.03` in `apps/web/src/app/data/delivery-plan.ts`.
