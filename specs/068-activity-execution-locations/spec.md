# Feature Specification: Activity Execution Locations (موقعیت اجرای فعالیت)

**Feature Branch**: `068-activity-execution-locations`

**Created**: 2026-12-14

**Status**: Draft

**Input**: User description: "add a new item to the 'کارگاه' dropdown in the project's navbar named 'موقعیت اجرای فعالیت' research Construction Management resources to find out how each activity's location should be defined. Then in the 'موقعیت مکانی و توضیحات' in 'ابنیه' page, use defined locations."

## Construction Management Domain Research Summary

Industry construction management standards—specifically **Location-Based Management Systems (LBMS)**, **Location Breakdown Structure (LBS)**, **ISO 12006-2** (*Framework for classification of construction works*), **IFC Spatial Structure (ISO 16739)**, and leading field management platforms (**Procore Locations** and **Autodesk Construction Cloud LBS**)—define construction activity locations using a **project-scoped hierarchical spatial tree** rather than unstructured free text:

1. **Hierarchical Spatial Structure (Macro to Micro)**:
   - **Site / Parcel / Phase (قطعه / سایت / فاز)**: Top-level land parcel, work package, or project phase (`IfcSite`).
   - **Building / Block / Structure (بلوک / ساختمان / سازه)**: Distinct physical structure or tower (`IfcBuilding`).
   - **Floor / Level / Elevation (طبقه / تراز ارتفاعی)**: Vertical tier or slab level, such as Foundation, Basement -1, Ground, Floor 2, Roof (`IfcBuildingStorey`).
   - **Zone / Work Front / Wing (زون / جبهه کاری / بال)**: Horizontal subdivision of a floor or site used to balance crew workflow and track production continuity (`IfcZone`).
   - **Space / Unit / Room / Grid Area (فضا / واحد / اتاق / محدوده آکس)**: Granular execution area where detailed work occurs (`IfcSpace`).
2. **Standardized Attributes per Location Node**:
   - **Name (عنوان موقعیت)** and **Code (کد موقعیت)** for unambiguous identification aligned with project drawings and schedules.
   - **Location Type (نوع موقعیت)** identifying the spatial level (Parcel/Site, Block/Building, Floor/Level, Zone/Work Front, Space/Room/Unit, or Outdoor/General Area).
   - **Parent Location (موقعیت والد)** forming a parent-child tree that automatically produces a readable full location path (e.g., `قطعه ۱۰ › بلوک ۳۲ › طبقه ۲ › زون شمالی`).
   - **Technical Spatial Metadata (Optional)**:
     - **Structural Grid / Axis Reference (محور / آکس)** (e.g., `A–C / 1–4`) to pinpoint structural and civil activities directly against drawings.
     - **Elevation (تراز ارتفاعی)** (e.g., `+6.40 m`) for vertical precision.
     - **Description / Notes (توضیحات)** for site-specific context.
   - **Lifecycle Status (فعال / غیرفعال)** and **Display Order (ترتیب نمایش)** so completed or retired locations can be deactivated for new entries while preserving historical report accuracy.
3. **Field Reporting Integration Principles**:
   - Field engineers can select a location at **any appropriate level of the hierarchy** (e.g., a whole block for excavation, a floor for slab formwork, or a specific zone/unit for masonry or finishing).
   - Standardized selection eliminates spelling discrepancies ("بلوک 1" vs. "بلوک ۱" vs. "B1"), enables accurate filtering and progress rollups by location, and maps cleanly to standard site reporting columns (Parcel / Block / Floor / Zone).

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Define and Manage Project Activity Execution Locations (Priority: P1)

A project manager or authorized site administrator opens the **"کارگاه"** (Field) dropdown in the project navigation bar, selects the new **"موقعیت اجرای فعالیت"** (Activity Execution Locations) item, and builds the project's hierarchical Location Breakdown Structure (LBS)—adding parcels/sites, blocks/buildings, floors/levels, zones/work fronts, and spaces/units along with standardized codes, optional grid/axis references, elevations, and notes.

