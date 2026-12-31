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

- **API Call**: GET `/api/v1/projects/:projectId/stakeholders/` (with optional search `q`, filters `role`, `status`, `entity_type`, `relationship_owner`, `issue`, `ordering`, `page`, `page_size`), `stakeholders/matrix/`, `stakeholders/analytics/` (`R02`–`R05`), `members/`, and `communication-plans/`.
- **State Change**: Load the current project’s non-deleted paginated rows, quality indicators, filtered matrix, integrated analytical views (`R02`–`R05`), active project members, and communication plans. Switching projects or permissions cancels in-flight queries and resets local filter/dialog state.
- **Navigation**: Stay on `/projects/:projectId/stakeholders`.
- **UI Feedback**: The responsive list renders a semantic table on desktop and cards on mobile (or loading/error/empty states). Without `view_sensitive_contacts`, identity number, phone, email, `R03` contact coverage, and contact-based quality filters are hidden.

## Outcomes & Guards

Only active members with `edit_project` see write controls. Only active members with both `view_project` and `export_stakeholders` see the Excel export action. The history notice is available only after a matching create response and requires `view_deleted_stakeholders`. Observation alone grants neither sensitive contacts, deleted history, writes, nor Excel export.

## Subsequent Decisions

- [Create a stakeholder](%5Bcreate-stakeholder%5D/README.md)
- [Edit a row or change its role or status](%5Bedit-stakeholder%5D/README.md)
- [Delete a stakeholder](%5Bdelete-stakeholder%5D/README.md)
- [Export filtered stakeholders to Excel (XLSX)](%5Bexport-stakeholders%5D/README.md)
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
- [apps/api/core/projects/services/stakeholder_query.py](../../../../../../apps/api/core/projects/services/stakeholder_query.py)
- [apps/api/core/projects/services/stakeholder_export.py](../../../../../../apps/api/core/projects/services/stakeholder_export.py)
- [apps/api/core/common/viewsets.py](../../../../../../apps/api/core/common/viewsets.py)
