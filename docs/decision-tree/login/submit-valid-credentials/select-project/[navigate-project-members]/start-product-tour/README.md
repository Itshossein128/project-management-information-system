# Decision: Start Project Members & Access History product tour

## Context & Screen

- **Route**: `/projects/:projectId/settings/members`
- **Component**: `ProjectMembersPage`
- **Tour ID**: `project-members / access-history`
- **Initial State**: User is viewing Project Members & Access History and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `view_project or manage_members`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Members header & add drawer, Project-local roles & recent changes, Team search & roster table.
- **Resulting Route / Screen**: Remains on `/projects/:projectId/settings/members` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [Project Members & Access History](../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-members.tsx](../../../../../../../apps/web/src/app/routes/project-members.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../../docs/guides/completed-modules-user-guide.md)
