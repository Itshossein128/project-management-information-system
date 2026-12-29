# Velora Component Catalog & Specification Matrix

> **Source:** `apps/web/src/components/ui/index.ts`, `apps/web/src/components/layout/`, `apps/web/src/components/progress/`, `apps/web/src/components/form/`
> **Live Storybook:** `pnpm --filter web storybook` (`http://localhost:6006`)
> **Inherits:** [`design-system/velora/MASTER.md`](../velora/MASTER.md)

---

## 1. Actions & Selection Primitives

| Component | Import | Key Variants / Props | Architectural Role |
|-----------|--------|----------------------|--------------------|
| `Button` | `@/components/ui/button` | `default`, `safety`, `success`, `blueprint`, `subtle-destructive`, `destructive`, `outline`, `secondary`, `ghost`, `link` · `loading` (`LoadingMark`) · `xs \| sm \| default \| lg \| icon*` | Primary, site-signal, approval, and engineering tool actions with tactile top highlight & press micro-scale |
| `DropdownMenu` | `@/components/ui/dropdown-menu` | `Item`, `CheckboxItem`, `RadioItem`, `Sub`, `Shortcut`, `variant="destructive"` | Row-level document actions & overflow menus (RTL-safe submenus & keyboard shortcuts) |
| `Toggle` / `ToggleGroup` | `@/components/ui/toggle`, `toggle-group` | `default`, `outline` · `spacing` | Compact view switches (table vs. board, language switcher) |
| `Checkbox` | `@/components/ui/checkbox` | `checked \| false \| "indeterminate"` | Table bulk selection, permission matrices, form checks |
| `Switch` | `@/components/ui/switch` | `size="sm \| default"`, `tone="brand \| safety \| success"` | Feature flags, active/inactive toggles, offline settings |
| `RadioGroup` / `RadioCard` | `@/components/ui/radio-group` | `RadioGroupItem`, `RadioCard` (`icon`, `badge`, `title`, `description`) | Wizard step choices (contract type, procurement mode, reporting cadence) with inline-start safety-orange active bar |
| `Slider` | `@/components/ui/slider` | `tone="brand \| safety \| success \| warning \| danger"` | Subcontractor evaluation scores, sensitivity analysis, weight tuning |

---

## 2. Surfaces, Structure & Technical Metadata

| Component | Import | Key Variants / Props | Architectural Role |
|-----------|--------|----------------------|--------------------|
| `Card` | `@/components/ui/card` | `variant="default \| elevated \| muted \| interactive \| accent \| blueprint"` · `accentTone` | Primary surface primitive; `blueprint` pairs the 3px `.velora-structural-rule` with `.velora-drafting-grid` header wash |
| `StatStrip` / `StatItem` | `@/components/ui/stat-strip` | `columns={2 \| 3 \| 4 \| 5}`, `accent`, `tone`, `unit`, `numeric` | Engineering title-block specification strip (`1px` hairline grid, `<bdi dir="ltr">` numerals) |
| `CodeBadge` | `@/components/ui/code-badge` | `variant="default \| brand \| safety \| outline"`, `size="xs \| sm \| md"`, `prefix`, `copyable` | Monospace engineering stamps (`PRJ-1404-07`, `WBS 1.2.4`, `IPC-014`, `REV-03`) |
| `Separator` | `@/components/ui/separator` | `variant="solid \| dashed \| structural"`, `label`, `labelAlign` | Hairline dividers, labeled form section dividers, and full structural rules |
| `Tabs` | `@/components/ui/tabs` | `TabsList variant="default \| line \| pills"` · `horizontal \| vertical` | Recessed track (`default`), structural bottom rail with `safety-500` datum (`line`), and filter strip (`pills`) |
| `Accordion` / `Collapsible` | `@/components/ui/accordion`, `collapsible` | Inline-start `safety-500` active indicator on open items | Expandable dossiers, WBS trees, and mobile filter panels |
| `PageHeader` & `Breadcrumb` | `@/components/layout/page-header` | `eyebrow`, `code`, `badge`, `icon`, `accent`, `actions` | Owns the route's single semantic `<h1>`; optional structural start rule |

