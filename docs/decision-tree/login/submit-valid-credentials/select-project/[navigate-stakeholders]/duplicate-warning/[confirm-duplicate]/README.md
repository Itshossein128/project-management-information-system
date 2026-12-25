# Decision: Confirm a possible duplicate

## Context & Screen

- **Route**: `/projects/:projectId/stakeholders`
- **Component**: `ProjectStakeholdersPage` → `StakeholdersContent`
- **Initial State**: The duplicate warning is open.

## Action Taken

- **Trigger**: Choose Continue and save once.
- **Inputs**: Original request with `confirm_duplicate: true`.

## Authorization & Permissions

- **Required Permissions**: Active project membership and `edit_project`. Opening the page also requires `view_project`.
- **Required Roles / Groups**: No fixed group. Effective project permissions come from roles and member overrides.

## Desired Result

- **API Call**: Repeat POST `/api/v1/projects/:projectId/stakeholders/` or PATCH `/api/v1/projects/:projectId/stakeholders/:id/` as appropriate.
- **State Change**: On 201 or 200, close the warning and finish the original operation. Refresh the stakeholder list, contractor choices and influence/interest matrix.
- **Navigation**: Stay on `/projects/:projectId/stakeholders`.
- **UI Feedback**: The confirmation button is disabled while saving. A successful create can also show deleted history.

## Outcomes & Guards

Confirmation bypasses only the probable match. A conflicting active identity still returns 409, including when another user saved first.

## Subsequent Decisions

- [Resolve a blocked identity](../../duplicate-identity/README.md)
- [Restore a record listed in the deleted-history notice](../../%5Brestore-deleted-stakeholder%5D/README.md)
- [Return to the stakeholder list](../../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-stakeholders.tsx](../../../../../../../../apps/web/src/app/routes/project-stakeholders.tsx)
- [apps/web/src/app/lib/api/central-data.ts](../../../../../../../../apps/web/src/app/lib/api/central-data.ts)
- [apps/api/core/projects/stakeholder_views.py](../../../../../../../../apps/api/core/projects/stakeholder_views.py)
- [apps/api/core/projects/services/stakeholder_identity.py](../../../../../../../../apps/api/core/projects/services/stakeholder_identity.py)
- [apps/api/core/common/viewsets.py](../../../../../../../../apps/api/core/common/viewsets.py)
