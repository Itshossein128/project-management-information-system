# Design System Master File — Velora

> **LOGIC:** When building or refining a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Velora (Integrated Project Control Automation System)
**Generated:** 2026-07-23
**Updated:** 2026-12-29
**Category:** Civil / Construction Project-Control Enterprise Platform
**Aesthetic Philosophy:** *Engineering Precision meets Site Authority* — Swiss architectural title blocks, structural drafting clarity, and calm control-room density (never generic SaaS purple/neon or AI-generated gradients).
**Design Dials:** Variance `4/10` (Balanced) | Motion `3/10` (Subtle) | Density `8/10` (Dense)

---

## 1. Three-Layer Token Architecture

| Layer | Purpose | Source Files |
|-------|---------|--------------|
| **1. Primitives** | Raw perceptually-uniform OKLCH scales (`brand`, `accent`, `neutral`, `success`, `warning`, `danger`, `info`) | `apps/web/src/design/tokens/palette.css` |
| **2. Semantics** | Theme-switching surface, text, border, status, chart, and sidebar tokens (`:root` + `.dark`) | `apps/web/src/app/app.css` |
| **3. Components & Motifs** | Shadows, elevation, spacing, typography, z-index, structural rules, drafting grids, skeleton shimmer, tour & date-picker themes | `apps/web/src/design/tokens/effects.css`, `typography.css`, `construction.css`, `date-picker.css`, `tour.css` |
| **TypeScript Helpers** | Typed programmatic references (`palette`, `semantic`, `spacing`, `radius`, `elevation`, `motion`, `typography`, `zIndex`, `chartColor()`, `chartPalette()`) | `apps/web/src/design/tokens/index.ts` |

### Color Concept

Velora is a **civil/construction project-control** platform. Every color maps to an operational or physical site signal:

| Role | Meaning | Primitive Token | Approx Hex |
|------|---------|-----------------|------------|
| Brand / Primary | Steel slate — structure, engineering authority | `--palette-brand-600` | `#334155` |
| Accent / Highlight | Safety orange — site PPE signal, rare CTAs & active datum | `--palette-accent-600` | `#EA580C` |
| Success | On-track / approved / cash inflow | `--palette-success-600` | `#059669` |
| Warning | At-risk / caution / pending review / near-limit budget | `--palette-warning-600` | `#D97706` |
| Danger | Critical / overdue / overrun / destructive / cash outflow | `--palette-danger-600` | `#DC2626` |
| Info | In-progress / syncing / informational callouts | `--palette-info-600` | steel blue |
| Neutrals | Cool concrete surfaces & hairline dividers | `--palette-neutral-*` | slate-tinted |

### Token Usage Rules

1. **Always** use semantic Tailwind utilities (`bg-primary`, `bg-highlight`, `text-success-700`, `bg-danger-50`, `border-warning-300`, `bg-brand-*`, `bg-safety-*`).
2. **Never** hardcode default Tailwind hues (`emerald-*`, `blue-*`, `red-*`, `amber-*`, `purple-*`) or raw `#hex` in components or Recharts series.
3. **Charts** must resolve colors via `chartColor("brand" | "success" | "danger" | …)` or `var(--chart-N)`.
4. **CSS `color-mix()`** with neutral or transparent tones **MUST** use `in oklab` (never `in oklch`), avoiding Chromium's powerless-hue pink/magenta tint shift on low-chroma neutrals.
5. **Forced Colors Mode (`@media (forced-colors: active)`)**: Structural surfaces (`.velora-surface`, `.velora-kpi-card`, `.velora-title-block`), signal rules, and skeletons define explicit system-color border/outline fallbacks so high-contrast mode remains fully legible.

---

## 2. Signature Architectural Motifs

These bespoke structural motifs distinguish Velora from generic SaaS templates:

1. **Canonical Brand Mark (`BrandMark`):** Steel-slate architectural badge (`bg-brand-700`, dark `bg-brand-600`) with `ring-1 ring-inset ring-white/15`, bold white `"V"` mark, and a `3px` bottom `bg-safety-500` site-signal strip.
2. **Structural Signal Rule (`.velora-structural-rule`):** A crisp `3px` steel-slate top rule anchored by a `64px` (`4rem`) `safety-500` inline-start datum segment (flips automatically in RTL). Used on `AuthPage`, `Card` (`variant="accent" | "blueprint"`), `Dialog`, `Modal`, `Drawer`, `AlertDialog`, and `StatStrip` (`accent`).
3. **Drafting Sheet Texture (`.velora-drafting-grid` & `.velora-blueprint-grid`):** Subtle engineering dot/orthogonal grid with radial fade vignette, paired with architectural corner registration ticks in `EmptyState`, `AuthPage`'s `ConstructionSite` frame, and `Card variant="blueprint"`.
4. **Engineering Title Blocks (`StatStrip` / `StatItem` / `CodeBadge`):** `1px` hairline-divided specification grids (`gap-px bg-border/80`), tabular numerals, `<bdi dir="ltr">` numeric isolation, and monospace blueprint code stamps (`PRJ-1404-07`, `WBS 1.2.4`, `REV-03`).
5. **EVM Dual-Track Meter (`PlannedActualBar`):** Actual execution fill + vertical **Planned Baseline datum needle** + variance badge (`+4.4%` / `-6.8%`) + textual breakdown (WCAG 1.4.1 non-color-only compliance).
6. **Axonometric Construction Motion (`ConstructionSite`, `ConstructionLoading`, `LoadingMark`):** Animated tower-crane frame for page/session loading and three stacked structural slabs (`LoadingMark`) for buttons and inline indicators — all static under `prefers-reduced-motion: reduce`.

---

