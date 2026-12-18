# Decision: Start Project Data & Tables Hub product tour

## Context & Screen

- **Route**: `/projects/:projectId`
- **Component**: `BusinessPage`
- **Tour ID**: `project-data-hub`
- **Initial State**: User is viewing Project Data & Tables Hub and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `view_project`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Team/job position shortcuts, Assignments table, Custom project tables.
- **Resulting Route / Screen**: Remains on `/projects/:projectId` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [Project Data & Tables Hub](../README.md)

## Source Evidence

- [apps/web/src/app/routes/business.tsx](../../../../../../apps/web/src/app/routes/business.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../docs/guides/completed-modules-user-guide.md)
