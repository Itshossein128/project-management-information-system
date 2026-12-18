# Decision: Start Site Weather Log product tour

## Context & Screen

- **Route**: `/projects/:projectId/weather`
- **Component**: `ProjectWeatherPage`
- **Tour ID**: `project-weather`
- **Initial State**: User is viewing Site Weather Log and clicks the on-demand `ProductTourButton`.

## Action Taken

- **Trigger**: Click `ProductTourButton` (`data-testid="product-tour-button"`).
- **Inputs**: Current screen DOM (`data-tour` anchors) and active UI language (`fa` or `en`).

## Authorization & Permissions

- **Required Permissions**: `view_reports`
- **Protection notation**: Unprotected UI interaction on an already-authorized screen (`autoStart: false` — on-demand launch).

## Desired Result

- **API Call**: None; client-side Driver.js walkthrough via `useProductTour`.
- **State Change**: Interactive walkthrough highlights Weather log header, Daily weather & temperature records grid.
- **Resulting Route / Screen**: Remains on `/projects/:projectId/weather` with Driver.js step popover active.
- **UI Feedback**: Translated popover title, practical guidance, step progress, and Next/Prev/Done controls.

## Subsequent Decisions

- Return to [Site Weather Log](../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-weather.tsx](../../../../../../../apps/web/src/app/routes/project-weather.tsx)
- [apps/web/src/components/tour/completed-tours.ts](../../../../../../../apps/web/src/components/tour/completed-tours.ts)
- [apps/web/src/components/tour/ProductTourButton.tsx](../../../../../../../apps/web/src/components/tour/ProductTourButton.tsx)
- [docs/guides/completed-modules-user-guide.md](../../../../../../../docs/guides/completed-modules-user-guide.md)
