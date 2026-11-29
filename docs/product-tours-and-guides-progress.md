# Velora Product Tours & Practical User Guides Progress Checklist

Tracking the daily incremental implementation of Driver.js product tours and practical user guides across all registered routes in Velora.

---

## Status Overview

- **Completed**: 20 routes / workflows
- **In Review (Current PR)**: 1 route / workflow (`/projects/:projectId/ipcs/:ipcId`)
- **Remaining**: 55 routes / workflows

---

## Completed & Active Tours Matrix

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
| `/projects/:projectId/daily-reports` | `project-daily-reports` | Stats, Filters, New Button, Table | Decision Tree & Tour | Completed |
| `/projects/:projectId/daily-reports/new` | `project-daily-report-form` | Header, Save Button, Tabs, Approval Status | Decision Tree & Tour | Completed |
| `/projects/:projectId/costs` | `project-costs` | KPI Grid, Tabs, Versions Panel, Budget Grid, Change Requests | Decision Tree & Tour | Completed |
| `/projects/:projectId/contracts` | `project-contracts` | KPI Grid, Tabs, Contracts/IPC Table, Receivables Panel | Decision Tree & Tour | Completed |
| `/projects/:projectId/contracts/:contractId` | `project-contract-detail` | Header, Summary Cards, Tabs, Info Panel, Issue IPC | Decision Tree & Tour | Completed |
| `/projects/:projectId/ipcs/:ipcId` | `project-ipc-detail` | Header, Gross/Net Amounts, Workflow Bar, Line Items, Deductions, Collections Panel | Decision Tree & Tour | **In Review (Today)** |

---

## High-Priority Backlog (Next Slices)

1. **Schedule & WBS** (`/projects/:projectId/wbs` & `/schedule/gantt`): Work breakdown structure, progress entry, and Gantt baseline comparison.
2. **Quality & HSE / Barrier Log** (`/projects/:projectId/barriers`): Non-conformance reporting, site barrier escalation, and closure workflow.
3. **Project Settings & Permissions** (`/projects/:projectId/settings`): Access control, member role overrides, and project settings.
