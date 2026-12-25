# Decision: Edit stakeholder

## Context & Screen

- **Route**: `/projects/:projectId/stakeholders`
- **Component**: `ProjectStakeholdersPage` → `StakeholdersContent`
- **Initial State**: A non-deleted row is visible.

## Action Taken

- **Trigger**: Choose Edit, change fields and save, or change role or status directly on the row.
- **Inputs**: Name, organization, entity type, identity number, role, status, influence, interest, email, phone and relationship owner. Hidden phone, email and identity fields open blank and are omitted unless the editor enters replacements.

## Authorization & Permissions

- **Required Permissions**: Active project membership and `edit_project`. Opening the page also requires `view_project`.
- **Required Roles / Groups**: No fixed group. Effective project permissions come from roles and member overrides.

## Desired Result

- **API Call**: PATCH `/api/v1/projects/:projectId/stakeholders/:id/`.
- **State Change**: On 200, close the editor. Refresh the stakeholder list, contractor choices and influence/interest matrix.
- **Navigation**: Stay on `/projects/:projectId/stakeholders`.
- **UI Feedback**: A success message confirms the update. Form errors remain in the dialog. A rejected quick change shows an error notification.

## Outcomes & Guards

A non-empty identity number requires an entity type. A person needs a valid 10-digit national ID and an organization needs a valid 11-digit ID. A 400 keeps the form available for correction. The current row is excluded from duplicate checks. Changing the role or reactivating a row can cause a hard conflict. Deactivating alone creates no warning. Closing an unsent editor makes no write.

## Subsequent Decisions

- [Review a possible duplicate](../duplicate-warning/README.md)
- [Resolve a blocked identity](../duplicate-identity/README.md)
- [Correct and save again](README.md)
- [Return to the stakeholder list](../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-stakeholders.tsx](../../../../../../../apps/web/src/app/routes/project-stakeholders.tsx)
- [apps/web/src/app/lib/api/central-data.ts](../../../../../../../apps/web/src/app/lib/api/central-data.ts)
- [apps/api/core/projects/stakeholder_views.py](../../../../../../../apps/api/core/projects/stakeholder_views.py)
- [apps/api/core/projects/services/stakeholder_identity.py](../../../../../../../apps/api/core/projects/services/stakeholder_identity.py)
- [apps/api/core/common/viewsets.py](../../../../../../../apps/api/core/common/viewsets.py)
