# Category B — Backend regression verification

Run on 2026-12-10 on the isolated A.8.03 candidate against a fresh PostgreSQL test database. The suite includes A.8.03 regressions, correction and version integrity, official workbook selection, A.8.01 reconciliation lineage and permissions, unit reports, offline receipt and replay, and warehouse resources.

```bash
set -a
source .env
set +a
cd apps/api/core
AUDIT_LOG_ASYNC=false CELERY_TASK_ALWAYS_EAGER=true PYTHONDONTWRITEBYTECODE=1 \
TEST_DATABASE_NAME=test_velora_a803_review_20261210 \
../.venv/bin/python -m pytest -p no:cacheprovider --reuse-db -q \
  field_reports/tests/test_a8_03_{convergence,resource_discrepancies,zero_unknown_and_drift,permissions,migrations}.py \
  field_reports/tests/test_{a1_b02_version_integrity,a8_01_reconciliation_lineage,b03_workbook_range,labor_totals,labor_productivity,equipment_utilization,daily_report_summary_permissions,daily_report_by_date,daily_report_aggregation_rebuild,daily_report_derived_readonly,material_reconciliation_documents,receipts_only_summary,machinery_derivation,shiraz_file4_excel,pdf_summary_parity,sync_batch,offline_legacy_protection,weather}.py \
  sub_reports/tests/test_{a8_03_idempotency_and_materials,unit_report_permissions,section_contracts,materials_receipt_contract,machinery_contract,labor_catalog,offline_receipt_service,sync_concurrent_replay,sync_operation_validation,sync_operations_api,sync_operation_idempotency,sync_section_writers,offline_correction_transfer}.py \
  schedule/tests/test_a8_01_reconciliation{,_permissions}.py \
  resources/tests/
```

Exit 0. ReportLab and pandas emitted deprecation warnings. DRF emitted unordered pagination warnings.

```text
323 passed, 5 warnings in 399.99s (0:06:39)
```

The matrix used the tracked A.8.01 and schedule tests from the base branch and included the migration preservation and rollback round-trip. Both review regressions failed before the fixes and passed in the full matrix.

| Scope | Verified assertions |
|---|---|
| Stored warehouse evidence | Unauthorized document metadata and provenance are withheld. A legitimate soft-deleted document remains available as historical evidence. Report detail and reconciliation GET perform zero writes. Excel uses the same scoped status. |
| Offline create identity | After an offline edit, a conflicting create with the same client row ID is rejected on both transports. A valid replay aliases the original create receipt, and the edited row stays intact. |
| First publication | Approval refreshes current warehouse receipt evidence and its fingerprint together. Later warehouse changes surface as drift while the published evidence stays fixed. |
| Warehouse snapshot consistency | A controlled warehouse update after the source read leaves the stored digest and receipt decision aligned in refresh, rebuild, and correction publication. A later live read detects the changed document. |
| Editable grouped materials | A removed warehouse document clears live receipt and net contributions while a read leaves the persisted row intact. Explicit refresh persists the same grouping. |
| Legacy corrections | Correction approval with an empty split fingerprint returns the localized stale-source error. The old version remains official. An authorized rebuild and resubmission allow the replacement to publish once. B02 version integrity and B03 official workbook selection also pass. |
| Regression coverage | Scoped read/write permissions, operation replay, concurrent rebuild and correction approval, zero-versus-unknown semantics, and report exports pass. |
