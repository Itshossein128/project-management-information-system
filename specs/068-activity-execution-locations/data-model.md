# Phase 1 Data Model: Activity Execution Locations (`موقعیت اجرای فعالیت`)

**Feature**: `068-activity-execution-locations` | **Date**: 2026-12-14

## 1. New Entity: `ExecutionLocation` (`projects` app)

**Table name**: `project_execution_locations`
**Base class**: `AuditSoftDeleteModel` (UUID primary key, `created_at`, `updated_at`, `created_by`, `updated_by`, `is_deleted`, `deleted_at`)

| Field | Type | Constraints / Defaults | Description |
|-------|------|------------------------|-------------|
| `id` | `UUIDField` | PK, auto-generated | Unique identifier |
| `project` | `ForeignKey(projects.Project)` | `on_delete=CASCADE`, indexed, `related_name='execution_locations'` | Owning project (tenant/project isolation boundary) |
| `parent` | `ForeignKey('self')` | `null=True`, `blank=True`, `on_delete=PROTECT`, `related_name='children'` | Parent location in LBS tree (`None` for root) |
| `code` | `CharField(max_length=50)` | Required, trimmed, case-insensitively unique per `(project, Lower(code))` where `is_deleted=False` and `is_active=True` | Standardized code (e.g., `P10`, `B32`, `F02`, `Z-N`) |
| `name` | `CharField(max_length=160)` | Required, trimmed | Human-readable name (e.g., `بلوک ۳۲`, `طبقه دوم`) |
| `location_type` | `CharField(max_length=24)` | Required, `ExecutionLocationType` choices | Spatial tier category |
| `grid_axis` | `CharField(max_length=80)` | `blank=True`, `default=''` | Optional structural grid / axis reference (`A–C / 1–4`) |
| `elevation` | `CharField(max_length=40)` | `blank=True`, `default=''` | Optional vertical elevation (`+6.40 m`) |
| `description` | `TextField` | `blank=True`, `default=''` | Optional site/location notes |
| `sort_order` | `PositiveIntegerField` | `default=0` | Sibling display ordering |
| `is_active` | `BooleanField` | `default=True` | Active flag; inactive nodes hidden from new selections |

### `ExecutionLocationType` Choices

| Code | Persian Label | English Label | Suggested Child Type | Spatial Mapping Slot |
|------|---------------|---------------|----------------------|----------------------|
| `parcel` | قطعه / سایت | Parcel / Site | `block` | `parcel` |
| `phase` | فاز / جبهه کاری | Phase / Work Front | `block` | `parcel` |
| `block` | بلوک / ساختمان | Block / Building | `floor` | `block` |
| `floor` | طبقه / تراز | Floor / Level | `zone` | `floor` |
| `zone` | زون / بخش | Zone / Wing | `space` | `zone` |
| `space` | فضا / واحد / اتاق | Space / Unit / Room | `space` | `zone` |
| `outdoor` | محوطه / عمومی | Outdoor / General Area | `zone` | `zone` |

### Database Constraints & Indexes

- `UniqueConstraint(Lower('code'), 'project', condition=Q(is_deleted=False, is_active=True), name='uniq_exec_location_project_active_code')`
- `Index(fields=['project', 'parent', 'sort_order'], name='idx_exec_loc_proj_parent_sort')`
- `Index(fields=['project', 'is_active', 'is_deleted'], name='idx_exec_loc_proj_active')`

### Validation & Invariants

