# Decision: Export stakeholders (XLSX)

## Context & Screen

- **Route**: `/projects/:projectId/stakeholders`
- **Component**: `ProjectStakeholdersPage` → `StakeholdersContent`
- **Initial State**: The stakeholder list has finished loading without error and the user holds export authorization.

## Action Taken

- **Trigger**: Click the Export Excel (XLSX) button (`export-stakeholders-xlsx`).
- **Inputs**: Current active register filters (`q`, `role`, `status`, `entity_type`, `relationship_owner`, `issue`, `ordering`) and UI language (`fa` or `en`). Pagination parameters (`page`, `page_size`) are stripped so all matching rows are exported.

## Authorization & Permissions

- **Required Permissions**: Active project membership, `view_project`, and dedicated `export_stakeholders`. Organizational observation alone and `export_subcontractors` do not grant access.
- **Additional Sensitive-Column Permission**: `view_sensitive_contacts` adds Phone and Email columns (13 columns total instead of 11). Personal and organization national identifiers (`identity_number`) are never exported for any permission level.
- **Required Roles / Groups**: No fixed group. `export_stakeholders` is least-privilege and must be explicitly assigned to a role or member override.

## Desired Result

- **API Call**: GET `/api/v1/projects/:projectId/stakeholders/export.xlsx` with active filter/ordering query parameters and `Accept-Language`.
- **State Change**: Download a single-sheet `A3-1` XLSX workbook (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`) with `Cache-Control: private, no-store`, formula-safe string cells (`literalize_cell`), RTL/LTR print layout, and a zero-PII audit log record.
- **Navigation**: Stay on `/projects/:projectId/stakeholders`.
- **UI Feedback**: Button disables with loading indicator during download; on success, displays confirmation toast with exported row count and refreshes the list; on `403`, displays access error and invalidates permission queries.

## Outcomes & Guards

- **403 Forbidden**: Missing active membership, `view_project`, or `export_stakeholders`, or unauthorized sensitive `issue` filter without `view_sensitive_contacts`; records a denied audit event without row count and returns JSON error without a file.
- **400 Bad Request**: Invalid or ambiguous repeated query parameter, or explicit PII pattern detected in public export fields or `q`; returns JSON error without echoing sensitive values or generating a file.
- **500 Internal Server Error**: Unexpected workbook generation failure returns structured JSON (`stakeholder_export_failed`) with tracking `export_id` and no partial file.
- **Zero matching rows**: Returns a valid 200 XLSX workbook with metadata, headers, and zero data rows.

## Subsequent Decisions

- [Retry export after adjusting filters or permissions](README.md)
- [Return to the stakeholder list](../README.md)

## Source Evidence

- [apps/web/src/app/routes/project-stakeholders.tsx](../../../../../../../apps/web/src/app/routes/project-stakeholders.tsx)
- [apps/web/src/app/lib/api/central-data.ts](../../../../../../../apps/web/src/app/lib/api/central-data.ts)
- [apps/api/core/projects/stakeholder_views.py](../../../../../../../apps/api/core/projects/stakeholder_views.py)
- [apps/api/core/projects/services/stakeholder_export.py](../../../../../../../apps/api/core/projects/services/stakeholder_export.py)
- [apps/api/core/projects/services/stakeholder_query.py](../../../../../../../apps/api/core/projects/services/stakeholder_query.py)
- [apps/api/core/permissions/constants.py](../../../../../../../apps/api/core/permissions/constants.py)
