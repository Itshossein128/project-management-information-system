# Decision: Start Subcontractors Directory & Dossier product tour

## Context & Screen

- **Route**: `/projects/:projectId/subcontractors`
- **Component**: `ProjectSubcontractorsPage / ProjectSubcontractorDetailPage`
- **Tour ID**: `project-subcontractors / project-subcontractor-detail`
- **Initial State**: User is viewing Subcontractors Directory & Dossier and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `view_contracts (edit_contracts / export_subcontractors for actions)`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Subcontractors KPIs, filters & Excel export; Dossier header, Performance/Financial/Warnings/Activities tabs.
- **Resulting Route / Screen**: Remains on `/projects/:projectId/subcontractors` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [Subcontractors Directory & Dossier](../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-subcontractors.tsx](../../../../../../../apps/web/src/app/routes/project-subcontractors.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../../docs/guides/completed-modules-user-guide.md)
