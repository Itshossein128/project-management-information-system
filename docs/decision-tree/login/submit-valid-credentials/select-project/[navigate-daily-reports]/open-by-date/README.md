# Decision: Open daily report summary by date

## Context & Screen

- **Route**: `/projects/:projectId/daily-reports` → ensure by date → `/projects/:projectId/daily-reports/:reportId/view`
- **Component**: `DailyReportsListPage` (`daily-report-open-by-date`) → `DailyReportViewPage`
- **Initial State**: Continue from Daily reports.

## Action Taken

- **Trigger**: Pick a Jalali date and click «نمایش گزارش روز» (or equivalent open-by-date control).
- **Inputs**: `:projectId`, selected `report_date`

## Authorization & Permissions

- **Required Permissions**: `view_reports` for lookups, or bounded read-only observation inside the authorized organization. Creation and rebuild require active project membership with `edit_reports`.
- **Required Roles / Groups**: Project roles and member overrides
- **Protection notation**: Parent `[navigate-daily-reports]` is permission-gated; this child is not separately bracketed.

## Desired Result

- **API Call**: `GET` and `HEAD /api/v1/projects/:projectId/daily-reports/by-date/?date=` look up the official report. `POST /api/v1/projects/:projectId/daily-reports/by-date/` with `report_date` ensures the report for an authorized editor.
- **State Change**: The lookup performs zero writes. An authorized ensure can create a summary and rebuild editable contributions.
- **Navigation**: The date-open control opens the returned report. It uses POST for editors and GET for readers.
- **UI Feedback**: Excel-like sectional summary; incompleteness banner when partial

## Outcomes & Guards

A lookup for a missing date returns HTTP 404. An authorized POST is the creation path. While a correction is pending, the date-open control returns the last approved version. The working correction has its own link for authorized editors.

## Subsequent Decisions

- [View daily report](../%5Bview-report%5D/README.md)
- [Synchronize queued reports](../%5Bsync-now%5D/README.md)
- [Discipline subreports](../../%5Bnavigate-sub-reports%5D/README.md)

Continue / return:

- [Daily reports](../README.md)

## Source Evidence

- [apps/web/src/app/routes/daily-reports-list.tsx](../../../../../../../apps/web/src/app/routes/daily-reports-list.tsx)
- [apps/web/src/app/lib/api/daily-reports.ts](../../../../../../../apps/web/src/app/lib/api/daily-reports.ts)
