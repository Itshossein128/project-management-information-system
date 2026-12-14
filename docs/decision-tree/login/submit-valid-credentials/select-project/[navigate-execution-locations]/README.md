# Navigate to Activity Execution Locations (موقعیت اجرای فعالیت)

- **Current Route / Screen**: `/projects/:projectId/*` (Project Layout Navbar — **"کارگاه"** / *Field* dropdown)
- **Action / Trigger**: User opens the **"کارگاه"** (*Field*) dropdown in the project navigation bar and clicks **"موقعیت اجرای فعالیت"** (*Activity Locations*).
- **Required Permissions**:
  - View / browse hierarchy: `view_project` (active project member or org-scoped system-admin read-only observer).
  - Create / edit / activate / deactivate / delete locations: `edit_project` (active project member only; system-admin read-only observers are denied mutations server-side).
- **Desired Result**:
  - Fetches `GET /api/v1/projects/:projectId/execution-locations/` and displays the project's hierarchical Location Breakdown Structure (LBS) tree (up to 6 levels: Parcel/Site, Phase/Work Front, Block/Building, Floor/Level, Zone/Wing, Space/Unit/Room, Outdoor/General Area) with codes, optional grid/axis references, elevations, full breadcrumb paths, search, type/status filters, and expand/collapse controls.
  - Active locations defined here become selectable in the **"موقعیت مکانی و توضیحات"** section of the **"ابنیه"** (*Buildings*) department activity form.
- **Resulting Route / Screen**: `/projects/:projectId/execution-locations` (`ProjectExecutionLocationsPage`)
- **Next Decisions**:
  - Create root or child execution location (`edit_project`)
  - Edit execution location (`edit_project`)
  - Toggle active / inactive status (`edit_project`)
  - Delete unused childless execution location (`edit_project`; `409 Conflict` if location has children or is referenced by activities)
  - Search, filter by type/status, or expand/collapse tree