## 3. Typography & Bilingual RTL/LTR Craft

- **Persian (`fa`, RTL, default):** `Vazirmatn` (`--font-persian`), `letter-spacing: 0em` (`--tracking-tight: 0em` under `html:lang(fa)`).
- **English (`en`, LTR):** `Inter` (`--font-latin`), `--tracking-tight: -0.02em`.
- **Tabular Numerals:** Apply `tabular-nums` and `<bdi dir="ltr">` on KPI values, SPI/CPI indices, monetary figures, dates, and engineering codes so digits align cleanly and negative signs never flip in RTL.
- **Persian Anti-Breakage Rules:**
  - Never apply `uppercase` or positive `letter-spacing` (`tracking-wide` / `tracking-wider`) to Persian text; prefix with `ltr:uppercase ltr:tracking-wide` for English-only labels.
  - Never let `font-mono` bleed into Persian `::before` pseudo-elements.
  - For empty RTL inputs that accept mixed/LTR content, use `dir={value ? "auto" : undefined}` so Persian placeholders stay right-aligned.

| Token | Value | Usage |
|-------|-------|-------|
| `--text-display` | `2.25rem` (36px) | Executive display figures |
| `--text-kpi` | `1.875rem` (30px) | Primary KPI numerals (`.text-kpi`) |
| `--text-page-title` / `-lg` | `1.25rem` → `1.5rem` | Single semantic `<h1>` per route (`.text-page-title`) |
| `--text-section-title` | `1.125rem` (18px) | Card & section headings (`.text-section-title`) |
| `--text-body` | `0.875rem` (14px) | Standard body copy & controls |
| `--text-table` | `0.8125rem` (13px) | Dense data grid cells (`.text-table`) |
| `--text-caption` / `--text-code` | `0.75rem` (12px) | Helpers, timestamps, `CodeBadge` |
| `--text-overline` | `0.6875rem` (11px) | Micro metadata & eyebrows |

---

## 4. Spacing, Radii, Elevation & Motion

- **Spacing Scale (Dense Dashboard):** `--space-xs: 2px`, `--space-sm: 4px`, `--space-md: 8px`, `--space-lg: 12px`, `--space-xl: 16px`, `--space-2xl: 24px`, `--space-3xl: 32px`.
- **Base Radius:** `--radius: 0.625rem` (`10px`) → `sm` (`6px`), `md` (`8px`), `lg` (`10px`), `xl` (`14px`), `2xl` (`18px`).
- **Elevation:** Steel-slate-tinted layered shadows (`--shadow-xs`, `--shadow-card`, `--shadow-card-hover`, `--shadow-md`, `--shadow-lg`, `--shadow-xl`, `--shadow-inset`).
- **Motion:** `150ms` (`--duration-fast`), `200ms` (`--duration-normal`), `300ms` (`--duration-slow`); easing `--ease-standard`, `--ease-emphasized`, `--ease-spring`. All motion honors `@media (prefers-reduced-motion: reduce)`.

---

## 5. Form, Input & Accessibility Standards

- **Input Border Contrast (WCAG 1.4.11):** `--input` maintains ≥ 3:1 non-text contrast against `--card` (`oklch(0.65 0.016 250)` light / `oklch(1 0 0 / 0.22)` dark).
- **Touch Targets & Anti-Zoom:** `min-h-11` (44px) / `min-h-12` (48px) on mobile (`< 640px`), stepping to `h-9` (36px) on desktop tables/filters; `text-base sm:text-sm` prevents iOS Safari auto-zoom.
- **Validation Lifecycle:** Validate edited fields on `blur` and `submit`; clear errors on `input` once valid; programmatically `.focus()` the first invalid field on failed `submit`.
- **Non-Color Cues (WCAG 1.4.1):** Always pair semantic colors with icons (`AlertCircle`, `CheckCircle2`, `HardHat`) and explicit text labels. Separate global banners (`.auth-alert`, `Alert`) from compact inline errors (`.field-error`) and persistent hints (`.field-hint`).
- **Single `<h1>` Rule:** The active route owns the page's single `<h1>` (`PageHeader`). Shell headers render `<span>` titles.

---

## 6. Page & Pattern Specifications

- Complete Component Catalog & API Matrix: [`design-system/pages/components.md`](../pages/components.md)
- Authentication (Setup, Login, Register, Forgot/Reset Password): [`design-system/pages/auth.md`](../pages/auth.md)
- Projects Directory & Portfolio Summary (`/projects`): [`design-system/pages/projects.md`](../pages/projects.md)
- Project Overview & Executive KPIs (`/projects/:projectId/overview`): [`design-system/pages/project-overview.md`](../pages/project-overview.md)
- Daily Reports & Specialty Units (Mobile-First Field Ops): [`design-system/pages/daily-reports.md`](../pages/daily-reports.md)
- WBS, Schedule & EVM Progress: [`design-system/pages/wbs-and-schedule.md`](../pages/wbs-and-schedule.md)
- Financial Control, Contracts & Procurement: [`design-system/pages/financial-and-procurement.md`](../pages/financial-and-procurement.md)

---

## 7. Anti-Patterns (Strictly Avoid)

- Generic AI purple/pink gradients or glowing aurora blobs on operational screens
- Hardcoded Tailwind default hues (`emerald-*`, `blue-*`, `red-*`, `amber-*`, `purple-*`) or `#hex` in components/charts
- Emoji used as structural UI icons (always use `lucide-react` or `@/components/icons`)
- `color-mix(in oklch, ...)` with neutral or transparent colors
- `uppercase` or positive `tracking-*` on Persian text
- Unclipped `overflow-hidden` on cards/containers hosting dropdowns or date pickers (use `overflow-x-clip`)
