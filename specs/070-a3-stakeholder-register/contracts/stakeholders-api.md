# API Contracts: A.3 — Project Stakeholder Register

**Feature**: `070-a3-stakeholder-register`  
**Base Path**: `/api/v1/projects/<uuid:project_pk>/`  
**Error Envelope**: `{"error": {"code": "<machine_code>", "message": "<localized_message>", "details": {...}}}`

---

## 1. Endpoints Overview

| Method & Path | Permission | Purpose |
|---|---|---|
| `GET stakeholders/` | `view_project` (or scoped org observation) | Filtered, sorted, optionally paginated stakeholder register |
| `POST stakeholders/` | Active member + `edit_project` | Create stakeholder (D06 dedup, validation, optional `deleted_history_notice`) |
| `GET stakeholders/{id}/` | `view_project` (or scoped org observation) | Single non-deleted stakeholder detail (project-scoped; `404` otherwise) |
| `PATCH stakeholders/{id}/` | Active member + `edit_project` (+ `view_sensitive_contacts` for sensitive fields / `entity_type` change) | Atomic partial update with D06 dedup & sensitive-field guard |
| `DELETE stakeholders/{id}/` | Active member + `edit_project` | Soft delete (`204 No Content`) |
| `POST stakeholders/{id}/restore/` | Active member + `edit_project` + `view_deleted_stakeholders` | Explicit locked restore of same-project soft-deleted row |
| `GET stakeholders/matrix/` | `view_project` (or scoped org observation) | Filtered 5×5 influence-interest matrix (`R05`) + `incomplete_count` + `total_count` |
| `GET stakeholders/analytics/` | `view_project` (or scoped org observation) | Integrated analytical summary (`R02` role/status, `R03` contact coverage for `S` only, `R04` active completeness) |
| `GET stakeholders/export.xlsx` | Active member + `view_project` + `export_stakeholders` | Confidential `A3-1` XLSX workbook (`R01`, 11 or 13 columns) |
| `GET/POST communication-plans/` & `PATCH communication-plans/{id}/` | `view_project` / `edit_project` | Project-scoped communication plans with active same-project stakeholder link validation |

All stakeholder read & export responses returning potentially sensitive views set `Cache-Control: private, no-store`.

---

## 2. Shared Query Parameters (`GET stakeholders/`, `matrix/`, `analytics/`, `export.xlsx`)

| Param | Type & Allowed Values | Validation / Auth |
|---|---|---|
| `q` | String ≤ 200 chars | Normalized Persian/English partial match on `name` OR `organization_name` (never phone/email/ID). >200 chars -> `400 query_too_long`. On `export.xlsx`, email/phone/valid-ID patterns in `q` -> `400 sensitive_query_not_allowed`. |
| `role` | Canonical role code, known alias, existing legacy role, or `__empty__` | Matched via `normalized_role` (or `role=''` for `__empty__`). >120 chars -> `400 invalid_role_filter`. |
| `status` | `""` (all non-deleted), `active`, `inactive` | Other value -> `400 invalid_status_filter`. |
| `entity_type` | `""`, `person`, `organization` | Other value -> `400 invalid_entity_type_filter`. |
| `relationship_owner` | `""`, valid `UUID`, or `unassigned` | Invalid UUID -> `400 invalid_relationship_owner_filter`. |
| `issue` | `""`, `missing_role`, `missing_owner`, `missing_scores`, `missing_need`, `no_contact`, `invalid_contact` | `no_contact` / `invalid_contact` without `view_sensitive_contacts` -> **`403 permission_denied`**. Unknown value -> `400 invalid_issue_filter`. |
| `ordering` | `name` (default), `-name`, `role`, `-role`, `status`, `-status` | Tie-broken by `(normalized_name, id)`. Unknown value -> `400 invalid_ordering`. |
| `page` *(list only)* | Positive integer ≥ 1 (optional) | Omitted -> unpaginated full list (`results`, `count`). Invalid (`0`, `-1`, `abc`) -> `400 invalid_pagination`. Ignored on `matrix/`, `analytics/`, `export.xlsx`. |
| `page_size` *(list only)* | Integer `1..100` (default `50` when `page` set) | Out of range / non-integer -> `400 invalid_pagination`. Ignored on `matrix/`, `analytics/`, `export.xlsx`. |
| Repeated params | Any single-value param supplied >1 time (e.g., `?status=active&status=inactive`) | Rejected with `400 ambiguous_query_parameter`. |

