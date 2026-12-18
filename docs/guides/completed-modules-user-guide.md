# Velora Practical User Guide — Completed Modules (`R.0`, `A.6`, `A.7`, `A.1`, `A.2`)

This guide documents practical workflows, required permissions, and interactive Driver.js product tours for every completed phase of Velora according to [`apps/web/src/app/data/delivery-plan.ts`](../apps/web/src/app/data/delivery-plan.ts).

All completed screens provide an on-demand **Tour / راهنما** button (`ProductTourButton`, `data-testid="product-tour-button"`) in the header that launches an interactive walkthrough highlighting real on-screen controls in both Persian (`fa`) and English (`en`).

---

## 1. Phase `R.0` — Delivery Plan & Readiness

### Delivery Plan (`/delivery-plan`)
- **Tour ID**: `delivery-plan`
- **Access**: Authenticated users
- **How to use**:
  1. Review the baseline start date, minimum-scenario completion target, and latest update timestamp in the header.
  2. Check summary counters for total phases, implemented deliverables, and remaining tasks.
  3. Search across phase/task titles or filter by **All**, **Implemented**, and **Remaining** to inspect status notes and acceptance milestones.

---

## 2. Phase `A.6` — Users, Roles & Access Control

### HR Hub (`/hr`) — Tour ID: `hr-hub`
- **Access**: `admin`, `hr` (and `business-setup` for data administration card)
- **Workflow**: Central launchpad for the organization user directory, organization job positions, and data administration.

### Organization User Directory (`/hr/users`) — Tour ID: `hr-users`
- **Access**: `admin`, `hr`, superuser
- **Workflow**:
  1. Create a single user via **New User**, or bulk-create users via **Import Excel** with schema validation.
  2. Search and sort accounts, inspect full project assignment previews, and toggle account status (`active`, `inactive`, `suspended`) inline.

### Organization Job Positions (`/hr/job-positions`) — Tour ID: `hr-job-positions`
- **Access**: `admin`, `hr`
- **Workflow**: Entry point for organization-level job positions, with quick navigation back to the HR Hub; project-specific job positions are managed inside each project.

### Roles & Permissions (`/settings/roles`) — Tour ID: `settings-roles`
- **Access**: `admin`, `hr`
- **Workflow**:
  1. Inspect built-in system roles (locked against deletion/edits) or create custom project roles.
  2. Select a role to configure permissions grouped by module. Before saving, Velora checks and confirms the number of active member assignments impacted.

### Access Change History (`/settings/access-history` & `/projects/:projectId/settings/access-history`) — Tour ID: `access-history`
- **Access**: `admin` (organization scope) or authorized project manager (`project` scope)
- **Workflow**: Filter audit logs by target user, actor, date range, and project to inspect exact before/after access payloads and action origin.

### Project Members & Local Roles (`/projects/:projectId/settings/members`) — Tour ID: `project-members`
- **Access**: `view_project` (read), `manage_members` (write)
- **Workflow**:
  1. Assign existing users or send invitations via **Add Member**.
  2. Create project-local custom roles and adjust their permissions without affecting other projects.
  3. Search the roster, change member statuses, deactivate access, or open the full project access history.

### Project Team & Job Positions (`/projects/:projectId/users`, `/projects/:projectId/job-positions`) — Tour IDs: `business-users`, `business-job-positions`
- **Access**: Project access permissions
- **Workflow**: Review user assignments and manage standardized project job positions (slug, label, display order).

---

## 3. Phase `A.7` — Projects, Setup, WBS, Activities & Schedule

### Projects Directory (`/projects`) — Tour ID: `project-list`
- **Access**: Authenticated users (scoped by membership/roles)
- **Workflow**: Review portfolio KPI totals by currency, search by code/name, filter by status, export selected projects to CSV, or launch **New Project**.

### Project Registration Wizard (`/projects/new`) — Tour ID: `project-create-wizard`
- **Access**: Authorized project creators
- **Workflow**: Complete the 3-step registration flow: (1) Basic metadata & contract info, (2) Baseline dates & optional WBS template selection, and (3) Initial team & Project Manager assignment.

### Project Overview (`/projects/:projectId/overview`) — Tour ID: `project-overview`
- **Access**: `view_project`
- **Workflow**: Monitor project lifecycle status, contract metadata, active members, kickoff charter approval readiness, status/archive history, and launch project modules.

### Project Settings (`/projects/:projectId/settings`) — Tour ID: `project-settings`
- **Access**: `view_project` (read), `edit_project` (write)
- **Workflow**:
  1. Update project profile fields (note: baseline protected fields lock after activation and require a formal change request).
  2. Review or override time/cost progress weights.
  3. Toggle optional project capabilities (disabling preserves historical data) and lock closed fiscal periods.

