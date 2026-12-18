# Velora Product Tours & Practical User Guides Progress Checklist

Tracking the incremental implementation of Driver.js product tours and practical user guides across registered routes in Velora.

---

## Status Overview

- **Completed**: 48 routes / workflows (including **100% of delivery-plan completed phases**: `R.0`, `A.6`, `A.7`, `A.1`, and `A.2`)
- **Remaining (incomplete delivery-plan phases)**: 28 routes / workflows

---

## Completed Delivery-Plan Phases Matrix (`R.0`, `A.6`, `A.7`, `A.1`, `A.2`)

| Phase | Route / Workflow | Tour ID | Data Tour Anchors | Guide & Decision Tree Doc | Status |
|---|---|---|---|---|---|
| **R.0** | `/delivery-plan` | `delivery-plan` | Header, Summary, Filters, Phases | Bilingual Tour & Practical Guide | Completed |
| **A.6** | `/hr` | `hr-hub` | Header, Module Cards | Decision Tree & Tour | Completed |
| **A.6** | `/hr/users` | `hr-users` | Header, Actions (Create/Import), Users Table | Decision Tree & Tour | Completed |
| **A.6** | `/hr/job-positions` | `hr-job-positions` | Job Positions Overview | Decision Tree & Tour | Completed |
| **A.6** | `/settings/roles` | `settings-roles` | Header, Roles List, Permissions Matrix | Decision Tree & Tour | Completed |
| **A.6** | `/settings/access-history` & `/projects/:projectId/settings/access-history` | `access-history` | Header, Audit Filters, Change Records | Decision Tree & Tour | Completed |
| **A.6** | `/projects/:projectId/settings/members` | `project-members` | Header, Local Roles & Recent Changes, Roster Table | Decision Tree & Tour | Completed |
| **A.6** | `/projects/:projectId/users` | `business-users` | Header, Team Assignments Table | Decision Tree & Tour | Completed |
| **A.6** | `/projects/:projectId/job-positions` | `business-job-positions` | Header, Job Positions Directory | Decision Tree & Tour | Completed |
| **A.7** | `/projects` | `project-list` | Header, Portfolio Summary, Directory & Export | Decision Tree & Tour | Completed |
| **A.7** | `/projects/new` | `project-create-wizard` | Header, 3-Step Stepper, Step Form | Decision Tree & Tour | Completed |
| **A.7** | `/projects/setup` | `business-setup` | Header, Add Action, Projects Schema Table | Decision Tree & Tour | Completed |
| **A.7** | `/settings/org-refs` | `settings-org-refs` | Org Units, Contract Types, Measurement Units | Decision Tree & Tour | Completed |
| **A.7** | `/settings/templates` | `settings-templates` | Header, System & Custom Templates List | Decision Tree & Tour | Completed |
| **A.7** | `/projects/:projectId/overview` | `project-overview` | Header, Summary & Team, Modules Launchpad, Charter | Decision Tree & Tour | Completed |
| **A.7** | `/projects/:projectId/settings` | `project-settings` | Profile Form, Progress Weights, Capabilities, Fiscal Locks | Decision Tree & Tour | Completed |
| **A.7** | `/projects/:projectId/wbs` | `project-wbs` | Header (Template/MSP Import), Schedule Summary, WBS Tree | Decision Tree & Tour | Completed |
| **A.7** | `/projects/:projectId/activities` | `project-activities` | Header, Working Calendar, Activities Grid | Decision Tree & Tour | Completed |
| **A.7** | `/projects/:projectId/schedule/gantt` | `project-schedule-gantt` | Toolbar, Baselines Panel, Gantt Chart & Compare, Change Requests | Decision Tree & Tour | Completed |
| **A.7** | `/projects/:projectId` | `project-data-hub` | Shortcuts Cards, Assignments Table, Custom Tables | Decision Tree & Tour | Completed |
| **A.7** | `/projects/:projectId/setup` | `project-schema-setup` | Header, Tables & Custom Fields Builder | Decision Tree & Tour | Completed |
| **A.7** | `/projects/:projectId/tables/:tableSlug` | `project-data-table` | Header, Excel Import/Export Toolbar, Records Grid | Decision Tree & Tour | Completed |
| **A.1** | `/projects/:projectId/daily-reports` | `daily-reports-list` | Header, Quick Units Bar, Stats, Open Date, Filters, Range Export, Table | Decision Tree & Tour | Completed |
| **A.1** | `/projects/:projectId/daily-reports/:reportId/view` | `daily-report-view` | Header, Workflow, Summary Tabs, Exports | Decision Tree & Tour | Completed |
| **A.1** | `/projects/:projectId/daily-reports/:reportId/edit` | `project-daily-report-edit` | Approval Status, Report Header, Save Header, 7 Section Tabs | Decision Tree & Tour | Completed |
| **A.1** | `/projects/:projectId/execution-locations` | `project-execution-locations` | Header, Search/Filter Toolbar, Hierarchical LBS Tree | Decision Tree & Tour | Completed |
| **A.1** | `/projects/:projectId/weather` | `project-weather` | Header, Weather Records Grid | Decision Tree & Tour | Completed |
| **A.1** | `/projects/:projectId/barriers` | `project-barriers` | Header, Barriers Register Grid | Decision Tree & Tour | Completed |
| **A.2** | `/projects/:projectId/subcontractors` | `project-subcontractors` | Header (Add/Export), KPIs, Filters, Subcontractors Table | Decision Tree & Tour | Completed |
| **A.2** | `/projects/:projectId/subcontractors/:subId` | `project-subcontractor-detail` | Dossier Header & Export, Dossier Tabs, Active Panel | Decision Tree & Tour | Completed |

