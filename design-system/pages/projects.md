# Projects Directory Specification (`/projects`)

> **Scope:** `/projects` (Project list, portfolio summary KPIs, search/filter toolbar, desktop table, mobile cards)
> **Inherits:** [`design-system/velora/MASTER.md`](../velora/MASTER.md)
> **Aligned with:** [`design-system/pages/auth.md`](./auth.md)
> **Implementation:** `apps/web/src/app/routes/project-list.tsx`, `apps/web/src/components/BrandMark.tsx`, `apps/web/src/components/ui/data-table.tsx`, `apps/web/src/app/app.css`

---

## 1. Visual Alignment with Auth Pages

- **Backdrop & Width:** Inherits the neutral background from `AppShell`'s `<main id="container-appShellMain">` and uses a full-bleed fluid container (`w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6`) with no artificial `max-w-*` gutters, maximizing horizontal space for KPI cards and dense project tables.
- **Brand Identity:** Sidebar and Mobile Header render the canonical `BrandMark` (`bg-brand-700` + `3px` bottom `bg-safety-500` bar) identical to the Auth page header.
- **Heading Hierarchy:** App shell header uses `<span>` for the workspace or brand title so `PageHeader` owns the single semantic `<h1>` on the page.
- **Primary CTAs:** `+ Create project` and `Search` buttons share the same solid primary fill (`buttonVariants({ variant: "default" })`) and `rounded-lg` geometry as Auth submit buttons.

---

## 2. Portfolio Summary Strip (`data-testid="portfolio-summary"`)

- Use one `.velora-surface` with three columns from `md` up and stacked rows below it. Use 1px dividers between metrics.
- Keep the numeric values in the foreground color. Use brand, success and safety for the project, budget and actual cost icons respectively.
- Use bold tabular numerals, from `text-lg` on mobile to `xl:text-2xl`. Keep currency codes next to their amounts.
- **Portfolio Quick Links:** Styled with `.velora-chip-link` elevated pills (`Portfolio dashboard`, `Portfolio liquidity`) with directional arrow hover motion (`rtl:-scale-x-100`).

---

## 3. Search, Filter & Directory Table

- **Filter Toolbar:** `.velora-surface p-4 sm:p-5`, vertically centered search icon (`top-1/2 -translate-y-1/2`), `enterKeyHint="search"`, `min-h-11 sm:min-h-10` inputs/selects/buttons matching WCAG 1.4.11 `--input` contrast.
- **Desktop Table (`DataTable`):**
  - Container: `rounded-2xl border border-border/85 bg-card shadow-[var(--shadow-card)]`.
  - Rows: Subtle hover feedback (`hover:bg-muted/40 dark:hover:bg-muted/25`) on all rows.
  - Project Code: Monospace pill (`rounded-md bg-muted/75 px-2 py-0.5 font-mono text-xs`).
  - Row Action (`View`): Ghost button with brand tint hover (`hover:bg-brand-50 hover:text-primary`) and directional `ArrowUpRight` hover shift.
- **Mobile Project Cards (`< lg`):**
  - `.velora-surface p-4` with checked-state ring (`has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:ring-2 has-[[data-state=checked]]:ring-primary/15`).
- **Pagination:** Page indicator rendered as a bordered pill (`rounded-lg border border-border/75 bg-card px-2.5 py-1.5 text-xs font-medium tabular-nums`).
