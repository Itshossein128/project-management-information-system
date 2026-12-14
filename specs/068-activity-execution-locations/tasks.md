---
description: "Actionable, dependency-ordered task list for Activity Execution Locations (موقعیت اجرای فعالیت)"
---

# Tasks: Activity Execution Locations (`موقعیت اجرای فعالیت`)

**Input**: Design documents from `/specs/068-activity-execution-locations/`
**Prerequisites**: `plan.md`, `spec.md`, `research.md`, `data-model.md`, `contracts/execution-locations-api.md`, `quickstart.md`

**Tests**: Included per project Constitution Principle VI (Evidence-Based Verification) and Quality Gates.

**Organization**: Tasks are grouped by user story to enable independent implementation and testing of each story.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies)
- **[Story]**: Which user story this task belongs to (`[US1]`, `[US2]`, `[US3]`, `[US4]`)
- Exact repository-relative file paths are included in every task description

---

## Phase 1: Setup (Shared Infrastructure & Routing)

**Purpose**: Wire shared frontend constants, query keys, and bilingual localization scaffolding needed across stories.

- [X] T001 [P] Add `ROUTES.PROJECT_EXECUTION_LOCATIONS = "routes/project-execution-locations.tsx"` and `PATHS.PROJECT_EXECUTION_LOCATIONS = "execution-locations"` in `apps/web/src/app/routeVars.ts`
- [X] T002 [P] Register project route `${PATHS.PROJECT}/:projectId/${PATHS.PROJECT_EXECUTION_LOCATIONS}` in `apps/web/src/app/routes/business-setup.routes.ts`
- [X] T003 [P] Add `executionLocations` React Query key factory entries (`all`, `list`, `active`) in `apps/web/src/app/lib/react-query-keys.ts`
- [X] T004 [P] Add Persian (`fa`) translations for `nav.projectExecutionLocations` (`"موقعیت اجرای فعالیت"`), location types (`parcel`, `phase`, `block`, `floor`, `zone`, `space`, `outdoor`), management page labels, `"موقعیت مکانی و توضیحات"` picker labels, empty states, and error codes (`location_code_duplicate`, `location_circular_parent`, `location_max_depth_exceeded`, `location_has_children`, `location_in_use`, `location_not_in_project_scope`, `location_inactive`) in `apps/web/src/app/locales/fa.json`
- [X] T005 [P] Add matching English (`en`) translations for `nav.projectExecutionLocations` (`"Activity Locations"`), location types, management page labels, `"Location & Notes"` picker labels, empty states, and error codes in `apps/web/src/app/locales/en.json`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core `ExecutionLocation` database model, migration, and tree/derivation service required by all user stories.

**⚠️ CRITICAL**: No user story work can begin until this phase is complete.

- [X] T006 Create `ExecutionLocationType` (`parcel`, `phase`, `block`, `floor`, `zone`, `space`, `outdoor`) and `ExecutionLocation(AuditSoftDeleteModel)` (`db_table='project_execution_locations'`, `project` FK `CASCADE`, `parent` self-FK `null=True, blank=True, on_delete=PROTECT`, `code` `CharField(max_length=50)`, `name` `CharField(max_length=160)`, `location_type` `CharField(max_length=24)`, `grid_axis` `CharField(max_length=80, blank=True, default='')`, `elevation` `CharField(max_length=40, blank=True, default='')`, `description` `TextField(blank=True, default='')`, `sort_order` `PositiveIntegerField(default=0)`, `is_active` `BooleanField(default=True)`, partial unique constraint `uniq_exec_location_project_code` on `(project, code)` where `is_deleted=False`, and composite indexes) in `apps/api/core/projects/location_models.py`
- [X] T007 Re-export `ExecutionLocation` and `ExecutionLocationType` in `apps/api/core/projects/models.py`
- [X] T008 Generate and verify Django migration for `project_execution_locations` in `apps/api/core/projects/migrations/`
- [X] T009 Implement single-query tree assembly and spatial helpers (`build_location_tree_metadata`, `get_ancestor_chain`, `compute_full_path`, `compute_full_code_path`, `is_effectively_active`, `would_create_cycle`, `compute_subtree_max_depth`, `derive_spatial_fields` mapping `parcel`/`phase`→`parcel`, `block`→`block`, `floor`→`floor`, `zone`/`space`/`outdoor`→`zone` truncated to 60 chars, and `MAX_LOCATION_DEPTH = 5` for 6 total levels) in `apps/api/core/projects/location_services.py`

