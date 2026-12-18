# Decision: Start Data Administration product tour

## Context & Screen

- **Route**: `/projects/setup`
- **Component**: `BusinessSetup`
- **Tour ID**: `business-setup`
- **Initial State**: User is viewing Data Administration and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `ROLES.BUSINESS_SETUP`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Data administration header, Add project/business action, Projects schema table.
- **Resulting Route / Screen**: Remains on `/projects/setup` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [Data Administration](../README.md)

## Source Evidence

- [apps/web/src/app/routes/business-setup.tsx](../../../../../../../apps/web/src/app/routes/business-setup.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../../docs/guides/completed-modules-user-guide.md)