**Why this priority**: Defining the project's spatial hierarchy is the foundational prerequisite; without a structured registry of locations in the project, site engineers cannot select standardized locations when recording daily activities.

**Independent Test**: Can be fully tested by navigating to "کارگاه" → "موقعیت اجرای فعالیت", creating a multi-level location hierarchy (e.g., Parcel → Block → Floor → Zone with code, axis, and elevation), editing a node, reordering or deactivating a node, and verifying that the hierarchy persists across page reloads and displays full location paths in both Persian and English.

**Acceptance Scenarios**:

1. **Given** an authorized project member is viewing a project, **When** they open the "کارگاه" (Field) dropdown in the project navigation bar, **Then** they see the "موقعیت اجرای فعالیت" (Activity Execution Locations) navigation item and clicking it opens the project's Activity Execution Locations management page.
2. **Given** an authorized user is on the "موقعیت اجرای فعالیت" page for a project with no locations defined yet, **When** they create a top-level location (e.g., Type: Parcel/Site, Code: `P10`, Name: `قطعه ۱۰`) and then add child locations beneath it (Block `B32` → Floor `F02` with elevation `+6.40m` → Zone `Z1` with grid axis `A-C / 1-4`), **Then** the system saves each location under the current project, displays the tree hierarchy with clear parent-child indentation and full path breadcrumbs, and prevents duplicate codes within the same project.
3. **Given** a location hierarchy exists, **When** an authorized user edits a location's name, type, axis, elevation, or description, **Then** the updated details are saved and immediately reflected in the hierarchy view.
4. **Given** a location is no longer active for new work (e.g., excavation area completed), **When** an authorized user deactivates it, **Then** it is marked inactive and excluded from new activity selection lists while remaining visible in the management page (via an inactive filter) and preserved on all historical activity records.
5. **Given** a user lacks location management permission (e.g., read-only observer or standard reporter without management rights), **When** they view the "موقعیت اجرای فعالیت" page, **Then** they can browse and search the location tree but cannot create, edit, deactivate, or delete locations.

---

### User Story 2 - Select Defined Locations in the "ابنیه" (Buildings) Activity Form (Priority: P1)

A civil/buildings site engineer opens the **"ابنیه"** (Buildings) department page to record a daily execution activity. In the **"موقعیت مکانی و توضیحات"** (Location and Notes) section of the activity form, instead of manually typing inconsistent free text for parcel, block, floor, and zone, they search and select a defined execution location from the project's location hierarchy (at any appropriate level) and optionally add activity-specific location notes or clarifications.

**Why this priority**: Consuming the defined locations directly in the "ابنیه" activity form is the core operational goal requested by the user and delivers immediate data quality and reporting consistency.

**Independent Test**: Can be fully tested by defining locations in "موقعیت اجرای فعالیت", opening the "ابنیه" page, adding an activity row by selecting a defined location in the "موقعیت مکانی و توضیحات" section, saving the row, verifying the full location path and derived hierarchy values appear in the activity table, and editing the row to confirm the selected location is properly restored.

**Acceptance Scenarios**:

1. **Given** active execution locations are defined for the project, **When** a user opens the activity form on the "ابنیه" page and looks at the "موقعیت مکانی و توضیحات" section, **Then** they see a searchable location selector showing active project locations with their full hierarchical path (and code/axis/elevation hints where present), alongside the notes/description input.
2. **Given** the user searches by code, name, block, floor, or full path in the location selector (e.g., typing `بلوک ۳۲` or `F02` or `A-C`), **When** they select a location (such as `قطعه ۱۰ › بلوک ۳۲ › طبقه ۲ › زون شمالی`), **Then** the selected location is linked to the activity row and its corresponding spatial breakdown (parcel, block, floor, zone) is automatically populated and displayed clearly without requiring manual re-entry.
3. **Given** an activity applies to a broader area (e.g., an entire block or floor rather than a specific zone), **When** the user selects a higher-level node (such as `قطعه ۱۰ › بلوک ۳۲ › طبقه ۲`), **Then** the system accepts the selection at that level and records the activity against that node.
4. **Given** an existing "ابنیه" activity row was saved with a defined location, **When** the user views the activity list table or reopens the row for editing, **Then** the table displays the standardized location path cleanly and the edit form pre-selects the saved location.
5. **Given** a project has no defined execution locations yet, **When** a user opens the "ابنیه" activity form, **Then** the location selector displays a clear localized empty state guiding the user (with a direct link if permitted) to define locations in "کارگاه › موقعیت اجرای فعالیت".