1. **Project Scope & Active Parent**: If `parent` is provided, `parent.project_id` MUST equal `project_id` and `parent.is_deleted` MUST be `False`. For new locations or parent reassignments, the target parent MUST also have `is_effectively_active=True` (`location_parent_inactive`); ordinary maintenance of an existing node in an already-inactive branch is allowed when `parent` is unchanged.
2. **No Cycles**: `parent` MUST NOT be `self` or any descendant of `self` (error code: `location_circular_parent`).
3. **Max Depth (6 levels)**: Root nodes have `depth = 0`; maximum allowed depth is `5` (6 total levels). Attempting to place a node at `depth >= 6` (including via reparenting a subtree whose descendants would exceed depth 5) MUST be rejected (error code: `location_max_depth_exceeded`).
4. **Unique Active Code (FR-006)**: `code` (case-insensitively trimmed) MUST be unique among active (`is_active=True, is_deleted=False`) locations of the same project (error code: `location_code_duplicate`). Deactivating a location frees its code for a replacement active location while preserving historical records; reactivating a retired location is rejected if another active location in the same project currently holds that code.
5. **Protected Deletion**: Soft-deleting a location MUST be rejected with `409 Conflict` if:
   - Any non-deleted child location exists (`location_has_children`), OR
   - Any non-deleted `DisciplineSubReportActivity` references it (`location_in_use`).
6. **Derived Attributes (Computed via Service)**:
   - `depth`: `int` (`0..5`)
   - `full_path`: `' › '.join(node.name for node in ancestor_chain)`
   - `full_code_path`: `' / '.join(node.code for node in ancestor_chain)`
   - `is_effectively_active`: `all(n.is_active and not n.is_deleted for n in ancestor_chain)`
   - `children_count`: count of direct non-deleted children
   - `usage_count`: count of non-deleted `DisciplineSubReportActivity` rows referencing this node

---

## 2. Extended Entity: `DisciplineSubReportActivity` (`sub_reports` app)

**Table name**: `discipline_sub_report_activities` (existing)

### Added Field

| Field | Type | Constraints / Defaults | Description |
|-------|------|------------------------|-------------|
| `execution_location_ref` | `ForeignKey('projects.ExecutionLocation')` | `null=True`, `blank=True`, `on_delete=models.PROTECT`, `related_name='sub_report_activities'` | Direct reference to a project Execution Location |

### Spatial Synchronization Rule (`derive_spatial_fields`)

When `execution_location_ref` is set on a `DisciplineSubReportActivity` (during create, update, or offline sync):
1. Walk `ancestor_chain = [root, ..., location]`.
2. Collect values by spatial slot:
   - `parcel`: names of nodes with `location_type in ('parcel', 'phase')` joined by `' / '` (truncated to 60 chars)
   - `block`: names of nodes with `location_type == 'block'` joined by `' / '` (truncated to 60 chars)
   - `floor`: names of nodes with `location_type == 'floor'` joined by `' / '` (truncated to 60 chars)
   - `zone`: names of nodes with `location_type in ('zone', 'space', 'outdoor')` joined by `' / '` (truncated to 60 chars)
3. Write derived `parcel`, `block`, `floor`, `zone` onto the `DisciplineSubReportActivity` row (using `None` for empty slots).
4. If `execution_location_ref` is `None` (legacy row or other units not yet using the picker), existing `parcel`, `block`, `floor`, `zone` values remain untouched.

### Validation Rules on `DisciplineSubReportActivity`

- If `execution_location_ref` is provided:
  - Must belong to `report.project_id` and `is_deleted=False` → else `400` with code `location_not_in_project_scope`.
  - On create, or when changing `execution_location_ref` to a different ID on update, the target location MUST have `is_effectively_active=True` → else `400` with code `location_inactive`.
  - When updating other fields on an existing row whose `execution_location_ref` was later deactivated, keeping the same `execution_location_ref` is allowed so historical rows remain editable.

---

## 3. State Lifecycle Diagram

```text
[Active] <──(PATCH is_active=true / POST activate)──> [Inactive]
   │                                                      │
   └──(DELETE when children_count==0 && usage_count==0)───┴──> [Soft-Deleted]
```

- **Active** (and all ancestors active): Visible in management tree and selectable in `"ابنیه"` activity picker.
- **Inactive** (or has an inactive ancestor): Visible in management tree (with inactive badge/filter), hidden from new activity selections, preserved on all existing historical activity rows.
- **Soft-Deleted**: Only permitted when unused and childless; permanently excluded from active queries and code uniqueness constraints.