---

## Previously Completed Tours (Other Phases)

| Route / Workflow | Tour ID | Data Tour Anchors | Guide & Decision Tree Doc | Status |
|---|---|---|---|---|
| `/projects/:projectId/progress` | `project-progress` | KPI grid, Activities, Measurement editor, Period reports | Included in screen Tour | Completed |
| `/projects/:projectId/progress` (measurement card) | `project-measurement` | Editor, Activity, Method, Total qty, Unit, Save, Approve, Status; deep-link `?guide=measurement` | Error recovery for `incomplete_measurement_basis` | Completed |
| `/projects/:projectId/:unit` (activities section) | `unit-report-activities` / `unit-report-measurement-error` | Section, Prerequisite callout, Form, Submit, Error banner + CTA | Auto-starts on `measurement_not_approved` | Completed |
| `/projects/:projectId/manpower` | `project-manpower` | Date, Type, Counts, Save | Included in screen Tour | Completed |
| `/projects/:projectId/alerts` | `project-alerts` | Tabs, Active List, Ack, Bell, Rules | Included in screen Tour | Completed |
| `/projects/:projectId/procurement` | `procurement-list` | Filters, Fast Actions, Results, Open, Force Majeure Bell | Decision Tree & Tour | Completed |
| `/projects/:projectId/procurement/new` | `procurement-new` | Scope, Block, Scope Guide, GRN, Items, Notes, Save, Need Date, Req Type, Urgency | Decision Tree & Tour | Completed |
| `/projects/:projectId/procurement/req/:reqId` | `procurement-detail` | Stages, Summary, Banner, Items, History, Shortcut, Actions, Assignees, Partial Approve, Suspend | Decision Tree & Tour | Completed |
| `/projects/:projectId/procurement/blocks` | `procurement-blocks` | Actions, Add Block, List | Decision Tree & Tour | Completed |
| `/projects/:projectId/procurement/inventory` | `procurement-inventory` | Block Select, Container, Grid, Issue Transfer, GRN | Decision Tree & Tour | Completed |
| `/projects/:projectId/procurement/officer` | `procurement-officer` | Track Rows, Cards, Officer Identity, Metrics | Decision Tree & Tour | Completed |
| `/projects/:projectId/procurement/reports` | `procurement-reports` | Liquidity Tab, Results, Variance, Audit, Queue | Decision Tree & Tour | Completed |
| `/projects/:projectId/procurement/transfers` | `procurement-transfers` | Doc, Queue, PM Approval | Decision Tree & Tour | Completed |
| `/projects/:projectId/risk-register` | `project-risk-register` | Matrix, Filters, New Button, Event List | Decision Tree & Tour | Completed |
| `/projects/:projectId/costs` | `project-costs` | KPI Grid, Tabs, Versions Panel, Budget Grid, Change Requests | Decision Tree & Tour | Completed |
| `/projects/:projectId/contracts` | `project-contracts` | KPI Grid, Tabs, Contracts/IPC Table, Receivables Panel | Decision Tree & Tour | Completed |
| `/projects/:projectId/contracts/:contractId` | `project-contract-detail` | Header, Summary Cards, Tabs, Info Panel, Issue IPC | Decision Tree & Tour | Completed |
| `/projects/:projectId/ipcs/:ipcId` | `project-ipc-detail` | Header, Gross/Net Amounts, Workflow Bar, Line Items, Deductions, Collections Panel | Decision Tree & Tour | Completed |

---

## Remaining Backlog (Incomplete Delivery-Plan Phases)

1. **Stakeholders & Communications** (`A.3`, `A.3.C` — `/projects/:projectId/stakeholders`)
2. **Documents, Revisions & Decisions/Workflow** (`A.4`, `A.9` — `/projects/:projectId/documents`, `/projects/:projectId/decisions-workflow`)
3. **Cash Flow & Portfolio Liquidity** (`A.5` — `/projects/:projectId/cash-flow`, `/portfolio/liquidity`)
4. **Role Dashboard, Standard Reports & Portfolio Dashboard** (`A.10` — `/projects/:projectId/dashboard`, `/projects/:projectId/standard-reports`, `/portfolio/dashboard`)
5. **Remaining Operations & Resources** (`A.8` — `schedule/status`, `activity-log`, `sync-conflicts`, `concrete-operations`, `material-balance`, equipment/labor/leave/overtime screens)
