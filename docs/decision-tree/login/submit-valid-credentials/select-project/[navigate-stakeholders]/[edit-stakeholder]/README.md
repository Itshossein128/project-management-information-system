# Decision: Edit stakeholder

## Context & Screen

- **Route**: `/projects/:projectId/stakeholders`
- **Component**: `ProjectStakeholdersPage` → `StakeholdersContent`
- **Initial State**: A non-deleted row is visible.

## Action Taken

- **Trigger**: Choose Edit, change fields and save.
- **Inputs**: Name, organization, entity type, identity number, role (10 canonical roles plus legacy preservation), status, influence (`1..5`), interest (`1..5`), communication need, email, phone, and searchable active-member relationship owner. Without `view_sensitive_contacts`, entity type, identity number, phone, and email are disabled in the UI and omitted from PATCH payloads.

## Authorization & Permissions

- **Required Permissions**: Active project membership and `edit_project`. Opening the page also requires `view_project`.
- **Sensitive Field Modification**: Modifying or clearing `phone`, `email`, `identity_number`, or changing `entity_type` on an existing stakeholder requires BOTH `edit_project` AND `view_sensitive_contacts`. Unauthorized attempts are rejected atomically by the server with `403 permission_denied` leaving all fields unchanged.
- **Required Roles / Groups**: No fixed group. Effective project permissions come from roles and member overrides.

## Desired Result

- **API Call**: PATCH `/api/v1/projects/:projectId/stakeholders/:id/`.
- **State Change**: On 200, close the editor. Refresh the stakeholder list, contractor choices, analytics (`R02`–`R05`), and influence/interest matrix.
- **Navigation**: Stay on `/projects/:projectId/stakeholders`.
- **UI Feedback**: A success message confirms the update. Validation, authorization, or conflict errors remain visible in the dialog.

## Outcomes & Guards

A non-empty identity number requires an entity type. A person needs a valid 10-digit national ID and an organization needs a valid 11-digit ID. New or modified phones and emails are validated consistently (preserving display formatting including leading zeros and extensions), while unchanged legacy invalid contacts do not block unrelated edits. New or changed `relationship_owner` assignments must be active members of the same project at save time, while unchanged historical inactive owners are preserved. Server-controlled fields (`id`, `project`, `is_deleted`, `normalized_*`) are rejected with `400`. The current row is excluded from duplicate checks. Changing the role or reactivating a row can cause a hard conflict (`409`). Deactivating alone creates no warning. Closing an unsent editor makes no write.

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