---

## 3. Representation Contracts

### 3.1 Stakeholder Item (`GET /stakeholders/`, `GET /stakeholders/{id}/`, `POST`, `PATCH`, `restore`)

```json
{
  "id": "uuid",
  "name": "کیان",
  "organization_name": "سازه شرق",
  "entity_type": "person",
  "identity_number": "1234567891",
  "role": "contractor",
  "email": "k1@example.com",
  "phone": "+12025550101",
  "influence": 5,
  "interest": 4,
  "communication_need": "گزارش روزانه",
  "relationship_owner": "user-uuid-or-null",
  "relationship_owner_name": "نام مسئول",
  "relationship_owner_active": true,
  "status": "active",
  "contacts_redacted": false,
  "quality_issues": [],
  "created_at": "2026-12-30T10:00:00Z"
}
```
- Without `view_sensitive_contacts`: `email: null`, `phone: null`, `identity_number: null`, `contacts_redacted: true`, and `quality_issues` contains ONLY non-sensitive codes (`missing_role`, `missing_owner`, `missing_scores`, `missing_need`).
- `POST` (`201`) additionally includes `deleted_history_notice` (`null` unless user has `view_deleted_stakeholders` AND matching soft-deleted records exist; `records` entries contain ONLY `{id, name, role, deleted_at}`).

### 3.2 List Response (`GET /stakeholders/`)
- Without `page`: `{"results": [...], "count": 5}`
- With `page`: `{"results": [...], "count": 5, "page": 2, "page_size": 1}`

### 3.3 Matrix Response (`GET /stakeholders/matrix/`)
```json
{
  "cells": [
    {
      "influence": 5,
      "interest": 4,
      "stakeholders": [{"id": "uuid", "name": "کیان"}]
    }
  ],
  "total_count": 5,
  "complete_count": 3,
  "incomplete_count": 2
}
```
- Zero contact or identity fields in `cells`.
- Invariant: `sum(len(c.stakeholders) for c in cells) == complete_count` and `complete_count + incomplete_count == total_count`.

### 3.4 Analytics Response (`GET /stakeholders/analytics/`)
```json
{
  "total_count": 5,
  "active_count": 4,
  "inactive_count": 1,
  "role_status_distribution": [
    {"role": "contractor", "normalized_role": "contractor", "active": 2, "inactive": 0, "total": 2},
    {"role": "consultant", "normalized_role": "consultant", "active": 1, "inactive": 1, "total": 2},
    {"role": "owner", "normalized_role": "owner", "active": 1, "inactive": 0, "total": 1}
  ],
  "ownership_and_assessment": {
    "active_total": 4,
    "missing_owner_count": 1,
    "missing_need_count": 2,
    "missing_role_count": 0,
    "missing_scores_count": 2,
    "public_deficient_count": 2,
    "deficient_count": 2
  },
  "contact_coverage": {
    "active_total": 4,
    "with_valid_contact": 3,
    "coverage_pct": 75.0,
    "phone_only": 1,
    "email_only": 1,
    "both": 1,
    "neither": 1,
    "invalid_contact_count": 0
  }
}
```
- Without `view_sensitive_contacts`:
  - `contact_coverage` is **omitted** (or `null` — we omit the key completely so restricted clients never receive any contact metrics!).
  - `ownership_and_assessment.deficient_count` equals `public_deficient_count` (NEVER includes `no_contact` or `invalid_contact`!).