**Checkpoint**: Foundation ready — `ExecutionLocation` schema and LBS tree/spatial derivation engine are in place.

---

## Phase 3: User Story 1 - Define and Manage Project Activity Execution Locations (Priority: P1) 🎯 MVP

**Goal**: Project administrators can open `"کارگاه › موقعیت اجرای فعالیت"`, build and manage a multi-level project Location Breakdown Structure (LBS) with codes, spatial types, grid/axis, elevation, and active/inactive lifecycle, with strict server-enforced project isolation and permissions.

**Independent Test**: Navigate to `"کارگاه"` → `"موقعیت اجرای فعالیت"`, create Parcel → Block → Floor → Zone with code, axis, and elevation, edit and deactivate a node, confirm unauthorized users get `403` on mutations and deleting a parent/in-use node returns `409`, and verify persistence across reload in both Persian and English.

### Implementation for User Story 1

- [X] T010 [US1] Implement `ExecutionLocationSerializer` with validation for trimmed required `code`/`name`, project-scoped `parent` (`location_parent_not_in_project`), circular parent guard (`location_circular_parent`), max depth 6 guard including reparented subtrees (`location_max_depth_exceeded`), active code uniqueness per project (`location_code_duplicate`), and read-only computed fields (`depth`, `full_path`, `full_code_path`, `is_effectively_active`, `spatial_breakdown`, `children_count`, `usage_count`) in `apps/api/core/projects/location_serializers.py`
- [X] T011 [US1] Implement `ExecutionLocationViewSet(ProjectScopedViewSet)` (`view_permission='view_project'`, `edit_permission='edit_project'`, list response `{results, can_manage}`, filters `active_only`, `location_type`, `search`, `parent`, and soft-delete guard returning `409 Conflict` with `location_has_children` or `location_in_use`) in `apps/api/core/projects/location_views.py`
- [X] T012 [US1] Mount `<uuid:project_pk>/execution-locations/` and `<uuid:project_pk>/execution-locations/<uuid:pk>/` in `apps/api/core/projects/urls.py`
- [X] T013 [P] [US1] Write backend pytest suite covering CRUD, 6-level depth enforcement, circular-parent rejection, project-scoped code uniqueness, parent deactivation cascading `is_effectively_active`, `active_only=true` filtering, cross-project IDOR denial, `view_project` vs `edit_project` & system-admin read-only observation permissions, and `409` delete guards in `apps/api/core/projects/tests/test_execution_locations.py`
- [X] T014 [P] [US1] Create typed API client (`listExecutionLocations`, `createExecutionLocation`, `updateExecutionLocation`, `deleteExecutionLocation`, `ExecutionLocation`, `ExecutionLocationType`, `ExecutionLocationPayload`) in `apps/web/src/app/lib/api/execution-locations.ts`
- [X] T015 [US1] Create React Query hooks (`useExecutionLocationsQuery`, `useActiveExecutionLocationsQuery`, `useCreateExecutionLocation`, `useUpdateExecutionLocation`, `useDeleteExecutionLocation`) in `apps/web/src/app/hooks/queries/use-execution-locations.ts` and export from `apps/web/src/app/hooks/queries/index.ts`
- [X] T016 [US1] Add `"موقعیت اجرای فعالیت"` (`labelI18nKey: "nav.projectExecutionLocations"`, `path: "${base}/${PATHS.PROJECT_EXECUTION_LOCATIONS}"`) under `nav.projectField` (`"کارگاه"`) and add `execution-locations` to `activePathExclude` regex in `apps/web/src/config/project-navigation.config.ts`
- [X] T017 [US1] Build the Activity Execution Locations management page (hierarchical tree display with indentation, code/type/axis/elevation badges, full path display, create/edit modal with parent selector and validation error handling, active/inactive toggle, protected delete confirmation modal, and read-only mode when `!can_manage`) in `apps/web/src/app/routes/project-execution-locations.tsx`

