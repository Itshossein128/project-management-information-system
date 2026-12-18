# Decision: Start HR Job Positions product tour

## Context & Screen

- **Route**: `/hr/job-positions`
- **Component**: `HrJobPositionsPage`
- **Tour ID**: `hr-job-positions`
- **Initial State**: User is viewing HR Job Positions and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `ROLES.ADMIN or ROLES.HR`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Organization job positions overview & HR hub navigation.
- **Resulting Route / Screen**: Remains on `/hr/job-positions` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [HR Job Positions](../README.md)

## Source Evidence

- [apps/web/src/app/routes/hr/job-positions.tsx](../../../../../../../apps/web/src/app/routes/hr/job-positions.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../../docs/guides/completed-modules-user-guide.md)
