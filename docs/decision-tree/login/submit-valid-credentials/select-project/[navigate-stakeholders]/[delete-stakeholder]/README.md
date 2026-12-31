# Decision: Delete stakeholder

## Context & Screen

- **Route**: `/projects/:projectId/stakeholders`
- **Component**: `ProjectStakeholdersPage` → `StakeholdersContent`
- **Initial State**: An editor has selected a row to remove.

## Action Taken

- **Trigger**: Choose Delete, then confirm inside the accessible confirmation dialog (`AlertDialog`).
- **Inputs**: Selected row ID and explicit confirmation (Escape or Cancel sends no request).

## Authorization & Permissions

- **Required Permissions**: Active project membership and `edit_project`. Opening the page also requires `view_project`.
- **Required Roles / Groups**: No fixed group. Effective project permissions come from roles and member overrides.

## Desired Result

- **API Call**: DELETE `/api/v1/projects/:projectId/stakeholders/:id/` only on confirmation.
- **State Change**: A 204 marks the row deleted and records the deletion time. Refresh the stakeholder list, contractor choices and influence/interest matrix.
- **Navigation**: Stay on `/projects/:projectId/stakeholders`.
- **UI Feedback**: The row disappears. Cancel leaves it in place without sending a request.

## Outcomes & Guards

Deletion releases the active identity for reuse. A later create can expose a matching history notice to an authorized editor. The list has no general recycle bin.

## Subsequent Decisions

- [Create a new record after deletion](../%5Bcreate-stakeholder%5D/README.md)
- [Return to the stakeholder list](../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-stakeholders.tsx](../../../../../../../apps/web/src/app/routes/project-stakeholders.tsx)
- [apps/web/src/app/lib/api/central-data.ts](../../../../../../../apps/web/src/app/lib/api/central-data.ts)
- [apps/api/core/projects/stakeholder_views.py](../../../../../../../apps/api/core/projects/stakeholder_views.py)
- [apps/api/core/projects/services/stakeholder_identity.py](../../../../../../../apps/api/core/projects/services/stakeholder_identity.py)
- [apps/api/core/common/viewsets.py](../../../../../../../apps/api/core/common/viewsets.py)
