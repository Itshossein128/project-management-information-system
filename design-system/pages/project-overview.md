# Project Overview Specification (`/projects/:projectId/overview`)

> **Scope:** Project overview workspace, executive KPIs, project metadata & team, quick modules, kickoff charter, and audit histories.
> **Inherits:** [`design-system/velora/MASTER.md`](../velora/MASTER.md)
> **Aligned with:** [`design-system/pages/projects.md`](./projects.md) & [`design-system/pages/auth.md`](./auth.md)
> **Implementation:** `apps/web/src/app/routes/project-overview.tsx`, `apps/web/src/components/dashboard/ExecutiveKpiPanel.tsx`, `apps/web/src/components/progress/KPICard.tsx`, `apps/web/src/components/projects/KickoffCharterPanel.tsx`

---

## 1. Layout & Information Hierarchy

- **Container:** Full-width fluid container (`w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6`) inside `AppShell`'s `<main id="container-appShellMain">` (no nested `<main>`).
- **Vertical Priority Order:**
  1. Projects link and project code, followed by the full project name, status, help and settings.
  2. Lifecycle actions with a bottom divider. Hide the row when no actions or notices apply.
  3. **Executive KPI Dashboard (`ExecutiveKpiPanel`)** — immediately above the fold.
  4. **Project Profile + Active Members** (`xl:grid-cols-[2fr_1fr]`).
  5. **Project Modules Grid** (`sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`).
  6. **Kickoff Charter Panel** (2-column `.velora-surface` form grid).
  7. **Audit & History Grid** (`lg:grid-cols-2` for Status Undo History and Archive Restoration History — never blocking above-the-fold KPIs).

---

## 2. Executive KPI Cards (`KPICard` + `ExecutiveKpiPanel`)

The dashboard groups the visible indicators into one bordered strip. Use two columns on mobile, three on small screens and five on wide screens. The last row expands to fill the available space when permissions hide indicators.

Keep numbers and signs together in a left-to-right run. Give long monetary values a smaller type size and allow wrapping before clipping. Use text labels alongside status colors.

---

## 3. Modules, Team & Charter

Group the module links in one surface. Keep team roles beside each name. The kickoff charter uses a two-column form on larger screens and a single column on mobile.
