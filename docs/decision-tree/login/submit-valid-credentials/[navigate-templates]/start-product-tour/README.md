# Decision: Start Project WBS Templates product tour

## Context & Screen

- **Route**: `/settings/templates`
- **Component**: `SettingsTemplatesPage`
- **Tour ID**: `settings-templates`
- **Initial State**: User is viewing Project WBS Templates and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `ROLES.ADMIN, ROLES.HR, or ROLES.BUSINESS_SETUP`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Templates header & creation button, System & custom WBS templates list.
- **Resulting Route / Screen**: Remains on `/settings/templates` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [Project WBS Templates](../README.md)

## Source Evidence

- [apps/web/src/app/routes/settings-templates.tsx](../../../../../../apps/web/src/app/routes/settings-templates.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../docs/guides/completed-modules-user-guide.md)
