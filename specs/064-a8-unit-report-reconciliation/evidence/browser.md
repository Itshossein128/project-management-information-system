# Browser Acceptance Evidence — A.8.01 Reconciliation

- **Date**: 2026-11-29
- **Test Scenarios**:
  - `apps/web/e2e/tests/a8-01-reconciliation.spec.ts` (US1)
  - `apps/web/e2e/tests/a8-01-offline-retry.spec.ts` (US2)
  - `apps/web/e2e/tests/a8-01-offline-conflict.spec.ts` (US3)
- **Observations**:
  - Reconciled progress component renders official calculated progress (72.5% default, 75.0% override).
  - Navigation between unit reports, daily reports, and progress dashboard functions with project scoping.
  - Offline retry is idempotent, preventing duplicate operation or progress row submission.
  - Server-client conflict states are surfaced clearly with options to keep server truth or apply recovery.
- **Status**: PASSED
