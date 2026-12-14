# API Contracts: Activity Execution Locations (`موقعیت اجرای فعالیت`)

**Feature**: `068-activity-execution-locations` | **Date**: 2026-12-14

All endpoints are project-scoped under `/api/v1/projects/{project_pk}/` and enforce server-side authentication, active project membership (or org-scoped system-admin read-only observation for `GET`), and project permission checks (`view_project` for reads, `edit_project` for mutations).

---

## 1. Execution Locations Registry

### 1.1 List Project Execution Locations
- **Endpoint**: `GET /api/v1/projects/{project_pk}/execution-locations/`
- **Permission**: `view_project`
- **Query Parameters**:
  - `active_only` (`true|false`, default `false`): When `true`, returns only nodes where `is_effectively_active=True` (used by the `"ابنیه"` activity form picker).
  - `location_type` (`parcel|phase|block|floor|zone|space|outdoor`, optional): Filter by spatial type.
  - `search` (string, optional): Case-insensitive substring match against `name`, `code`, `grid_axis`, or `full_path`.
  - `parent` (UUID or `root`, optional): Filter by direct parent or root nodes.
- **Response `200 OK`**:
```json
{
  "results": [
    {
      "id": "uuid",
      "project": "uuid",
      "parent": null,
      "code": "P10",
      "name": "قطعه ۱۰",
      "location_type": "parcel",
      "grid_axis": "",
      "elevation": "",
      "description": "",
      "sort_order": 1,
      "is_active": true,
      "is_effectively_active": true,
      "depth": 0,
      "full_path": "قطعه ۱۰",
      "full_code_path": "P10",
      "spatial_breakdown": {
        "parcel": "قطعه ۱۰",
        "block": null,
        "floor": null,
        "zone": null
      },
      "children_count": 1,
      "usage_count": 0,
      "created_at": "2026-12-14T15:00:00Z",
      "updated_at": "2026-12-14T15:00:00Z"
    }
  ],
  "can_manage": true
}
```
> Note: `can_manage` is a UX projection of server-side `edit_project` permission; all mutations re-verify `edit_project` on the server.

### 1.2 Create Execution Location
- **Endpoint**: `POST /api/v1/projects/{project_pk}/execution-locations/`
- **Permission**: `edit_project`
- **Request Body**:
```json
{
  "parent": "uuid-or-null",
  "code": "F02",
  "name": "طبقه دوم",
  "location_type": "floor",
  "grid_axis": "A-C / 1-4",
  "elevation": "+6.40 m",
  "description": "سقف و ستون‌های طبقه دوم",
  "sort_order": 2,
  "is_active": true
}
```
- **Responses**:
  - `201 Created`: Created location object (same shape as item in `results`).
  - `400 Bad Request`: Validation error with stable error code (`location_code_duplicate`, `location_parent_not_in_project`, `location_max_depth_exceeded`, `invalid_location_type`).
  - `403 Forbidden`: Missing `edit_project` permission (including system-admin read-only observers).

### 1.3 Retrieve Execution Location
- **Endpoint**: `GET /api/v1/projects/{project_pk}/execution-locations/{id}/`
- **Permission**: `view_project`
- **Responses**: `200 OK` or `404 Not Found` (including cross-project IDs).

### 1.4 Update Execution Location
- **Endpoint**: `PATCH /api/v1/projects/{project_pk}/execution-locations/{id}/`
- **Permission**: `edit_project`
- **Request Body**: Any subset of `parent`, `code`, `name`, `location_type`, `grid_axis`, `elevation`, `description`, `sort_order`, `is_active`.
- **Responses**:
  - `200 OK`: Updated location object with recalculated `depth`, `full_path`, `is_effectively_active`, and `spatial_breakdown`.
  - `400 Bad Request`: `location_circular_parent`, `location_code_duplicate`, `location_parent_not_in_project`, `location_max_depth_exceeded`.
  - `403 Forbidden` / `404 Not Found`.

### 1.5 Delete Execution Location
- **Endpoint**: `DELETE /api/v1/projects/{project_pk}/execution-locations/{id}/`
- **Permission**: `edit_project`
- **Responses**:
  - `204 No Content`: Soft-deleted when `children_count == 0` and `usage_count == 0`.
  - `409 Conflict`:
    ```json
    {
      "code": "location_has_children",
      "detail": "این موقعیت دارای زیرموقعیت است و قابل حذف نیست؛ ابتدا زیرموقعیت‌ها را حذف کنید یا آن را غیرفعال نمایید."
    }
    ```
    or `code: "location_in_use"` when referenced by one or more activity rows.

---

## 2. Unit Daily Report Activities Contract Extension (`sub_reports`)

### Endpoints Extended
- `GET / POST /api/v1/projects/{project_pk}/units/{unit}/daily-reports/{report_id}/activities/`
- `PATCH /api/v1/projects/{project_pk}/units/{unit}/daily-reports/{report_id}/activities/{row_id}/`
- `POST /api/v1/projects/{project_pk}/units/{unit}/daily-reports/{report_id}/sync/` (offline sync activity upsert payload)

### Added Activity Fields
- **Request (optional)**:
  - `execution_location_ref`: `UUID | null` — ID of an active `ExecutionLocation` belonging to `{project_pk}`.
- **Response (always included)**:
  - `execution_location_ref`: `UUID | null`
  - `execution_location_name`: `string | null` (e.g., `"زون شمالی"`)
  - `execution_location_code`: `string | null` (e.g., `"Z-N"`)
  - `execution_location_path`: `string | null` (e.g., `"قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی"`)
  - `execution_location_grid_axis`: `string | null`
  - `execution_location_elevation`: `string | null`
  - `parcel`, `block`, `floor`, `zone`: automatically populated from `execution_location_ref` when provided, or preserved as-is for legacy rows (`execution_location_ref == null`).

### Activity Validation Error Codes
- `location_not_in_project_scope`: `execution_location_ref` does not exist in `report.project_id` or is deleted.
- `location_inactive`: `execution_location_ref` (or one of its ancestors) is inactive when creating a row or changing a row's location.