**Checkpoint**: User Story 1 is fully functional and independently testable (MVP complete).

---

## Phase 4: User Story 2 - Select Defined Locations in the "ابنیه" (Buildings) Activity Form (Priority: P1)

**Goal**: Civil/Buildings engineers on the `"ابنیه"` page select a defined project execution location (at any hierarchy level) in the **"موقعیت مکانی و توضیحات"** section instead of typing free-text parcel/block/floor/zone, with automatic spatial breakdown synchronization and full offline-sync support.

**Independent Test**: Define locations in `"موقعیت اجرای فعالیت"`, open `"ابنیه"`, add an activity row by searching and selecting a defined location in `"موقعیت مکانی و توضیحات"`, save, verify the full location path and derived parcel/block/floor/zone render in the table, and reopen for edit to confirm pre-selection.

### Implementation for User Story 2

- [X] T018 [US2] Add nullable `execution_location_ref = models.ForeignKey('projects.ExecutionLocation', on_delete=models.PROTECT, null=True, blank=True, related_name='sub_report_activities')` to `DisciplineSubReportActivity` in `apps/api/core/sub_reports/models.py`
- [X] T019 [US2] Generate and verify Django migration for `DisciplineSubReportActivity.execution_location_ref` in `apps/api/core/sub_reports/migrations/`
- [X] T020 [US2] Update `DisciplineSubReportActivitySerializer` (and unit activity serializers) to accept `execution_location_ref`, validate project scope (`location_not_in_project_scope`) and effective active status on create/change (`location_inactive`), automatically populate `parcel`, `block`, `floor`, `zone` via `derive_spatial_fields`, and expose read-only `execution_location_name`, `execution_location_code`, `execution_location_path`, `execution_location_grid_axis`, `execution_location_elevation` in `apps/api/core/sub_reports/serializers.py`
- [X] T021 [US2] Update offline activity upsert handler to accept `execution_location_ref`, apply the same project-scope/active validation and `derive_spatial_fields` synchronization, and include `execution_location_*` in synced responses in `apps/api/core/sub_reports/services/offline_sync.py`
- [X] T022 [P] [US2] Extend `UnitActivityRow` and `UnitActivityPayload` TypeScript types with `execution_location_ref` and read-only `execution_location_*` fields in `apps/web/src/app/lib/api/unit-reports.ts`
- [X] T023 [P] [US2] Build reusable keyboard-accessible searchable combobox `ExecutionLocationSelect` (displays full breadcrumb path, code badge, location type badge, optional axis/elevation metadata, searches across name/code/path/axis, shows localized empty state with link to `"کارگاه › موقعیت اجرای فعالیت"` when no locations exist, RTL/LTR compliant) in `apps/web/src/components/form/ExecutionLocationSelect.tsx` and export from `apps/web/src/components/form/index.ts`
- [X] T024 [US2] Integrate `ExecutionLocationSelect` into `apps/web/src/components/department/section-activities.tsx` for `unit === "buildings"`: present the combined **"موقعیت مکانی و توضیحات"** section with `ExecutionLocationSelect` bound to `execution_location_ref`, compact read-only preview of derived spatial breakdown (`قطعه / بلوک / طبقه / زون` + axis/elevation), retained `notes` textarea, updated activity table location column showing `execution_location_path` (with legacy fallback), location filter dropdown, and edit-mode pre-selection
- [X] T025 [US2] Write backend pytest suite verifying `"buildings"` activity creation/update with `execution_location_ref` (at root, intermediate, and leaf levels), automatic `parcel/block/floor/zone` derivation, cross-project rejection (`location_not_in_project_scope`), inactive location rejection (`location_inactive`), and offline sync upsert parity in `apps/api/core/sub_reports/tests/test_activity_execution_location.py`