- When `active_total == 0`: `contact_coverage.coverage_pct` is `null` (displayed as "قابل محاسبه نیست" / "Not calculable").

---

## 4. Write Validation & Error Codes

| HTTP | `error.code` | Trigger |
|---|---|---|
| `400` | `server_controlled_field` | Payload contains `id`, `project`, `project_id`, `is_deleted`, `deleted_at`, `contacts_redacted`, or `normalized_*` |
| `400` | `invalid_phone` | New or modified `phone` fails Iranian/international + extension validation |
| `400` | `invalid_email` | New or modified `email` fails single-address email validation |
| `400` | `invalid_relationship_owner` | New or changed `relationship_owner` is not an active `ProjectMember` of `project_pk` |
| `400` | `entity_type_required_for_identity` | Non-empty `identity_number` with empty `entity_type` |
| `400` | `invalid_national_id` / `invalid_organization_national_id` | Invalid 10-digit / 11-digit check-digit or repeated digits |
| `400` | `project_scope_mismatch` / `inactive_or_deleted_stakeholder` | CommunicationPlan `stakeholder` belongs to another project, is soft-deleted, or is inactive |
| `403` | `permission_denied` | Missing project permission, unauthorized sensitive field (`phone`, `email`, `identity_number`, changed `entity_type`) on `PATCH` without `S`, sensitive `issue` filter without `S`, restore without `W+H`, or export without active member + `R + X` |
| `404` | `not_found` | Stakeholder not in `project_pk` or already deleted (or already active on `/restore/`) |
| `409` | `stakeholder_duplicate_identity` | Hard D06 active identity conflict (`can_continue: false`) |
| `409` | `stakeholder_possible_duplicate` | Confirmable D06 name+contact match (`can_continue: true`, neutral without `S`) |

---

## 5. XLSX Export Contract (`GET /stakeholders/export.xlsx`, Format `A3-1`)

- **Content-Type**: `application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`
- **Content-Disposition**: `attachment; filename="stakeholders-{safe_project_code}-{YYYYMMDDTHHMMSSZ}.xlsx"`
- **Cache-Control**: `private, no-store`
- **Metadata Headers**: `X-Stakeholder-Export-Id`, `X-Stakeholder-Export-Count`, `X-Stakeholder-Export-Timestamp`
- **Sheet**: Single visible sheet (`ذی‌نفعان` for `fa` with RTL, `Stakeholders` for `en` with LTR), frozen pane `A5`, auto-filter `A4:<last_col><last_row>`, print A4 landscape fit-to-1-page-wide repeating rows `1:4`.
- **Rows 1–3**:
  - Row 1: Title | Version `A3-1` | Project Name & Code
  - Row 2: Extraction Time (UTC + Local offset) | Export ID | Data Row Count
  - Row 3: Effective Filters | Ordering | Confidentiality Level (`عمومی` / `دارای تماس` or `Public` / `With contacts`)
- **Row 4 Headers & Columns**:
  - Restricted (`X` without `S`, **11 columns**): `#`, `Stakeholder ID`, `Name`, `Organization`, `Entity Type`, `Role`, `Status`, `Relationship Owner`, `Influence`, `Interest`, `Assessment Status`
  - Authorized (`X` + `S`, **13 columns**): columns 1–11 + `Phone` (text `@`), `Email` (text `@`)
- **Prohibited Everywhere**: `identity_number`, `communication_need`, `normalized_*`, soft-deleted rows, duplicate-match details, hidden sheets/columns, comments, hyperlinks, macros, executable formulas (`cell.data_type == 'f'`).
- **Errors**: `400` (`sensitive_query_not_allowed`, `sensitive_data_in_public_field`, invalid filter), `403` (`permission_denied`), `500` (`stakeholder_export_failed` with `export_id`) — always JSON, never a partial `.xlsx` file.