---

### User Story 3 - Preserve Historical Records, Exports, and Legacy Data Compatibility (Priority: P2)

A project controller or site manager reviews older "ابنیه" activity rows recorded before structured locations existed, or views/exports daily reports after a location has been renamed or deactivated. All historical rows remain readable, intact, and consistent across tables, daily report rollups, and Excel/PDF exports.

**Why this priority**: Construction projects have ongoing historical records and formal daily report exports; introducing structured locations must not corrupt, blank out, or break existing records or official reports.

**Independent Test**: Can be tested by viewing a legacy activity row (created with free-text parcel/block/floor/zone and no linked location), viewing a row whose linked location was later deactivated or renamed, and exporting the report to confirm location values render accurately.

**Acceptance Scenarios**:

1. **Given** an existing "ابنیه" activity row was created before this feature using legacy free-text parcel/block/floor/zone values, **When** a user views the activity table or opens the row for editing, **Then** the legacy location information remains visible without data loss, and the user can optionally migrate the row to a defined location when editing.
2. **Given** an activity row is linked to a defined location that is later deactivated, **When** a user views or prints the historical report, **Then** the deactivated location's name and path still display accurately on the historical row, while the deactivated location no longer appears as a selectable option for new rows.
3. **Given** an activity row is saved with a defined location, **When** the daily report summary, department table, or Excel/PDF export is generated, **Then** the location columns (Parcel, Block, Floor, Zone / Location) are accurately populated from the selected location hierarchy so downstream reports remain complete.

---

### User Story 4 - Bulk / Quick Location Setup and Tree Search & Filtering (Priority: P3)

A project administrator managing a multi-story building or multi-block site needs to quickly search, expand/collapse, and manage dozens or hundreds of locations (e.g., 5 blocks × 10 floors × 2 zones) without tedious navigation.

**Why this priority**: Real construction projects routinely have 50–300+ locations; search, filtering by location type or status, and efficient child creation make the registry practical for daily site operations.

**Independent Test**: Can be tested by creating a tree with multiple blocks and floors, searching by keyword or code, filtering by location type or active status, and adding sibling/child locations directly from a parent row's inline action.

**Acceptance Scenarios**:

1. **Given** a project has many defined locations across multiple levels, **When** the user types a search term (name, code, or axis) or filters by location type or active/inactive status, **Then** the location list filters accurately while keeping ancestor context readable.
2. **Given** a user is viewing a parent location (e.g., `بلوک A`), **When** they trigger "Add child location" directly on that row, **Then** the creation form opens with `بلوک A` pre-selected as the parent and suggests the next logical location type (e.g., Floor under Block, Zone under Floor).

---

### Edge Cases

- **Circular Hierarchy Prevention**: A user attempts to change a location's parent to itself or to one of its own descendants; the system must reject the move with a clear localized validation error.
- **Deleting a Location in Use**: A user attempts to delete a location that has child locations or is referenced by existing activity rows; the system must prevent hard deletion (or require deactivating instead / resolving children first) and clearly explain why so historical activity records are never orphaned.
- **Duplicate Codes Within a Project**: A user enters a location code that already exists on another active location in the same project; the system rejects it with a clear localized error while allowing the same code to be used independently in a different project.
- **Cross-Project Isolation**: A user attempts to reference or access a location belonging to a different project; the system strictly enforces project scope and rejects unauthorized or cross-project references.
- **Location Depth Limits**: A user builds a deep hierarchy; the system supports up to 6 levels of nesting (sufficient for Site → Phase → Block → Floor → Zone → Space/Room) and provides clear feedback if maximum depth is reached.
- **Deactivated Parent Cascading Visibility**: If a parent location (e.g., Block A) is deactivated, its descendant locations must also be treated as unavailable for new activity selection (or clearly warned/deactivated together) so users cannot select an active floor inside an inactive block.
- **Offline / Queued Activity Editing**: When the "ابنیه" activity form is used in an intermittent-connectivity site environment, the cached list of defined project locations remains selectable and submits cleanly once synced.

