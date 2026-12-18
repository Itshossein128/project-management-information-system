# Decision: Start Roles & Permissions product tour

## Context & Screen

- **Route**: `/settings/roles`
- **Component**: `SettingsRolesPage`
- **Tour ID**: `settings-roles`
- **Initial State**: User is viewing Roles & Permissions and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `ROLES.ADMIN or ROLES.HR`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Roles header & create action, System/custom roles list, Module permissions matrix.
- **Resulting Route / Screen**: Remains on `/settings/roles` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [Roles & Permissions](../README.md)

## Source Evidence

- [apps/web/src/app/routes/settings-roles.tsx](../../../../../../apps/web/src/app/routes/settings-roles.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../docs/guides/completed-modules-user-guide.md)
