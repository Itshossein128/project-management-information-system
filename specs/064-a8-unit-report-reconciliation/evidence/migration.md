# Migration Evidence — A.8.01 Reconciliation

- **Date**: 2026-12-07
- **Candidate Base Commit**: `40a463f3b760fc46fb1b620449233680b4638604` (dirty working tree with Waves 1–3 convergence changes)
- **Migrations Verified**:
  - `apps/api/core/projects/migrations/0023_project_progress_weight_overrides.py` — adds nullable `progress_time_weight_override` and `progress_cost_weight_override` (`DecimalField`, 0–100) plus pair completeness constraint.
  - `apps/api/core/projects/migrations/0024_project_progress_weight_sum_constraint.py` — additive migration replacing/tightening `project_progress_weight_pair_valid` `CheckConstraint` to enforce `progress_time_weight_override + progress_cost_weight_override = 100` at the PostgreSQL database level (while allowing both NULL for 40/60 default fallback).

## Exact Commands & Results

```bash
cd apps/api/core && set -a && source /home/hossein/Desktop/projects/building-management/.env && set +a && \
  ../.venv/bin/python manage.py migrate projects 0023 && \
  ../.venv/bin/python manage.py migrate projects 0024 && \
  ../.venv/bin/python manage.py verify_blueprint_schema
```

- **Rollback (`0024` → `0023`)**: `Unapplying projects.0024_project_progress_weight_sum_constraint... OK`
- **Re-apply (`0023` → `0024`)**: `Applying projects.0024_project_progress_weight_sum_constraint... OK`
- **Blueprint Schema Verification**:
  - `Found 40/40 blueprint tables.`
  - `Extension tables present: 25`
  - `All blueprint tables present.`
- **Database Constraint & Fallback Verification (on `SIM-A8-01`, redacted ID `a8010000-...-0001`)**:
  - Existing project rows preserve `NULL`/`NULL` overrides (effective 40/60 default, zero backfill on read).
  - Direct SQL/ORM update with `(40.00, 50.00)` (sum ≠ 100) raised `django.db.utils.IntegrityError` (`project_progress_weight_pair_valid`).
  - Direct SQL/ORM update with `(50.00, 50.00)` and reset to `(NULL, NULL)` succeeded cleanly.
- **Migration Pytest Suite**: `projects/tests/test_project_status_undo_migrations.py` — **10 passed, 0 failed**.

- **Status**: PASSED
