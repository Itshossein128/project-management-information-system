# Decision: Start Project Custom Data Table product tour

## Context & Screen

- **Route**: `/projects/:projectId/tables/:tableSlug`
- **Component**: `BusinessTablePage`
- **Tour ID**: `project-data-table`
- **Initial State**: User is viewing Project Custom Data Table and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `view_project (edit_project for writes)`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Table header, Excel import/export & add row toolbar, Paginated records grid.
- **Resulting Route / Screen**: Remains on `/projects/:projectId/tables/:tableSlug` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [Project Custom Data Table](../README.md)

## Source Evidence

- [apps/web/src/app/routes/business-table.tsx](../../../../../../../apps/web/src/app/routes/business-table.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../../docs/guides/completed-modules-user-guide.md)
