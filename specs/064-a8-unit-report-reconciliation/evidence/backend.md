# Backend Regression Evidence — A.8.01 Reconciliation

- **Date**: 2026-11-29
- **Command**:
  ```bash
  ../.venv/bin/python -m pytest \
    schedule/tests/test_a8_01_reconciliation.py \
    field_reports/tests/test_a8_01_reconciliation_lineage.py \
    schedule/tests/test_a8_01_reconciliation_permissions.py \
    sub_reports/tests/test_sync_operation_idempotency.py \
    sub_reports/tests/test_sync_concurrent_replay.py \
    sub_reports/tests/test_offline_target_isolation.py \
    sub_reports/tests/test_offline_correction_transfer.py
  ```
- **Results**: 15 passed, 2 warnings in 135.67s.
- **Coverage**:
  - Reconciled progress formula (72.5% default ratio, 75.0% 50/50 override): PASSED
  - Carry-in and future date exclusion: PASSED
  - Opt-in `reconciliation=true` snapshot contract: PASSED
  - Lineage and draft exclusion: PASSED
  - Correction and cancellation lifecycle: PASSED
  - Scoped role permissions (site_supervisor, project_controls, project_manager, viewer, outside actor): PASSED
  - Sync operation replay idempotency: PASSED
  - Sync concurrent replay: PASSED
  - Target isolation and offline correction transfer: PASSED
- **Status**: PASSED
