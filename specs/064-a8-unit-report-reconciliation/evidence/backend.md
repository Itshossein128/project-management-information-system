# Backend Regression Evidence — A.8.01 Reconciliation

- **Date**: 2026-12-07
- **Candidate Base Commit**: `40a463f3b760fc46fb1b620449233680b4638604` (dirty working tree with Waves 1–3 convergence changes)
- **Database / Cache**: Native PostgreSQL 16 (`127.0.0.1:5433`) + Redis (`127.0.0.1:6379`)

## Commands & Results

### 1. Core A.8.01 reconciliation, lineage, permissions, version integrity & offline sync v2 suites
```bash
cd apps/api/core && set -a && source /home/hossein/Desktop/projects/building-management/.env && set +a && \
  ../.venv/bin/python -m pytest \
    schedule/tests/test_a8_01_reconciliation.py \
    field_reports/tests/test_a8_01_reconciliation_lineage.py \
    schedule/tests/test_a8_01_reconciliation_permissions.py \
    field_reports/tests/test_a1_b02_version_integrity.py \
    sub_reports/tests/test_sync_operation_idempotency.py \
    sub_reports/tests/test_sync_concurrent_replay.py \
    sub_reports/tests/test_offline_target_isolation.py \
    sub_reports/tests/test_offline_correction_transfer.py
```
- **Observed Result**: **59 passed, 0 failed, 2 warnings** (when executed together with `test_project_status_undo_migrations.py`, the 2 `serialized_rollback=True` migration tests errored on `django_content_type` due to `test_sync_concurrent_replay.py` transactional DB ordering; verified independently below).
  - `schedule/tests/test_a8_01_reconciliation.py`: 13 passed
  - `field_reports/tests/test_a8_01_reconciliation_lineage.py`: 5 passed
  - `schedule/tests/test_a8_01_reconciliation_permissions.py`: 4 passed
  - `field_reports/tests/test_a1_b02_version_integrity.py`: 26 passed
  - `sub_reports/tests/test_sync_operation_idempotency.py`: 3 passed
  - `sub_reports/tests/test_sync_concurrent_replay.py`: 1 passed
  - `sub_reports/tests/test_offline_target_isolation.py`: 3 passed
  - `sub_reports/tests/test_offline_correction_transfer.py`: 4 passed

### 2. Project migration & status-undo suite (isolated invocation)
```bash
cd apps/api/core && set -a && source /home/hossein/Desktop/projects/building-management/.env && set +a && \
  ../.venv/bin/python -m pytest projects/tests/test_project_status_undo_migrations.py
```
- **Observed Result**: **10 passed, 0 failed** in 763.64s.

### Total Backend Regression Count
- **69 passed / 0 failed** across all 9 modules.

## Coverage Summary
- **Formula & Snapshot Isolation (FR-004, SC-001)**: Decimal arithmetic, 72.50% (default 40/60) and 75.00% (contractual 50/50 override), zero vs absent basis, zero-weight component exemption without division, missing/nonpositive approved measurement denominator returning `incomplete_basis`, project currency/unit compatibility, carry-in & future-date exclusion, single `transaction.atomic()` snapshot read, and unchanged ordinary `GET /progress/` shape.
- **Lineage, Boundaries & Corrections (FR-001, FR-002, FR-003, FR-005, SC-001, SC-002)**: `is_derived=True` and same-project scope filtering, single counting of multi-source derived rows, four `Asia/Tehran` midnight boundaries, Solar Hijri (`1406/03/01` and hyphenated `1406-03-01`) & Gregorian (`2027-05-22`) parity, invalid date localized 400 error, open correction draft exclusion with predecessor preservation, cancellation restore, approved late-correction attribution (`original_report_date`, `actual_change_at`, `correction_reason`, `predecessor_version`).
- **Permissions, Redaction, SoD & Audit (FR-006, SC-005)**: Active project member effective permissions, organization boundary isolation, cost redaction without `view_costs`, source/unit redaction without `view_reports`, read-only verified org administrator observation (no write authority), separation of duties (submitter ≠ approver), and `AuditLog` entries on weight override updates.
- **Offline v2 Idempotency & Conflicts (FR-007, FR-008, SC-003, SC-004)**: Immutable `operation_id` replay, concurrent replay locking, target isolation, `stale_target_revision` / `non_current_report` / `conflict_report_approved` preservation, and authorized-only correction transfer.

- **Status**: PASSED