**Checkpoint**: User Stories 1 and 2 work end-to-end; `"ابنیه"` activity entry uses defined project execution locations.

---

## Phase 5: User Story 3 - Preserve Historical Records, Exports, and Legacy Data Compatibility (Priority: P2)

**Goal**: Legacy free-text `"ابنیه"` activity rows and historical rows linked to later-deactivated locations remain intact, readable, editable, and accurately rendered in daily report summaries, Shiraz Excel exports, and PDFs.

**Independent Test**: View a legacy free-text row (no `execution_location_ref`), edit a row whose linked location was deactivated, and generate Shiraz Excel & PDF exports to confirm zero data loss and accurate location columns.

### Implementation for User Story 3

- [X] T026 [US3] Ensure editing a legacy `"ابنیه"` row (`execution_location_ref === null` with existing free-text `parcel/block/floor/zone`) displays a clear read-only legacy location summary banner and preserves legacy fields unless the user explicitly selects a defined location, and ensure editing a row linked to a deactivated location displays the inactive location badge cleanly in `apps/web/src/components/department/section-activities.tsx`
- [X] T027 [US3] Verify and add tests covering legacy free-text row preservation on read/edit, editing non-location fields on a row whose `execution_location_ref` was later deactivated, `DELETE` `409 location_in_use` guard when referenced by an activity, and Shiraz Excel (`shiraz_subreport_excel.py`) + PDF (`sub_reports/pdf.py`) output parity for location-linked rows in `apps/api/core/sub_reports/tests/test_activity_execution_location.py`

**Checkpoint**: Historical records, deactivated locations, and official exports are 100% preserved and verified.

---

## Phase 6: User Story 4 - Bulk / Quick Location Setup and Tree Search & Filtering (Priority: P3)

**Goal**: Project administrators can efficiently navigate and build large multi-block/multi-floor trees using expand/collapse controls, search across name/code/axis, type and status filters, and inline "Add child" with smart suggested child types.

**Independent Test**: Create a multi-block, multi-floor tree, search by code/axis, filter by type and active/inactive status, expand/collapse all nodes, and click "Add child" on a Block node to verify parent pre-selection and suggested `Floor` type.

### Implementation for User Story 4

- [X] T028 [US4] Enhance `apps/web/src/app/routes/project-execution-locations.tsx` with search input (matching name, code, axis, full path while preserving ancestor visibility), location type filter, status filter (All / Active / Inactive), expand-all / collapse-all tree controls, and inline "Add child" row action that pre-selects the parent and defaults `location_type` to the next logical spatial tier (`parcel`/`phase`→`block`, `block`→`floor`, `floor`→`zone`, `zone`→`space`)

**Checkpoint**: All 4 user stories are complete and independently testable.

---

## Phase 7: Polish & Cross-Cutting Concerns

**Purpose**: Verification, documentation, and graph updates per Constitution Principle VI and repository rules.