### Work Breakdown Structure (`/projects/:projectId/wbs`) — Tour ID: `project-wbs`
- **Access**: `view_wbs` (read), `edit_wbs` (write)
- **Workflow**: Check critical-path, milestone, and delay summary cards; import a full WBS/schedule from MSP or Primavera P6 files; save the WBS as a reusable template; or edit nodes inline.

### Project Activities & Working Calendar (`/projects/:projectId/activities`) — Tour ID: `project-activities`
- **Access**: `view_activities` (read), `edit_activities` (write)
- **Workflow**: Configure working weekdays and project holidays, then manage activities, durations, dates, WBS links, and dependencies in the activities grid.

### Gantt Schedule & Baselines (`/projects/:projectId/schedule/gantt`) — Tour ID: `project-schedule-gantt`
- **Access**: `view_activities` (read), `edit_activities` (write)
- **Workflow**:
  1. Switch baseline snapshots, change zoom level (Day/Week/Month/Year), isolate critical-path tasks, or export Gantt PDF.
  2. Create and approve/lock baseline snapshots to anchor schedule variance comparisons.
  3. Click any Gantt bar to inspect activity details and manage formal schedule change requests.

### Organization References & WBS Templates (`/settings/org-refs`, `/settings/templates`) — Tour IDs: `settings-org-refs`, `settings-templates`
- **Access**: `admin`, `hr`, `business-setup`
- **Workflow**: Maintain organization units, bilingual contract types, measurement unit availability, and reusable system/custom WBS templates.

### Project Data & Custom Tables (`/projects/setup`, `/projects/:projectId`, `/projects/:projectId/setup`, `/projects/:projectId/tables/:tableSlug`) — Tour IDs: `business-setup`, `project-data-hub`, `project-schema-setup`, `project-data-table`
- **Access**: `business-setup` (schema admin) / `view_project` & `edit_project` (table rows)
- **Workflow**: Define custom tables and typed fields per project, then add, browse, bulk-import (`.xlsx`), and export structured rows.

---

## 4. Phase `A.1` — Daily Reports, Execution Locations, Weather & Barriers

### Daily Reports Hub (`/projects/:projectId/daily-reports`) — Tour ID: `daily-reports-list`
- **Access**: `view_reports`
- **Workflow**: Monitor report status counts, jump directly to any specialty unit, open or create a date's consolidated report, apply date/status/discipline/contractor/block filters, and export consolidated Excel workbooks.

### Daily Report View & Editor (`/projects/:projectId/daily-reports/:reportId/view`, `/edit`) — Tour IDs: `daily-report-view`, `project-daily-report-edit`
- **Access**: `view_reports` / `edit_reports` / `approve_reports`
- **Workflow**:
  1. Track and execute workflow transitions (Submit, Review, Approve, Reject) via the approval status bar.
  2. Save Jalali date, shift, site status, weather, and validated temperatures (with offline queueing when disconnected).
  3. Navigate the 7 report tabs (Activities, Labor, Equipment, Materials, Concrete, Labor Camp, Incidents) and download official Excel (FILE 4) or PDF outputs.

### Activity Execution Locations — LBS (`/projects/:projectId/execution-locations`) — Tour ID: `project-execution-locations`
- **Access**: `view_project` (read), `edit_project` / `edit_wbs` (manage)
- **Workflow**: Build a hierarchical Location Breakdown Structure up to 6 levels deep (site, phase, block, floor, zone, space, axis/elevation), filter by type or status, and toggle active availability for daily reporting.

### Site Weather Log & Barriers (`/projects/:projectId/weather`, `/projects/:projectId/barriers`) — Tour IDs: `project-weather`, `project-barriers`
- **Access**: `view_reports` / `edit_reports`
- **Workflow**: Track daily weather and temperature logs affecting field work, and register, escalate, and close operational site barriers.

---

## 5. Phase `A.2` — Subcontractor Management

### Subcontractors Directory (`/projects/:projectId/subcontractors`) — Tour ID: `project-subcontractors`
- **Access**: `view_contracts` (read), `edit_contracts` (create/edit), `export_subcontractors` (Excel export), `view_sensitive_contacts` (contact search/display)
- **Workflow**:
  1. Monitor total, active, at-risk, and suspended subcontractor counters.
  2. Search by company/contact name, filter by status or risk flag, and export the filtered list to Excel.
  3. Register new subcontractors linked to an active project subcontract and open any row to view its dossier.

### Subcontractor Dossier (`/projects/:projectId/subcontractors/:subId`) — Tour ID: `project-subcontractor-detail`
- **Access**: `view_contracts` + role-scoped permissions for evaluations, costs, IPCs, contacts, and exports
- **Workflow**: Inspect linked contract details and risk badges, edit subcontractor metadata, export the full dossier to Excel, and switch across **Performance** (scores), **Financial** (IPC & advance recovery), **Warnings** (issue/resolve), and **Activities** (filter & export daily field activities).
