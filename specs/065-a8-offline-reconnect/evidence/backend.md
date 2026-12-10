.........                                                                [100%]
=============================== warnings summary ===============================
sub_reports/tests/test_sync_operations_api.py::test_independent_operations_commit_and_invalid_header_leaves_no_shell
  /home/hossein/Desktop/projects/building-management/apps/api/.venv/lib/python3.12/site-packages/reportlab/lib/rl_safe_eval.py:12: DeprecationWarning: ast.NameConstant is deprecated and will be removed in Python 3.14; use ast.Constant instead
    haveNameConstant = hasattr(ast,'NameConstant')

sub_reports/tests/test_sync_operations_api.py::test_independent_operations_commit_and_invalid_header_leaves_no_shell
  /home/hossein/Desktop/projects/building-management/apps/api/core/inventory/item_services.py:4: DeprecationWarning: 
  Pyarrow will become a required dependency of pandas in the next major release of pandas (pandas 3.0),
  (to allow more performant data types, such as the Arrow string type, and better interoperability with other libraries)
  but was not found to be installed on your system.
  If this would cause problems for you,
  please provide us feedback at https://github.com/pandas-dev/pandas/issues/54466
          
    import pandas as pd

-- Docs: https://docs.pytest.org/en/stable/how-to/capture-warnings.html
9 passed, 2 warnings in 78.00s (0:01:17)
# Fresh focused verification — 2026-11-30

The v2 API, idempotency, correction transfer, validation, and derived-readonly tests passed 10/10 on `52da5249` with the A.8.02 working changes. In a separate database `test_sync_concurrent_replay.py` and `test_offline_sync_migrations.py` passed 4/4. Both pytest runs exited 0.

# Phase 7 convergence verification — 2026-12-07

Checkout `40a463f3` (`develop`) + working tree · Python 3.12.3 · Django 4.2.11 · pytest 9.1.1 · PostgreSQL 16 (`:5433`) + Redis (`:6379`) · `V2_OFFLINE_SYNC_ENABLED=true`, `CELERY_TASK_ALWAYS_EAGER=true`, `AUDIT_LOG_ASYNC=false`.

Command:

```bash
cd apps/api/core && set -a && source ../../../.env && set +a && \
  export CELERY_TASK_ALWAYS_EAGER=true AUDIT_LOG_ASYNC=false V2_OFFLINE_SYNC_ENABLED=true && \
  ../.venv/bin/python -m pytest \
    sub_reports/tests/test_sync_operations_api.py \
    sub_reports/tests/test_sync_operation_idempotency.py \
    sub_reports/tests/test_sync_concurrent_replay.py \
    sub_reports/tests/test_offline_target_isolation.py \
    sub_reports/tests/test_offline_correction_transfer.py \
    field_reports/tests/test_daily_report_derived_readonly.py \
    -v --tb=short
```

Result: **16 passed, 2 warnings in 100.17s (exit 0)**.
- `test_sync_operations_api.py`: 2 passed
- `test_sync_operation_idempotency.py`: 3 passed
- `test_offline_target_isolation.py`: 3 passed
- `test_offline_correction_transfer.py`: 4 passed
- `test_daily_report_derived_readonly.py`: 3 passed
- `test_sync_concurrent_replay.py`: 1 passed

