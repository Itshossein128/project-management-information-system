# Migration Evidence — A.8.01 Reconciliation

- **Date**: 2026-11-29
- **Applied Migration**: `projects/migrations/0023_project_progress_weight_overrides.py`
  - Added `progress_cost_weight_override` to model `Project` (nullable decimal 0-100)
  - Added `progress_time_weight_override` to model `Project` (nullable decimal 0-100)
  - Added check constraint `project_progress_weight_pair_valid` enforcing range and pair completeness.
- **Verification**:
  - Applying migration: OK
  - Preserves existing rows with NULL overrides and falls back safely to 40/60 default.
  - Reject single override or sum != 100 on model/serializer level.
- **Status**: PASSED
