# Decision: Refresh material reconciliation

## Context & Screen

- **Route**: `/projects/:projectId/daily-reports/:reportId/edit`
- **Component**: `DailyReportEditPage`
- **Initial State**: Continue from Materials section. This node describes the state reached by the action below.

## Action Taken

- **Trigger**: Click Refresh on material reconciliation.
- **Inputs**: Report ID.

## Authorization & Permissions

- **Required Permissions**:
  - `GET .../materials-reconciliation/`: `view_reports` (read-only evaluation, zero DB writes; bounded same-org read-only observation allowed).
  - `POST .../materials-reconciliation/`: `edit_reports` (active project membership required; organizational-admin read-only observation cannot invoke mutations).
- **Required Roles / Groups**: Project roles and member overrides determine codenames; see the permission catalog.
- **Protection notation**: Special permission/role gate; directory uses brackets.

## Desired Result

- **API Call**: `GET` via `fetchMaterialReconciliation` (`persist=False`, 0 DB writes) or `POST` via `refreshMaterialReconciliation` (`persist=True` on editable current `draft`/`rejected` report; rejects `approved`/`submitted`/`under_review`/historical/deleted).
- **State Change**: Material reconciliation (`match`, `mismatch`, `insufficient_data` including `incompatible_unit` & `quantity_unset`, advisory-only global stock, bidirectional `receipt_resolved`) refreshes. Supports `receipt`, `consumption`/`issue`, `return`, `waste`, non-negative `>= 0`, and nullable `null` quantities.
- **Navigation**: `/projects/:projectId/daily-reports/:reportId/edit`
- **UI Feedback**: Reconciliation status pill, reason subtext, unset badge (`null`), and advisory global balance display update without mutating historical approved snapshots.

## Outcomes & Guards

Loading, empty results and unavailable permissions are states, not evidence of a successful write. Screen/backend guards remain authoritative.

## Subsequent Decisions

Continue / return links (the same state is documented once):

- [Materials section](../README.md)

## Source Evidence

- [apps/web/src/app/routes/daily-report-form-edit.tsx](../../../../../../../../../../apps/web/src/app/routes/daily-report-form-edit.tsx)
- [apps/api/core/field_reports/daily_report_views.py](../../../../../../../../../../apps/api/core/field_reports/daily_report_views.py)
- [apps/web/src/components/daily_reports/DailyReportForm.tsx](../../../../../../../../../../apps/web/src/components/daily_reports/DailyReportForm.tsx)
- [apps/web/src/app/lib/api/daily-reports.ts](../../../../../../../../../../apps/web/src/app/lib/api/daily-reports.ts)
- [apps/web/src/components/daily_reports/MaterialsTab.tsx](../../../../../../../../../../apps/web/src/components/daily_reports/MaterialsTab.tsx)
- [apps/web/src/components/daily_reports/InlineGridTab.tsx](../../../../../../../../../../apps/web/src/components/daily_reports/InlineGridTab.tsx)
