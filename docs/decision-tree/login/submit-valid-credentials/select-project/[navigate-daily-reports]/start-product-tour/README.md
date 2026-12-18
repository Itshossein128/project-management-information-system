# Decision: Start Daily Reports Hub, View & Editor product tour

## Context & Screen

- **Route**: `/projects/:projectId/daily-reports`
- **Component**: `DailyReportsListPage / DailyReportForm / DailyReportViewPage`
- **Tour ID**: `daily-reports-list / daily-report-view / project-daily-report-edit`
- **Initial State**: User is viewing Daily Reports Hub, View & Editor and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `view_reports (edit_reports / approve_reports for edits & workflow)`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Hub filters & range export, Approval bar, Header & temperature validation, 7 report section tabs.
- **Resulting Route / Screen**: Remains on `/projects/:projectId/daily-reports` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [Daily Reports Hub, View & Editor](../README.md)

## Source Evidence

- [apps/web/src/components/daily_reports/DailyReportForm.tsx](../../../../../../../apps/web/src/components/daily_reports/DailyReportForm.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../../docs/guides/completed-modules-user-guide.md)
