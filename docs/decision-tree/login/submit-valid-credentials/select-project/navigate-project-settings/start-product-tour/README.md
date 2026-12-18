# Decision: Start Project Settings product tour

## Context & Screen

- **Route**: `/projects/:projectId/settings`
- **Component**: `ProjectSettingsPage`
- **Tour ID**: `project-settings`
- **Initial State**: User is viewing Project Settings and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `view_project (edit_project for writes)`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Profile & protected fields form, Progress time/cost weights, Module capabilities, Fiscal period locks.
- **Resulting Route / Screen**: Remains on `/projects/:projectId/settings` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [Project Settings](../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-settings.tsx](../../../../../../../apps/web/src/app/routes/project-settings.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../../docs/guides/completed-modules-user-guide.md)
