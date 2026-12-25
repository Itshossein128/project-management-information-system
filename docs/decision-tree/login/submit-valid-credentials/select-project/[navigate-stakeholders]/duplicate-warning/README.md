# Decision: Review a possible duplicate

## Context & Screen

- **Route**: `/projects/:projectId/stakeholders`
- **Component**: `ProjectStakeholdersPage` → `StakeholdersContent`
- **Initial State**: Create or edit returned 409 `stakeholder_possible_duplicate`.

## Action Taken

- **Trigger**: Read the warning before deciding whether to save.
- **Inputs**: The pending create or edit payload.

## Authorization & Permissions

- **Required Permissions**: Inherits `edit_project` from the attempted write.
- **Required Roles / Groups**: No fixed group. Effective project permissions come from roles and member overrides.

## Desired Result

- **API Call**: No additional request when the warning opens.
- **State Change**: The attempted change remains unsaved. The dialog retains the original request.
- **Navigation**: Stay on `/projects/:projectId/stakeholders`.
- **UI Feedback**: Continue and save retries the write. Cancel or Escape dismisses the warning.

## Outcomes & Guards

The same project and normalized role must have a non-deleted row matching the normalized name and at least one non-empty phone or email. Different extensions remain distinct. Distinct valid IDs of the same type suppress this warning. Without `view_sensitive_contacts`, the response omits match details.

## Subsequent Decisions

- [Continue and save](%5Bconfirm-duplicate%5D/README.md)
- [Cancel or press Escape](cancel-duplicate/README.md)

## Source Evidence

- [apps/web/src/app/routes/project-stakeholders.tsx](../../../../../../../apps/web/src/app/routes/project-stakeholders.tsx)
- [apps/web/src/app/lib/api/central-data.ts](../../../../../../../apps/web/src/app/lib/api/central-data.ts)
- [apps/api/core/projects/stakeholder_views.py](../../../../../../../apps/api/core/projects/stakeholder_views.py)
- [apps/api/core/projects/services/stakeholder_identity.py](../../../../../../../apps/api/core/projects/services/stakeholder_identity.py)
- [apps/api/core/common/viewsets.py](../../../../../../../apps/api/core/common/viewsets.py)
