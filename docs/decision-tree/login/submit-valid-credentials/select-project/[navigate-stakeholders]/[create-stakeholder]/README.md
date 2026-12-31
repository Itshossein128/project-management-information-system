# Decision: Create stakeholder

## Context & Screen

- **Route**: `/projects/:projectId/stakeholders`
- **Component**: `ProjectStakeholdersPage` → `StakeholdersContent`
- **Initial State**: The Add stakeholder form is visible.

## Action Taken

- **Trigger**: Enter a name and choose Add.
- **Inputs**: Name, organization, entity type, identity number, role (10 canonical roles or blank), status, influence (`1..5`), interest (`1..5`), communication need, email, phone, and searchable active-member relationship owner. Contacts, official ID, and entity type are optional.

## Authorization & Permissions

- **Required Permissions**: Active project membership and `edit_project`. Opening the page also requires `view_project`. Per D06, initial creation with newly supplied contacts is permitted even without `view_sensitive_contacts` (the response is returned masked).
- **Required Roles / Groups**: No fixed group. Effective project permissions come from roles and member overrides.

## Desired Result

- **API Call**: POST `/api/v1/projects/:projectId/stakeholders/`.
- **State Change**: On 201, reset the form and create a separate record. Refresh the stakeholder list, contractor choices and influence/interest matrix.
- **Navigation**: Stay on `/projects/:projectId/stakeholders`.
- **UI Feedback**: A success message appears. A permitted editor may also see a dismissible notice listing deleted matches.

## Outcomes & Guards

A non-empty identity number requires an entity type. A person needs a valid 10-digit national ID and an organization needs a valid 11-digit ID. A 400 keeps the form available for correction. Persian and Arabic digits, spaces and hyphens are normalized for comparison. A deleted match never blocks creation or triggers an automatic restore. The history notice contains no phone, email or identity number.

## Subsequent Decisions

- [Review a possible duplicate](../duplicate-warning/README.md)
- [Resolve a blocked identity](../duplicate-identity/README.md)
- [Restore a record listed in the deleted-history notice](../%5Brestore-deleted-stakeholder%5D/README.md)
- [Correct and resubmit](README.md)
- [Return to the stakeholder list](../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-stakeholders.tsx](../../../../../../../apps/web/src/app/routes/project-stakeholders.tsx)
- [apps/web/src/app/lib/api/central-data.ts](../../../../../../../apps/web/src/app/lib/api/central-data.ts)
- [apps/api/core/projects/stakeholder_views.py](../../../../../../../apps/api/core/projects/stakeholder_views.py)
- [apps/api/core/projects/services/stakeholder_identity.py](../../../../../../../apps/api/core/projects/services/stakeholder_identity.py)
- [apps/api/core/common/viewsets.py](../../../../../../../apps/api/core/common/viewsets.py)
