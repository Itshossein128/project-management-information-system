# Decision: Cancel a duplicate warning

## Context & Screen

- **Route**: `/projects/:projectId/stakeholders`
- **Component**: `ProjectStakeholdersPage` → `StakeholdersContent`
- **Initial State**: The warning is open over a pending change.

## Action Taken

- **Trigger**: Choose Cancel or press Escape before submitting.
- **Inputs**: No additional input.

## Authorization & Permissions

- **Required Permissions**: No extra permission to dismiss the dialog.
- **Required Roles / Groups**: No fixed group. Effective project permissions come from roles and member overrides.

## Desired Result

- **API Call**: None.
- **State Change**: Close the warning without retrying the original write.
- **Navigation**: Stay on `/projects/:projectId/stakeholders`.
- **UI Feedback**: The form retains its inputs. A quick change leaves the saved row unchanged.

## Outcomes & Guards

Cancellation does not delete or merge either record. Submitting again runs the checks again.

## Subsequent Decisions

- [Revise the create form](../../%5Bcreate-stakeholder%5D/README.md)
- [Revise the edit](../../%5Bedit-stakeholder%5D/README.md)
- [Return to the stakeholder list](../../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-stakeholders.tsx](../../../../../../../../apps/web/src/app/routes/project-stakeholders.tsx)
- [apps/web/src/app/lib/api/central-data.ts](../../../../../../../../apps/web/src/app/lib/api/central-data.ts)
- [apps/api/core/projects/stakeholder_views.py](../../../../../../../../apps/api/core/projects/stakeholder_views.py)
- [apps/api/core/projects/services/stakeholder_identity.py](../../../../../../../../apps/api/core/projects/services/stakeholder_identity.py)
- [apps/api/core/common/viewsets.py](../../../../../../../../apps/api/core/common/viewsets.py)