---

## Requirements *(mandatory)*

### Functional Requirements

#### Navigation & Access Control
- **FR-001**: The system MUST add a new navigation item titled **"موقعیت اجرای فعالیت"** (English: **"Activity Locations"**) under the **"کارگاه"** (Field) dropdown in the project navigation bar.
- **FR-002**: The new navigation item MUST navigate to a dedicated project-scoped Activity Execution Locations management page and highlight the "کارگاه" dropdown as active when visited.
- **FR-003**: Every read and write operation on project execution locations MUST be authorized server-side within the active project's scope; cross-project access MUST be denied.
- **FR-004**: Project members authorized to view field/project operations MUST be able to view and search project execution locations; creating, editing, reordering, deactivating, and deleting execution locations MUST be restricted to users with appropriate project/field management permission.

#### Location Breakdown Structure (LBS) Management
- **FR-005**: The system MUST allow authorized users to define project-scoped execution locations organized in a parent-child hierarchy (Location Breakdown Structure) up to 6 levels deep.
- **FR-006**: Each execution location MUST capture:
  - **Name** (required, localized text, e.g., `بلوک ۳۲`, `طبقه دوم`, `زون شمالی`)
  - **Code** (required, unique among active locations within the same project, e.g., `B32`, `F02`, `Z-N`)
  - **Location Type** (required, chosen from standard construction management spatial types: `Parcel / Site (قطعه / سایت)`, `Phase / Work Front (فاز / جبهه کاری)`, `Block / Building (بلوک / ساختمان)`, `Floor / Level (طبقه / تراز)`, `Zone / Wing (زون / بخش)`, `Space / Unit / Room (فضا / واحد / اتاق)`, `Outdoor / General Area (محوطه / عمومی)`)
  - **Parent Location** (optional; omitted for top-level root locations, or referencing another active location in the same project)
  - **Active Status** (active by default; can be deactivated/reactivated)
  - **Sort Order** (for deterministic display order among siblings)
- **FR-007**: Each execution location MUST support optional construction technical metadata:
  - **Grid / Axis Reference (محور / آکس)** (e.g., `A–C / 1–4`)
  - **Elevation (تراز ارتفاعی)** (e.g., `+6.40 m`, `-3.20 m`)
  - **Description / Notes (توضیحات)**
- **FR-008**: The system MUST automatically derive and display each location's full hierarchical breadcrumb path (e.g., `قطعه ۱۰ › بلوک ۳۲ › طبقه ۲ › زون شمالی`) for unambiguous identification in lists, pickers, and reports.
- **FR-009**: The system MUST prevent circular parent-child relationships (assigning a location as its own parent or descendant) and reject such changes with a localized error message.
- **FR-010**: The system MUST protect referential integrity by preventing deletion of a location that has child locations or is referenced by recorded activities, guiding users to deactivate the location instead.
- **FR-011**: The management page MUST support searching locations by name, code, or axis, filtering by location type and active/inactive status, expanding/collapsing the hierarchy tree, and adding child locations directly beneath any existing location.
- **FR-012**: Deactivating a parent location MUST prevent both the parent and its descendants from being selected for new activity entries while keeping all historical activity links intact.