- [X] T029 Run backend migrations (`pnpm db:migrate`), blueprint/schema checks, and full feature pytest suites (`projects/tests/test_execution_locations.py` and `sub_reports/tests/test_activity_execution_location.py`)
- [X] T030 Run frontend typecheck (`pnpm typecheck`) and fix any TypeScript or i18n key issues
- [X] T031 Execute bilingual (Persian RTL & English LTR) browser verification following `specs/068-activity-execution-locations/quickstart.md`
- [X] T032 [P] Update `docs/decision-tree/` with the new `"کارگاه › موقعیت اجرای فعالیت"` navigation decision node and permission gates
- [X] T033 Run `graphify update .` after all code modifications to keep `graphify-out/` current

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: No dependencies — tasks `T001`–`T005` can run in parallel.
- **Phase 2 (Foundational)**: Blocks all user stories (`T006` → `T007` → `T008` → `T009`).
- **Phase 3 (US1 — P1 MVP)**: Depends on Phase 1 & Phase 2 (`T010` → `T011` → `T012`; `T013`, `T014` in parallel; `T015` → `T016`/`T017`).
- **Phase 4 (US2 — P1 Core Integration)**: Depends on Phase 2 (and `T014`/`T015` from US1 for frontend hooks). Backend (`T018` → `T019` → `T020`/`T021` → `T025`) and Frontend (`T022`/`T023` → `T024`) can progress in parallel.
- **Phase 5 (US3 — P2 Compatibility & Exports)**: Depends on Phase 4 (`T026`, `T027`).
- **Phase 6 (US4 — P3 Quick Setup & Tree UX)**: Depends on `T017` (`T028`).
- **Phase 7 (Polish)**: Depends on all desired stories completing (`T029`–`T033`).

### Parallel Opportunities

```bash
# Phase 1 (all parallel):
T001 (routeVars.ts), T002 (business-setup.routes.ts), T003 (react-query-keys.ts), T004 (fa.json), T005 (en.json)

# Phase 3 (US1) after T012:
T013 (backend pytest) || T014 (execution-locations.ts API client)

# Phase 4 (US2) after T019:
T020 (serializers.py) || T021 (offline_sync.py) || T022 (unit-reports.ts types) || T023 (ExecutionLocationSelect.tsx)
```

---

## Implementation Strategy

### MVP First (User Story 1 + User Story 2)
1. Complete **Phase 1 (Setup)** + **Phase 2 (Foundational)**.
2. Complete **Phase 3 (US1)** → validates `"کارگاه › موقعیت اجرای فعالیت"` LBS management independently.
3. Complete **Phase 4 (US2)** → delivers the requested `"ابنیه"` `"موقعیت مکانی و توضیحات"` integration.
4. Complete **Phase 5 (US3)** + **Phase 6 (US4)** + **Phase 7 (Polish)** → ensures legacy/export safety, ergonomic tree management, and full bilingual & test verification.

## Phase 8: Convergence

