# Project Overview Specification (`/projects/:projectId/overview`)

> **Scope:** Project overview workspace, executive KPIs, project metadata & team, quick modules, kickoff charter, and audit histories.
> **Inherits:** [`design-system/velora/MASTER.md`](../velora/MASTER.md)
> **Aligned with:** [`design-system/pages/projects.md`](./projects.md) & [`design-system/pages/auth.md`](./auth.md)
> **Implementation:** `apps/web/src/app/routes/project-overview.tsx`, `apps/web/src/components/dashboard/ExecutiveKpiPanel.tsx`, `apps/web/src/components/progress/KPICard.tsx`, `apps/web/src/components/projects/KickoffCharterPanel.tsx`

---

## 1. Layout & Information Hierarchy

- **Container:** Full-width fluid container (`w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6`) inside `AppShell`'s `<main id="container-appShellMain">` (no nested `<main>`).
- **Vertical Priority Order:**
  1. Breadcrumb + Project Header (`<h1>` project name + status `Badge` + monospace `project_code` pill + Settings outline link).
  2. Lifecycle Banner (`ProjectLifecycleBar`, `.velora-surface`-aligned `rounded-2xl`).
  3. **Executive KPI Dashboard (`ExecutiveKpiPanel`)** — immediately above the fold.
  4. **Project Profile + Active Members** (`xl:grid-cols-[2fr_1fr]`).
  5. **Project Modules Grid** (`sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`).
  6. **Kickoff Charter Panel** (2-column `.velora-surface` form grid).
  7. **Audit & History Grid** (`lg:grid-cols-2` for Status Undo History and Archive Restoration History — never blocking above-the-fold KPIs).

---

## 2. Executive KPI Cards (`KPICard` + `ExecutiveKpiPanel`)

- **Grid:** Equal-width, equal-height cards (`grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5`, each card `h-full flex flex-col justify-between velora-kpi-card`).
- **Semantic Top Accent Bar (`3px`):**
  - Schedule KPIs → `bg-brand-600` / `dark:bg-brand-400`
  - Cost KPIs → `bg-success-600` / `dark:bg-success-400`
  - Cash KPIs → `bg-info-600` / `dark:bg-info-400`
  - Alerts KPIs → `bg-safety-500` / `dark:bg-safety-400`
- **Trends:** Rendered as pill badges (`rounded-full px-2.5 py-0.5 text-xs font-medium`) using `success` / `danger` soft scales.

---

## 3. Modules, Team & Charter

- **Modules Grid:** Each module card uses `.velora-surface`, a `size-9 rounded-xl` semantic icon badge, and a directional `ArrowUpRight` (`rtl:-scale-x-100`) with subtle hover lift.
- **Active Members:** Initials avatar pill (`size-8 rounded-full bg-brand-100/80 text-brand-700`) + name + muted role badge.
- **Kickoff Charter:** `.velora-surface` card with header-aligned Velora `<Button>` save CTA and 2-column responsive textarea grid (`md:grid-cols-2`) using WCAG 1.4.11 `--input` borders.