#### Integration with "ابنیه" (Buildings) Page — "موقعیت مکانی و توضیحات"
- **FR-013**: On the **"ابنیه"** (Buildings) page activity entry form, the **"موقعیت مکانی و توضیحات"** (Location and Notes) section MUST replace manual free-text entry of parcel, block, floor, and zone with a searchable selector populated from the project's active defined execution locations.
- **FR-014**: Users MUST be able to select a defined location at any level of the project's location hierarchy (root, intermediate, or leaf node) and search across location name, code, full path, and axis reference.
- **FR-015**: When a user selects a defined location on an "ابنیه" activity row, the system MUST store the direct reference to that defined location AND automatically populate/synchronize the corresponding spatial summary values (parcel, block, floor, zone) derived from the selected location and its ancestors so that existing tables, daily report rollups, and Excel/PDF exports display accurate location breakdowns without manual duplication.
- **FR-016**: The **"موقعیت مکانی و توضیحات"** section on the "ابنیه" page MUST retain a free-text **توضیحات** (Notes / Additional Location Details) field so engineers can still record micro-level remarks (e.g., specific column or pour detail) alongside the structured location.
- **FR-017**: The "ابنیه" activity list table and location filter MUST display the selected location clearly (full path or structured hierarchy summary) and allow filtering activities by defined location.
- **FR-018**: Existing "ابنیه" activity rows created prior to this feature (with legacy free-text parcel/block/floor/zone values and no linked defined location) MUST remain fully readable in tables, edits, and exports; when edited, users may keep legacy values intact or assign a defined location.
- **FR-019**: All new labels, location types, empty states, validation messages, and helper texts MUST be fully bilingual in Persian (`fa`) and English (`en`), with proper RTL/LTR layout behavior.

### Key Entities

- **Execution Location (موقعیت اجرای فعالیت)**: A project-scoped spatial node in the project's Location Breakdown Structure (LBS). Attributes: unique identifier, project ownership, parent location (optional self-reference), location code (unique per active project), display name, location type (parcel/site, phase/work front, block/building, floor/level, zone/wing, space/unit/room, outdoor/general), optional grid/axis reference, optional elevation, optional description/notes, sort order, active status, and derived full path.
- **Buildings Activity Row (ردیف فعالیت ابنیه)**: An existing daily execution activity record on the "ابنیه" unit report. Extended to reference a project Execution Location (optional for legacy backward compatibility) while preserving synchronized parcel/block/floor/zone display values and the existing notes field.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: Authorized project administrators can define a 4-level building location hierarchy (Parcel → Block → Floor → Zone) in under 2 minutes from the "کارگاه › موقعیت اجرای فعالیت" page.
- **SC-002**: Civil/Buildings engineers on the "ابنیه" page can locate and select the exact activity execution location in under 10 seconds using search by name, code, or axis, without manually typing parcel, block, floor, or zone fields.
- **SC-003**: 100% of newly recorded "ابنیه" activity rows linked to a defined location display consistent, typo-free spatial values across the "ابنیه" activity table, daily report summary, and exported reports.
- **SC-004**: 100% of pre-existing (legacy) "ابنیه" activity rows remain intact and readable with zero data loss after deployment.
- **SC-005**: 100% of user-facing screens, location types, form controls, and validation errors render accurately in both Persian (RTL) and English (LTR) with no untranslated keys.
- **SC-006**: Unauthorized users and cross-project requests are blocked 100% of the time when attempting to read or modify execution locations outside their authorized project permissions.

---

## Assumptions

- **Primary Integration Scope**: The defined-location selector in the activity form is implemented for the **"ابنیه"** (Buildings) page as requested. The underlying project Execution Location registry is designed at the project level so other specialty units (e.g., Electrical, Mechanical, Concrete Operations, Daily Report Headers) can adopt the same registry in future iterations without redesigning the data model.
- **Relationship to Procurement Blocks**: Existing procurement cost-center/warehouse blocks (`Block`) serve financial/warehouse accounting and remain independent; Execution Locations represent the full physical construction spatial hierarchy (LBS) for site activities.
- **Single Location per Activity Row**: Each "ابنیه" activity row links to one Execution Location node (consistent with LBMS production tracking and Shiraz Excel reporting). When an activity spans an entire floor or block, the engineer selects that parent Floor or Block node directly.
- **Optionality for Legacy Rows**: Linking a defined location is supported for all new "ابنیه" activity rows; legacy rows without a linked location remain valid and editable without forcing retroactive migration of historical closed/approved reports.
- **Permission Alignment**: Viewing project execution locations aligns with existing project/field read permissions, while creating/editing/deactivating/deleting locations aligns with project field/settings management permissions (and respects the constitution's read-only system-admin observation boundary).
