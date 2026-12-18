# Decision: Start HR Users Directory product tour

## Context & Screen

- **Route**: `/hr/users`
- **Component**: `HrUsersPage`
- **Tour ID**: `hr-users`
- **Initial State**: User is viewing HR Users Directory and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `ROLES.ADMIN, ROLES.HR, or superuser`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Directory header, Create/Import Excel actions, Users table & status controls.
- **Resulting Route / Screen**: Remains on `/hr/users` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [HR Users Directory](../README.md)

## Source Evidence

- [apps/web/src/app/routes/hr/users.tsx](../../../../../../../apps/web/src/app/routes/hr/users.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../../docs/guides/completed-modules-user-guide.md)