---

## 3. Telemetry, Status & Progress

| Component | Import | Key Variants / Props | Architectural Role |
|-----------|--------|----------------------|--------------------|
| `Badge` | `@/components/ui/badge` | `brand`, `safety`, `success`, `warning`, `danger`, `info`, `neutral`, `outline` · `size="sm \| md"` · `dot` · `icon` | Status chips for projects, daily reports, contracts, and approvals |
| `StatusBeacon` | `@/components/ui/status-beacon` | `live \| active \| safety \| warning \| critical \| syncing \| idle`, `pulse`, `label` | Live site / control-room operational indicator (always paired with text) |
| `Progress` | `@/components/ui/progress` | `tone`, `size="xs \| sm \| md \| lg"`, `showScale`, `striped` | Calibrated progress bar with optional 25/50/75 ticks and concrete hatch |
| `PlannedActualBar` | `@/components/ui/progress` | `actual`, `planned`, `label`, `compact`, `showScale` | Dual-track EVM & schedule bar with vertical planned baseline datum needle & variance chip |
| `KPICard` | `@/components/progress/KPICard` | `icon`, `iconTone`, `accentClass`, `progress`, `trend`, `interactive` | Executive dashboard & portfolio metric tiles with drill-down affordance |
| `WorkflowStepper` | `@/components/ui/workflow-stepper` | `orientation="horizontal \| vertical"`, `compact`, `onStepClick`, 5 step states | Approval, procurement, and project lifecycle milestone rail with active safety-orange beacon |
| `Avatar` / `AvatarGroup` | `@/components/ui/avatar` | `shape="architectural \| circle"`, `tone`, `size`, `status`, `max` | Stamped initials & team rosters across headers, project overviews, and WBS owners |

---

## 4. Feedback, Overlays & Loading

| Component | Import | Key Variants / Props | Architectural Role |
|-----------|--------|----------------------|--------------------|
| `Alert` | `@/components/ui/alert` | `default`, `safety`, `info`, `success`, `warning`, `destructive` · `AlertAction` | 3px inline-start signal banner for operational notices, HSE warnings, and errors |
| `ToastProvider` / `useToast` | `@/components/ui/toast` | `success`, `error`, `warning`, `info` · `action` (SVG countdown undo ring) | Transient notifications & 10-second undoable actions |
| `Dialog` / `Modal` | `@/components/ui/dialog`, `@/components/overlay/modal` | `accentTone="brand \| danger \| success \| warning \| info \| none"` | Centered focus-trapped modals topped with `.velora-structural-rule` and backdrop blur |
| `AlertDialog` | `@/components/ui/alert-dialog` | `tone="danger \| warning \| success \| brand"` | Destructive delete, baseline lock, and irreversible approval confirmations |
| `Drawer` | `@/components/ui/drawer` | Slide-in from inline-end (`end-0`), structural top rule, sticky header/footer | Secondary creation/edit inspectors (members, activities, weather logs) |
| `Popover` & `Tooltip` | `@/components/ui/popover`, `tooltip` | Elevated popover chrome; high-contrast `brand-900` dark tooltip | Quick menus, notifications, icon button hints |
| `EmptyState` / `AccessDenied` / `NotFoundState` | `@/components/layout/empty-state` | `variant="default \| blueprint \| compact"` | Drafting-grid canvas with architectural corner registration ticks |
| `ConstructionLoading` / `LoadingMark` | `@/components/ui/loading` | `fullScreen` axonometric crane; 3-slab inline mark | Domain-native loading states (never generic spinners) |
| `Skeleton` & Presets | `@/components/ui/skeleton` | `Skeleton`, `SkeletonText`, `SkeletonCard`, `SkeletonKpiGrid`, `SkeletonTable` | Concrete-slate directional shimmer (reduced-motion safe) |
| `Table` & `DataTable` | `@/components/ui/table`, `data-table` | `density="comfortable \| compact"`, `striped`, mobile card stacking | Dense desktop grids with safety-orange selected-row bar + mobile card fallback |