- [X] T034 CRITICAL Enforce organization-scoped read-only observation in `apps/api/core/projects/location_views.py` using the existing scoped observer policy. Update `projects/tests/test_execution_locations.py` to cover same-organization reads, denied foreign or unassigned organization reads, ordinary project membership, and denied observer mutations. per Constitution I, FR-003, FR-004, SC-006, US1/AC5, T011, and T013 (contradicts)
- [X] T035 CRITICAL Preserve and validate Buildings location links and legacy spatial data through both the activity row API and nested report serialization and replacement in `apps/api/core/sub_reports/{serializers.py,unit_report_views.py,unit_report_services.py}`. Enforce canonical spatial values on partial updates that omit the link, define consistent clear and replacement behavior, and exercise both entry points with valid, unchanged inactive, and rejected location references. per Constitution II, FR-015, FR-018, US3/AC1, and T020 (contradicts)
- [X] T036 CRITICAL Keep structured activity location values and paths consistent across the Buildings table, daily report rollups, and Shiraz Excel and PDF. Address the live-path versus stored-value mismatch after changes to an ancestor and preserve approved history and legacy text. Ensure Excel retains zone when parcel also exists, and verify values using `apps/api/core/sub_reports/{shiraz_subreport_excel.py,pdf.py}` and `apps/api/core/field_reports/services/daily_report_aggregation.py`. per Constitution II, FR-008, FR-015, SC-003, US3/AC2–AC3, and T027 (partial)
- [X] T037 CRITICAL Make registry create, reparent, deactivation, and protected deletion atomic with hierarchy and activity-link updates in `apps/api/core/projects/location_views.py` and the shared activity write path. Reuse an existing compatible lock order, preserve cycle, depth, and delete guards under simultaneous writes, and cover concurrent conflicting edits and link or child creation during deletion. per Constitution IV, FR-005, FR-009, FR-010, FR-012, T010, and T011 (partial)
- [X] T038 CRITICAL Localize activity validation, protected-delete feedback, registry form errors, and tree control names end-to-end in `apps/api/core/projects/{location_serializers.py,location_views.py}`, the shared activity error path, `apps/web/src/app/routes/project-execution-locations.tsx`, `apps/web/src/components/department/section-activities.tsx`, and the English and Persian catalogs. Preserve language-independent codes and expose useful feedback in both locales. per Constitution III, FR-009, FR-010, FR-019, SC-005, T004, and T005 (partial)
- [X] T039 CRITICAL Complete keyboard and assistive-technology support for `apps/web/src/components/form/ExecutionLocationSelect.tsx`. Make clear independently focusable, expose and scroll the active option, and return focus predictably after selection or dismissal. Verify selection, clearing, and dismissal with the keyboard. per Constitution VII, FR-014, US2/AC1–AC2, and T023 (partial)
- [X] T040 CRITICAL Record final-tree verification in `specs/068-activity-execution-locations/quickstart.md` or linked evidence. Finish T031 in Persian RTL and English LTR, time the four-level setup and picker search, measure the 500-node list and search target with bounded query counts, verify migration preservation and rollback implications on isolated data, and assert actual legacy and structured values at the report and export outputs. Record backend, browser, migration, and export evidence separately. per Constitution VI and Quality Gates, SC-001–SC-005, plan performance goals, T025, T027, T029, and T031 (partial)
- [X] T041 Persist the Buildings picker catalog using the existing project and actor-scoped offline storage and expose localized loading and cache states in `apps/web/src/app/hooks/use-execution-locations.ts` and the activity picker. Include canonical location metadata on activity sync results in `apps/api/core/sub_reports/services/offline_sync.py` and verify offline reopen, queued create and update, replay, and current server validation on reconnect. per the Offline / Queued Activity Editing edge case, plan offline compatibility, T021, and T025 (partial)
- [X] T042 Require an explicit valid location type at creation and restrict new parent assignments to active same-project locations in `apps/api/core/projects/location_serializers.py`. Align the options and Add child action in `apps/web/src/app/routes/project-execution-locations.tsx`, allow ordinary maintenance of historical branches, and cover blocked assignments and preserved existing branches. per FR-006, US1/AC2, the deactivated-parent edge case, and T010 (contradicts)
- [X] T043 Resolve the active-code rule between FR-006 and T006 before changing the registry constraint. Align `apps/api/core/projects/{location_models.py,location_serializers.py,migrations/}` with the resolved lifecycle policy and test duplicates across activation, deactivation, reactivation, and project boundaries. per FR-006, the duplicate-codes edge case, T006, T010, and T013 (contradicts)
- [X] T044 Make the Buildings activity list filter include historical linked locations and keep its active filter coherent as locations retire. Preserve a legacy row’s original parcel, block, floor, and zone if the user tries a structured selection and clears it before saving in `apps/web/src/components/department/section-activities.tsx`. per FR-017, FR-018, US3/AC1–AC2, T024, and T026 (partial)
- [X] T045 Review and justify or restrict the shared activity serializer’s acceptance and display of structured execution locations outside Buildings in `apps/api/core/sub_reports/serializers.py` and `apps/web/src/components/department/section-activities.tsx`. Verify that other units retain their existing free-text workflow. per the Primary Integration Scope assumption, FR-013, and T024 (unrequested)
- [X] T046 Make the row and toolbar expand/collapse controls operate predictably alongside search, type, and status filters while keeping matching ancestors readable in `apps/web/src/app/routes/project-execution-locations.tsx`. per FR-011, US4/AC1, and T028 (partial)
- [X] T047 Provide shared execution-location query keys for registry and picker reads and mutation invalidation in `apps/web/src/app/lib/react-query-keys.ts`. Expose the hooks through the project query convention in `apps/web/src/app/hooks/` and verify that both lists refresh after a mutation. per T003, T015, and the plan’s React Query conventions (partial)

