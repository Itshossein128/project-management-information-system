# Phase 0 Research: Activity Execution Locations (`موقعیت اجرای فعالیت`)

**Feature**: `068-activity-execution-locations` | **Date**: 2026-12-14

## 1. Construction Management Spatial Standards (LBS / LBMS / ISO 12006-2 / IFC)

- **Decision**: Model execution locations as a project-scoped hierarchical **Location Breakdown Structure (LBS)** supporting up to 6 nesting levels with 7 standard spatial types (`parcel`, `phase`, `block`, `floor`, `zone`, `space`, `outdoor`), unique project-scoped `code`, `name`, optional `grid_axis` (`محور / آکس`), optional `elevation` (`تراز ارتفاعی`), optional `description`, `sort_order`, and `is_active`.
- **Rationale**:
  - Aligns directly with **ISO 12006-2**, **IFC Spatial Structure (ISO 16739: `IfcSite → IfcBuilding → IfcBuildingStorey → IfcZone / IfcSpace`)**, **Location-Based Management Systems (LBMS)**, **Procore Locations**, and **Autodesk Construction Cloud (ACC) LBS**.
  - Matches Iranian construction daily reporting practice (e.g., Shiraz File 1 / File 4 columns `قطعه / بلوک / طبقه / موقعیت (زون)` plus structural `آکس` and `تراز ارتفاعی`).
  - Allowing selection at any hierarchy level (not only leaf nodes) reflects real site operations where civil works like excavation or foundation pouring span a whole block or floor, while masonry/finishing occur in specific zones or units.
- **Alternatives considered**:
  - *Flat list of locations*: Rejected because multi-block, multi-story projects quickly become unmanageable without parent-child rollups and breadcrumb paths.
  - *Four separate flat lookup tables (Parcels, Blocks, Floors, Zones)*: Rejected because floors/zones differ per block and rigid 4-table structures break on infrastructure, outdoor, or 5–6 level projects (e.g., Parcel → Phase → Block → Floor → Zone → Unit).
  - *Reusing `procurement.Block` directly*: Rejected because `procurement.Block` is a cost-center/virtual-warehouse entity (`WORKSHOP` system block, `budget`, `block_kind`) with a 1-level schema; conflating accounting warehouses with physical construction spatial trees would violate separation of concerns.

## 2. Backend App Placement & Authorization Boundary

- **Decision**: Place the `ExecutionLocation` model, service, serializer, and viewset inside `apps/api/core/projects/` and mount endpoints at `/api/v1/projects/<uuid:project_pk>/execution-locations/`. Enforce permissions via `ProjectScopedViewSet` with `view_permission = 'view_project'` and `edit_permission = 'edit_project'`.
- **Rationale**:
  - `sub_reports` already holds ForeignKeys to `projects.Activity` and `projects.Stakeholder`. Placing `ExecutionLocation` in `projects` avoids circular app dependencies and enables future adoption by `field_reports`, `concrete_operations`, and other specialty units without moving tables later.
  - `ProjectScopedViewSet` enforces Constitution Principle I (`IsAuthenticated`, active project membership or org-scoped system-admin read-only observation, project-scoped queryset filtering, and server-side permission checks).
  - Reusing `view_project` (read) and `edit_project` (write) matches `StakeholderViewSet` and `ProjectPositionViewSet`, avoids altering existing role permission matrices unexpectedly, and guarantees read-only viewers and system-admin observers cannot mutate locations.
- **Alternatives considered**:
  - *New standalone Django app (`locations`)*: Rejected under Constitution Principle V (Minimal Coherent Changes); a single cohesive model + viewset fits cleanly inside `projects`.
  - *Placing model inside `sub_reports`*: Rejected because execution locations are project-wide spatial master data, not owned solely by discipline sub-reports.

## 3. Synchronization with `DisciplineSubReportActivity` & Downstream Surfaces

- **Decision**: Add nullable `execution_location_ref = ForeignKey('projects.ExecutionLocation', on_delete=models.PROTECT, null=True, blank=True, related_name='sub_report_activities')` to `DisciplineSubReportActivity`. On save/validation (both REST endpoints and `offline_sync.py`), when `execution_location_ref` is provided, automatically derive and populate `parcel`, `block`, `floor`, and `zone` from the location's ancestor chain.
- **Rationale**:
  - Preserves 100% compatibility with existing downstream surfaces (`shiraz_subreport_excel.py`, `sub_reports/pdf.py`, `daily_report_aggregation.py`, and activity list columns) without rewriting export templates (Constitution Principle II).
  - Keeps legacy rows (`execution_location_ref=None`) completely intact and readable with zero data loss or forced migration.
  - `on_delete=models.PROTECT` reinforces referential integrity at the database layer in addition to API-level `409 Conflict` guards.
- **Alternatives considered**:
  - *Removing `parcel`, `block`, `floor`, `zone` columns*: Rejected because it would break legacy historical data, Excel/PDF exports, and other specialty units (`electrical`, `mechanical`) that still use those columns.
  - *Computing `parcel/block/floor/zone` only at read time*: Rejected because Excel/PDF exporters and daily report aggregations read those fields directly, and persisting synchronized values snapshots the spatial hierarchy onto historical reports.

## 4. Parent Deactivation & Effective Active State

- **Decision**: Compute `is_effectively_active` across the ancestor chain (`node.is_active` and all ancestors `is_active=True` and `is_deleted=False`). Expose `is_effectively_active` in API responses and filter `?active_only=true` by effective active status.
- **Rationale**:
  - Satisfies FR-012 (deactivating a parent block prevents selecting its child floors/zones for new activities) without destructively mutating every descendant's own `is_active` flag, so reactivating the parent restores the subtree cleanly.
  - With a maximum depth of 6 and typical project size of 50–500 nodes, in-memory ancestor resolution for a single project's queryset executes in a single DB query (`O(N)` in Python, < 5ms).
- **Alternatives considered**:
  - *Cascading `is_active=False` updates to all descendants*: Rejected because reactivating a parent would lose knowledge of which child zones were intentionally deactivated earlier.

## 5. Frontend UI Patterns & Reuse

- **Decision**:
  - Add `"موقعیت اجرای فعالیت"` (`nav.projectExecutionLocations`) to `apps/web/src/config/project-navigation.config.ts` under `nav.projectField` (`کارگاه`) and update `activePathExclude` to include `execution-locations`.
  - Build a dedicated management page `apps/web/src/app/routes/project-execution-locations.tsx` using existing UI primitives (`Card`, `Button`, `Input`, `Select`, `Modal`, `ToggleSwitch`, `Field`).
  - Build a reusable searchable picker `apps/web/src/components/form/ExecutionLocationSelect.tsx` (following Constitution Principle VII: keyboard-accessible, searchable, bilingual RTL/LTR) and integrate it into `apps/web/src/components/department/section-activities.tsx` when `unit === "buildings"` under the **"موقعیت مکانی و توضیحات"** section.
  - Reuse React Query (`queryKeys.executionLocations(projectId)`) so the location list is cached and available for offline-tolerant `"ابنیه"` activity entry.
- **Rationale**:
  - Minimizes new dependencies and adheres strictly to existing design system, i18n (`fa.json` / `en.json`), and offline-sync architecture.
- **Alternatives considered**:
  - *Four cascading dropdowns (Parcel → Block → Floor → Zone) on the `"ابنیه"` form*: Rejected because projects may skip levels (e.g., Block → Floor without Parcel) or go deeper (Space/Unit), and a single searchable hierarchical combobox lets field engineers find any location in < 10 seconds by typing a code, block number, floor, or axis.
