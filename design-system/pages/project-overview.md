# Project Overview Specification (`/projects/:projectId/overview`)

> **Scope:** Project overview workspace, executive KPIs, project metadata & team, quick modules, kickoff charter, and audit histories.
> **Inherits:** [`design-system/velora/MASTER.md`](../velora/MASTER.md)
> **Aligned with:** [`design-system/pages/projects.md`](./projects.md) & [`design-system/pages/auth.md`](./auth.md)
> **Implementation:** `apps/web/src/app/routes/project-overview.tsx`, `apps/web/src/components/dashboard/ExecutiveKpiPanel.tsx`, `apps/web/src/components/progress/KPICard.tsx`, `apps/web/src/components/projects/KickoffCharterPanel.tsx`

---

## 1. Layout & Information Hierarchy

- **Container:** Full-width fluid container (`w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6`) inside `AppShell`'s `<main id="container-appShellMain">` (no nested `<main>`).
- **Vertical Priority Order:**
  1. Breadcrumb + Project Header (`<h1>` project name + status `Badge` + monospace `project_code` pill + Tour & Settings buttons).
  2. Lifecycle Banner (`ProjectLifecycleBar`, compact `.velora-surface` toolbar hidden when empty via `empty:hidden`).
  3. **Executive KPI Dashboard (`ExecutiveKpiPanel`)** — immediately above the fold.
  4. **Project Profile + Active Members** (`xl:grid-cols-[2fr_1fr]`).
  5. **Project Modules Grid** (`sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`).
  6. **Kickoff Charter Panel** (2-column `.velora-surface` form grid).
  7. **Audit & History Grid** (`lg:grid-cols-2` for Status Undo History and Archive Restoration History — never blocking above-the-fold KPIs).

---

## 2. Executive KPI Cards (`KPICard` + `ExecutiveKpiPanel`)

Equal-width responsive CSS grid (`grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5`) of interactive `.velora-kpi-card` tiles with an understated `2px` semantic top hairline (`brand` schedule, `success` cost, `info` cash, `safety` alerts), subtle corner drill-down arrow cue, and soft-ringed trend pills.

Keep numbers and signs together in a left-to-right `<bdi>` run. Scale long monetary values gently (`text-lg sm:text-xl`) and allow wrapping before clipping. Use text labels alongside status colors.

---

## 3. Modules, Team & Charter

Render module links as individual interactive `.velora-surface card-interactive` tiles with soft-tinted `size-9 rounded-lg` semantic icon badges and directional arrows. Keep team members in a clean `divide-y` list with subtle ringed role pills. The kickoff charter uses a two-column form on larger screens and a single column on mobile.
