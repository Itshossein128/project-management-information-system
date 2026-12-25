# Decision: Stakeholders

## Context & Screen

- **Route**: `/projects/:projectId/stakeholders`
- **Component**: `ProjectStakeholdersPage` → `StakeholdersContent`
- **Initial State**: A project is selected.

## Action Taken

- **Trigger**: Open Stakeholders from the project or follow the page URL.
- **Inputs**: Selected project ID.

## Authorization & Permissions

- **Required Permissions**: `view_project` for the page. Organizational observation can allow read access only.
- **Required Roles / Groups**: No fixed group. Effective project permissions come from roles and member overrides.

## Desired Result

- **API Call**: GET `/api/v1/projects/:projectId/stakeholders/`, its `matrix/` endpoint and the project’s `communication-plans/` endpoint.
- **State Change**: Load the current project’s non-deleted rows, matrix and communication plans.
- **Navigation**: Stay on `/projects/:projectId/stakeholders`.
- **UI Feedback**: The list shows each stakeholder or an empty state. Without `view_sensitive_contacts`, the identity number, phone and email are hidden.

## Outcomes & Guards

Only editors see the write controls. The history notice is available only after a matching create response and requires `view_deleted_stakeholders`. Observation alone grants neither sensitive contacts nor deleted history.

## Subsequent Decisions

- [Create a stakeholder](%5Bcreate-stakeholder%5D/README.md)
- [Edit a row or change its role or status](%5Bedit-stakeholder%5D/README.md)
- [Delete a stakeholder](%5Bdelete-stakeholder%5D/README.md)
- [Restore a record listed in the deleted-history notice](%5Brestore-deleted-stakeholder%5D/README.md)
- [Review a possible duplicate](duplicate-warning/README.md)
- [Resolve a blocked identity](duplicate-identity/README.md)
- [Select a different project](../README.md)
- [Return to the authenticated app](../../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-stakeholders.tsx](../../../../../../apps/web/src/app/routes/project-stakeholders.tsx)
- [apps/web/src/app/lib/api/central-data.ts](../../../../../../apps/web/src/app/lib/api/central-data.ts)
- [apps/api/core/projects/stakeholder_views.py](../../../../../../apps/api/core/projects/stakeholder_views.py)
- [apps/api/core/projects/services/stakeholder_identity.py](../../../../../../apps/api/core/projects/services/stakeholder_identity.py)
- [apps/api/core/common/viewsets.py](../../../../../../apps/api/core/common/viewsets.py)