## Phase 9: Convergence

- [X] T048 CRITICAL Enforce explicit project access denials in the Buildings picker. In `apps/web/src/app/hooks/use-execution-locations.ts` and `apps/web/src/app/lib/offlineDB.ts`, clear the actor/project catalog on 401, 403, or 404 and restrict fallback to connectivity or temporary service failures. Surface a localized access or load error in `apps/web/src/components/form/ExecutionLocationSelect.tsx` and `apps/web/src/components/department/section-activities.tsx`. Verify that a revoked catalog stays unavailable on reconnect and that an authorized cached catalog still works during an outage. per Constitution I, FR-003, FR-004, FR-019, SC-006, and T041 (contradicts)
- [X] T049 CRITICAL Scope the inactive-location retention exception in `apps/api/core/sub_reports/{serializers.py,unit_report_views.py,unit_report_services.py}` to the same existing activity row during nested replacement. Preserve legitimate historical links and reject new or changed links to a location made unavailable directly or by an ancestor. Cover both cases and atomic rejection in `apps/api/core/sub_reports/tests/test_activity_execution_location.py`. per Constitution II and IV, FR-012, FR-015, US1/AC4, US3/AC2, and T035 (contradicts)
- [X] T050 CRITICAL Preserve the complete six-level breadcrumb from registry selection through activity save, edit, hierarchy changes, and reporting. Align snapshot capacity in `apps/api/core/sub_reports/{models.py,migrations/,serializers.py}` with supported location names and depth, and remove clipping in `apps/api/core/projects/location_services.py`. Define migration handling for existing empty or truncated snapshots using verifiable information, preserve approved history and legacy text, and test that the selected leaf survives at the supported boundary. per Constitution II, FR-005, FR-008, FR-015, FR-017, SC-003, US2/AC4, and T036 (partial)
- [X] T051 CRITICAL Keep the location ID, breadcrumb, display metadata, and derived spatial values aligned when a Buildings activity is changed or cleared offline. Update the queued activity handling in `apps/web/src/app/hooks/queries.ts`, `apps/web/src/app/lib/{offlineWrite.ts,offlineHydration.ts,syncOperations.ts,syncService.ts}`, and `apps/web/src/components/department/section-activities.tsx` as needed so local reopen shows the pending selection and sync applies canonical server values. Verify a change, clear, reopen, successful acknowledgment, and replay. per Constitution II, FR-015, FR-017, the Offline / Queued Activity Editing edge case, T021, and T041 (partial)
- [X] T052 CRITICAL Make the empty-state management action reachable by keyboard in `apps/web/src/components/form/ExecutionLocationSelect.tsx`. Give the searchable control a valid combobox and listbox relationship, place the navigable action outside the option list, and preserve normal focus traversal and return. Verify keyboard activation of the link and search, selection, clear, and dismissal in Persian RTL and English LTR. per Constitution VII, FR-014, US2/AC5, T023, and T039 (partial)
- [X] T053 CRITICAL Assert the actual rendered location values for structured, retired, and legacy Buildings activities in Persian and English PDF output from `apps/api/core/sub_reports/pdf.py`. Add content assertions to `apps/api/core/sub_reports/tests/test_activity_execution_location.py` and record the evidence in `specs/068-activity-execution-locations/quickstart.md`. per Constitution VI and Quality Gates, FR-015, FR-018, US3/AC2–AC3, SC-003, T027, and T040 (partial)
