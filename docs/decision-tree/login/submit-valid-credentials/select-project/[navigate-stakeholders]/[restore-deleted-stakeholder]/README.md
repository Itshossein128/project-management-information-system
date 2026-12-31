# Decision: Restore deleted stakeholder

## Context & Screen

- **Route**: `/projects/:projectId/stakeholders`
- **Component**: `ProjectStakeholdersPage` → `StakeholdersContent`
- **Initial State**: A successful create returned a deleted-history notice.

## Action Taken

- **Trigger**: Choose Restore beside a historical record and confirm inside the accessible confirmation dialog (`AlertDialog`).
- **Inputs**: The deleted row ID from the notice (not the new row ID) and explicit confirmation.

## Authorization & Permissions

- **Required Permissions**: Active project membership and `edit_project`. Opening the page also requires `view_project`. Restore also requires `view_deleted_stakeholders`, granted by default to project managers.
- **Required Roles / Groups**: No fixed group. Effective project permissions come from roles and member overrides.

## Desired Result

- **API Call**: POST `/api/v1/projects/:projectId/stakeholders/:id/restore/`.
- **State Change**: A 200 clears the old row’s deletion flag and timestamp, preserves its status and dismisses the notice. Refresh the stakeholder list, contractor choices and influence/interest matrix.
- **Navigation**: Stay on `/projects/:projectId/stakeholders`.
- **UI Feedback**: Cancel sends no request. A rejected restore shows an error and leaves the historical row deleted.

## Outcomes & Guards

A 403 denies access. A missing, non-deleted or foreign-project row returns 404. Restore skips the probable-duplicate warning but still checks active identity conflicts. It never merges or replaces the newly created row.

## Subsequent Decisions

- [Resolve a blocked identity](../duplicate-identity/README.md)
- [Retry after resolving the conflict](README.md)
- [Return to the stakeholder list](../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-stakeholders.tsx](../../../../../../../apps/web/src/app/routes/project-stakeholders.tsx)
- [apps/web/src/app/lib/api/central-data.ts](../../../../../../../apps/web/src/app/lib/api/central-data.ts)
- [apps/api/core/projects/stakeholder_views.py](../../../../../../../apps/api/core/projects/stakeholder_views.py)
- [apps/api/core/projects/services/stakeholder_identity.py](../../../../../../../apps/api/core/projects/services/stakeholder_identity.py)
- [apps/api/core/common/viewsets.py](../../../../../../../apps/api/core/common/viewsets.py)
