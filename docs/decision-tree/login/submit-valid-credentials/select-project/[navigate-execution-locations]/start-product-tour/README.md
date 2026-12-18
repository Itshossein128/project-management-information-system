# Decision: Start Execution Locations (LBS) product tour

## Context & Screen

- **Route**: `/projects/:projectId/execution-locations`
- **Component**: `ProjectExecutionLocationsPage`
- **Tour ID**: `project-execution-locations`
- **Initial State**: User is viewing Execution Locations (LBS) and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `view_project (edit_project / edit_wbs for writes)`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights LBS header & add root button, Search/type/status toolbar, Hierarchical 6-level location tree.
- **Resulting Route / Screen**: Remains on `/projects/:projectId/execution-locations` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [Execution Locations (LBS)](../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-execution-locations.tsx](../../../../../../../apps/web/src/app/routes/project-execution-locations.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../../docs/guides/completed-modules-user-guide.md)
