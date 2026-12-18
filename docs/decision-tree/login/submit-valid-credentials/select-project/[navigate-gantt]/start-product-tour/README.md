# Decision: Start Gantt Chart & Baselines product tour

## Context & Screen

- **Route**: `/projects/:projectId/schedule/gantt`
- **Component**: `ProjectScheduleGanttPage`
- **Tour ID**: `project-schedule-gantt`
- **Initial State**: User is viewing Gantt Chart & Baselines and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `view_activities (edit_activities for writes)`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Gantt toolbar & PDF export, Baseline snapshots & approval lock, Gantt chart & comparison table, Change requests.
- **Resulting Route / Screen**: Remains on `/projects/:projectId/schedule/gantt` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [Gantt Chart & Baselines](../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-schedule-gantt.tsx](../../../../../../../apps/web/src/app/routes/project-schedule-gantt.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../../docs/guides/completed-modules-user-guide.md)
