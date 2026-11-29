# Baseline Evidence — A.8.01 Reconciliation

- **Date**: 2026-11-29
- **Candidate SHA**: `d6aac572f262ebe0d6a6a2f51f11586e9d6d0362`
- **Environment**: PostgreSQL 16 (port 5433), Redis (port 6379), Python 3.12 (.venv), Playwright 1.63.0

## 1. Blueprint Schema Verification
- Command: `python manage.py verify_blueprint_schema`
- Result: 40/40 blueprint tables found, 25 extension tables present. Status: PASSED.

## 2. Quickstart Pytest Baseline
- Command:
  ```bash
  ../.venv/bin/python -m pytest \
    field_reports/tests/test_a1_b02_version_integrity.py \
    field_reports/tests/test_daily_report_summary_permissions.py \
    field_reports/tests/test_offline_approval_race.py \
    field_reports/tests/test_progress_recalculation.py \
    schedule/tests/test_progress_four_way.py \
    sub_reports/tests/test_sync_operation_idempotency.py \
    sub_reports/tests/test_sync_concurrent_replay.py \
    sub_reports/tests/test_offline_target_isolation.py \
    sub_reports/tests/test_offline_correction_transfer.py
  ```
- Result: 60 passed, 2 warnings in 227.87s. Status: PASSED.

## 3. Typecheck Baseline
- Command: `pnpm typecheck`
- Result: 0 errors (`react-router typegen && tsc` completed cleanly). Status: PASSED.

## 4. Delivery Plan Status
- Identity: `phaseId=A.8`, `taskId=A.8.01`
- Status: `remaining` (preserved per spec/governance rules until full Stage 5 verification).
