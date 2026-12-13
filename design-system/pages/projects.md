# Projects Directory Specification (`/projects`)

> **Scope:** `/projects` (Project list, portfolio summary KPIs, search/filter toolbar, desktop table, mobile cards)
> **Inherits:** [`design-system/velora/MASTER.md`](../velora/MASTER.md)
> **Aligned with:** [`design-system/pages/auth.md`](./auth.md)
> **Implementation:** `apps/web/src/app/routes/project-list.tsx`, `apps/web/src/components/BrandMark.tsx`, `apps/web/src/components/ui/data-table.tsx`, `apps/web/src/app/app.css`

---

## 1. Visual Alignment with Auth Pages

- **Backdrop & Width:** Inherits `.app-aurora` from `AppShell`'s `<main id="container-appShellMain">` and uses a full-bleed fluid container (`w-full min-w-0 px-4 py-5 sm:px-6 sm:py-6`) with no artificial `max-w-*` gutters, maximizing horizontal space for KPI cards and dense project tables.
- **Brand Identity:** Sidebar and Mobile Header render the canonical `BrandMark` (`bg-brand-700` + `3px` bottom `bg-safety-500` bar) identical to the Auth page header.
- **Heading Hierarchy:** App shell header uses `<span>` for the brand title so `PageHeader` owns the single semantic `<h1>` on the page.
- **Primary CTAs:** `+ Create project` and `Search` buttons share the same refined primary gradient + crisp dark-mode contrast (`buttonVariants({ variant: "default" })`) and `rounded-lg` geometry as Auth submit buttons.

---

## 2. Portfolio Summary Strip (`data-testid="portfolio-summary"`)

- **Grid:** Equal-width 3-column grid (`grid-cols-1 gap-3 md:grid-cols-3`) using `.velora-kpi-card` (`rounded-2xl`, `border-border/85`, `shadow-[var(--shadow-card)]`) so all KPI cards maintain balanced proportions across breakpoints.
- **Architectural Top Bar:** Each KPI card carries a `3px` top semantic accent strip (`absolute inset-x-0 top-0 h-[3px]`):
  - **Portfolio Projects:** `bg-brand-600` + `bg-brand-100/80 text-brand-700` icon badge (`FolderKanban`)
  - **Budget:** `bg-success-600` + `bg-success-100/80 text-success-700` icon badge (`Wallet`)
  - **Actual Cost:** `bg-safety-500` + `bg-safety-100/80 text-safety-700` icon badge (`ReceiptText`)
  - *Strict Rule:* Never use raw Tailwind `teal-*` or `orange-*` classes.
- **Typography:** `text-xl sm:text-2xl font-bold tracking-tight tabular-nums` with `rounded-md bg-muted px-2 py-0.5 text-xs font-semibold` currency pills.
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
