# Decision: Resolve a duplicate identity

## Context & Screen

- **Route**: `/projects/:projectId/stakeholders`
- **Component**: `ProjectStakeholdersPage` → `StakeholdersContent`
- **Initial State**: An active identity conflicts during create, edit, reactivation or restore.

## Action Taken

- **Trigger**: Review the blocking error and check the existing active row.
- **Inputs**: The attempted identity, entity type and role.

## Authorization & Permissions

- **Required Permissions**: Inherits `edit_project` from the write. Restore also requires `view_deleted_stakeholders`.
- **Required Roles / Groups**: No fixed group. Effective project permissions come from roles and member overrides.

## Desired Result

- **API Call**: The original request returned 409 `stakeholder_duplicate_identity`. No automatic retry occurs.
- **State Change**: No row is created, changed or restored.
- **Navigation**: Stay on `/projects/:projectId/stakeholders`.
- **UI Feedback**: The form keeps the entered values. Quick changes and restore show an error notification. There is no Continue option.

## Outcomes & Guards

The conflict requires the same project, entity type, normalized official ID and normalized role on another active, non-deleted row. Confirmation cannot override it. Check the existing row before correcting a mistake or retrying a restore.

## Subsequent Decisions

- [Correct the create form](../%5Bcreate-stakeholder%5D/README.md)
- [Review or correct the existing row](../%5Bedit-stakeholder%5D/README.md)
- [Restore a record listed in the deleted-history notice](../%5Brestore-deleted-stakeholder%5D/README.md)
- [Return to the stakeholder list](../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-stakeholders.tsx](../../../../../../../apps/web/src/app/routes/project-stakeholders.tsx)
- [apps/web/src/app/lib/api/central-data.ts](../../../../../../../apps/web/src/app/lib/api/central-data.ts)
- [apps/api/core/projects/stakeholder_views.py](../../../../../../../apps/api/core/projects/stakeholder_views.py)
- [apps/api/core/projects/services/stakeholder_identity.py](../../../../../../../apps/api/core/projects/services/stakeholder_identity.py)
- [apps/api/core/common/viewsets.py](../../../../../../../apps/api/core/common/viewsets.py)
