# WBS, Schedule & EVM Progress Specification

> **Scope:** `/projects/:projectId/wbs`, `/projects/:projectId/activities`, `/projects/:projectId/schedule/*`, `/projects/:projectId/progress`
> **Inherits:** [`design-system/velora/MASTER.md`](../velora/MASTER.md)

---

## 1. WBS Hierarchy (`WBSNodeRow` & `WBSEmptyState`)

- **Tree Indentation:** Uses `.wbs-node-indent` with `--wbs-depth`, clamped at 4 levels on mobile (`14px` step) and full `24px` step on desktop (`>= 640px`).
- **Node Codes:** Render WBS codes (`1.2.4`) in monospace `CodeBadge` (`dir="ltr"`, `tabular-nums`); depth-0 root nodes use `variant="brand"` tint.
- **Weights & Warnings:** Physical weight meters use `Progress` (`size="xs"`); parent nodes whose children weights do not sum to 100% display a `warning` badge/tooltip with explicit text on mobile.
- **Empty State:** Use `EmptyState variant="blueprint"` (drafting grid + corner ticks) with direct actions for manual creation, template application, or MSP XML import.

---

## 2. EVM & Progress Telemetry (`PlannedActualBar` + `KPICard`)

- Every schedule/progress comparison pairs **Actual** fill with the vertical **Planned Baseline datum needle** via `PlannedActualBar`:
  - Variance ≥ `-1%`: `success` (on-track / ahead)
  - Variance `-1%` to `-10%`: `warning` (at-risk)
  - Variance < `-10%`: `danger` (critical slip)
- SPI and CPI indices always display 3 decimal places (`1.042`) in `<bdi dir="ltr">` with explicit textual status pills (e.g. "مطابق برنامه" / "عقب از برنامه").
- Baseline validity warnings use `Alert variant="warning"` (3px inline-start bar, never raw `amber-*`).

---

## 3. Schedule Views (Gantt & Network)

- Baseline bars use muted steel-slate (`brand-300`), actual execution bars use `brand-600`, critical-path activities use `danger-500` / `safety-500`, and milestones use diamond markers.
- Schedule change requests and working-calendar panels use `Card variant="blueprint"` or `Drawer` inspectors.
