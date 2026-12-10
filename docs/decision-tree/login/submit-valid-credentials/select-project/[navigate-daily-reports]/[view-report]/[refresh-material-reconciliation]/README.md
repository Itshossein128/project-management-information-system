# Decision: Refresh material reconciliation snapshot

## Context & Screen

- **Route**: `/projects/:projectId/daily-reports/:reportId/view`
- **Component**: `DailyReportViewPage` / `DailyReportSummaryView`
- **Initial State**: Continue from View daily report on an editable current draft or rejected report (`is_current=True`, `status in ("draft", "rejected")`).

## Action Taken

- **Trigger**: Click `summary-materials-reconcile-refresh` (`Refresh reconciliation` / `به‌روزرسانی تطبیق مصالح`).
- **Inputs**: Project ID, Daily Report ID.

## Authorization & Permissions

- **Required Permissions**:
  - Initial read (`GET` or `HEAD .../materials-reconciliation/`): `view_reports` or authorized same-organization observation. Both methods evaluate reconciliation without saving it.
  - Persist refresh (`POST .../materials-reconciliation/`): `edit_reports` (active project member required; no organizational-admin observer bypass).
- **Required Roles / Groups**: Project roles and member overrides determine codenames. Non-members, view-only members, and same-organization observers receive `403` on refresh.
- **Protection notation**: Permission-gated mutation; directory uses brackets.

## Desired Result

- **API Call**: `POST /api/v1/projects/:projectId/daily-reports/:reportId/materials-reconciliation/` via `refreshMaterialReconciliation` (`useRefreshMaterialsReconciliation`).
- **State Change**: Re-evaluates material entries against same-project `InventoryTransaction` documents, updates `reconciliation_status`, `reconciliation_reason`, `reconciliation_document_*`, and bidirectionally updates `receipt_resolved` for receipts on editable drafts; returns `400` lifecycle errors on locked/submitted/historical/deleted reports. Preserves `cross_check.advisory_only=true`.
- **Navigation**: `/projects/:projectId/daily-reports/:reportId/view`
- **Source Changes**: A refresh updates the warehouse comparison for the editable report. Outstanding unit report changes still require a summary rebuild. Ambiguous warehouse lines show insufficient data.
- **UI Feedback**: Updated main verified receipts table, details panel (`return`/`waste`/`consumption`/`insufficient_data`/`mismatch`), unset quantity badges (`null` vs. `0`), and advisory global balance appear immediately and persist on reload.

## Outcomes & Guards

- Locked (`approved` → `report_locked`), submitted/under-review (`report_not_editable`), non-current (`historical_rebuild_rejected`), and soft-deleted (`rebuild_target_deleted`) reports refuse mutation; `GET` still reports live `drift_detected` and renders `daily-report-source-drift-banner` without mutating the snapshot.

## Subsequent Decisions

Continue / return links (the same state is documented once):

- [View daily report](../README.md)

## Source Evidence

- [apps/web/src/app/routes/daily-report-view.tsx](../../../../../../../../apps/web/src/app/routes/daily-report-view.tsx)
- [apps/web/src/components/daily_reports/summary/DailyReportSummaryView.tsx](../../../../../../../../apps/web/src/components/daily_reports/summary/DailyReportSummaryView.tsx)
- [apps/web/src/components/daily_reports/summary/IncompletenessBanner.tsx](../../../../../../../../apps/web/src/components/daily_reports/summary/IncompletenessBanner.tsx)
- [apps/api/core/field_reports/daily_report_views.py](../../../../../../../../apps/api/core/field_reports/daily_report_views.py)
- [apps/api/core/field_reports/services/material_reconciliation.py](../../../../../../../../apps/api/core/field_reports/services/material_reconciliation.py)
- [apps/web/src/app/lib/api/daily-reports.ts](../../../../../../../../apps/web/src/app/lib/api/daily-reports.ts)
