# Design System Master File

> **LOGIC:** When building a specific page, first check `design-system/pages/[page-name].md`.
> If that file exists, its rules **override** this Master file.
> If not, strictly follow the rules below.

---

**Project:** Velora (Integrated Project Control Automation System)
**Generated:** 2026-07-23
**Updated:** 2026-12-12
**Category:** Construction / project-control enterprise dashboard
**Design Dials:** Variance 4/10 (Balanced) | Motion 3/10 (Subtle) | Density 8/10 (Dense)

---

## Global Rules

### Color concept

Velora is a **civil/construction project-control** platform. Colors must feel like
steel structure, site safety, and operational status — not generic SaaS purple/blue.

| Role | Meaning | Token | Approx hex |
|------|---------|-------|------------|
| Brand / Primary | Steel slate — structure, authority | `--palette-brand-600` | `#334155` |
| Accent / CTA highlight | Safety orange — site signal | `--palette-accent-600` | `#EA580C` |
| Success | On-track / approved / inflow | `--palette-success-600` | `#059669` |
| Warning | At-risk / caution / pending | `--palette-warning-600` | `#D97706` |
| Danger | Critical / overdue / outflow | `--palette-danger-600` | `#DC2626` |
| Info | In-progress / informational | `--palette-info-600` | steel blue |
| Neutrals | Cool concrete surfaces | `--palette-neutral-*` | slate-tinted |

**Source of truth:** `apps/web/src/design/tokens/palette.css`  
**Semantic mapping:** `apps/web/src/app/app.css`  
**Charts:** `chartColor()` / `chartPalette()` from `@/design/tokens`

### Usage rules

1. Prefer semantic Tailwind utilities: `bg-primary`, `text-success-700`, `bg-danger-50`, `border-warning-300`.
2. Prefer palette scales for soft status chips: `bg-success-100 text-success-800`.
3. Never hardcode Tailwind default hues (`emerald-*`, `blue-*`, `red-*`, `#hex`) in UI or charts.
4. Charts must resolve colors via `chartColor("success" | "danger" | …)` or `var(--chart-N)`.
5. Avoid purple, neon glow, and off-palette decorative gradients.

### Typography

- Persian: Vazirmatn (`--font-persian`)
- Latin: Inter (`--font-latin`)
- Keep existing app fonts (do not switch to Fira for product UI)

### Spacing (dense dashboard)

| Token | Value |
|-------|-------|
| `--space-xs` | `2px` |
| `--space-sm` | `4px` |
| `--space-md` | `8px` |
| `--space-lg` | `12px` |
| `--space-xl` | `16px` |
| `--space-2xl` | `24px` |
| `--space-3xl` | `32px` |

### Style

- Soft UI Evolution: subtle depth, clear contrast, WCAG AA
- Motion: 150–300ms, subtle route/hover only (always respect `prefers-reduced-motion`)
- Density: compact tables and KPI grids; comfortable `44px–48px` controls on auth and mobile forms

### Form & Input Standards

- **Input Border Contrast (WCAG 1.4.11):** `--input` must maintain ≥ 3:1 non-text contrast against `--card` (`oklch(0.65 0.016 250)` in light mode; `oklch(1 0 0 / 0.24)` in dark mode).
- **Placeholders:** Use subtle placeholder opacity (`placeholder:text-muted-foreground/70`) so hints never look like prefilled values. Never replace visible `<label>` elements with placeholders.
- **Touch Targets & Typography:** Form inputs and primary submit buttons use `min-h-11` (44px) on desktop and `min-h-12` (48px) on mobile (`< 640px`), with `16px` (`text-base`) input font size on mobile to prevent iOS zoom. Inline links must include vertical padding (`py-1.5`) for comfortable tapping.
- **Validation Timing:** Validate edited fields on `blur` and on `submit` (never prematurely on first keystroke); clear field errors on `input` as soon as the value becomes valid; move keyboard focus to the first invalid field on failed `submit`.
- **Non-Color Error Cues:** Pair destructive color tokens with icons (`AlertCircle`) and distinct component patterns:
  - `.auth-alert` — full-width bordered banner for global/server errors (`role="alert"`, `aria-live="assertive"`).
  - `.field-error` — compact inline message under a single input (`role="alert"`, linked via `aria-describedby` + `aria-invalid="true"`).
  - `.field-hint` — persistent helper text linked via `aria-describedby`.
- **Autofill & Keyboards:** Always provide `autocomplete` (`username`, `current-password`, `new-password`, `tel`, `given-name`, `family-name`), `enterKeyHint` (`next` / `done`), `inputMode`, and disable text correction (`autoCorrect="off"`, `autoCapitalize="none"`, `spellCheck={false}`) on identifier, phone, and password fields.

### Brand Mark & Surfaces

- **Canonical Brand Mark (`BrandMark`):** Steel-slate badge (`bg-brand-700`, dark `bg-brand-600`) with `ring-1 ring-inset ring-white/15`, bold white `"V"` lettermark, and a `3px` bottom `bg-safety-500` site-signal strip. Used identically in Auth header, Sidebar, and Mobile Header (`apps/web/src/components/BrandMark.tsx`). Never use diagonal `brand → safety` background gradients on the mark.
- Use `rounded-xl border border-border bg-card` and `var(--shadow-card)` on shared surfaces. Reserve solid orange rules for active navigation and report headings.
- Use the brand color for counts, success for budget and safety for actual cost. In the portfolio strip, apply these colors to the icons.
- Use `.velora-chip-link` for quick actions.
- The active route owns the page's single `<h1>`. The shell uses a span for the workspace label on desktop and the brand name on mobile.

### Loading

- `ConstructionLoading` displays an axonometric frame and a moving crane. Use `fullScreen` for session and setup checks and the smaller default inside report content. The localized status is announced once. Keep the drawing decorative.
- Use the `loading` prop on shared buttons. For native controls and compact status rows use `LoadingMark` with a text label. Keep layout-specific skeletons for known data shapes.
- The request controls visibility. Never wait for the end of the animation. Both marks stay still when the user requests reduced motion.
- Preview all three sizes under `UI/Loading` in Storybook.

### Page Specifications

- Authentication (Login, Register, Forgot/Reset Password): [`design-system/pages/auth.md`](../pages/auth.md)
- Projects Directory & Portfolio Summary (`/projects`): [`design-system/pages/projects.md`](../pages/projects.md)
- Project Overview (`/projects/:projectId/overview`): [`design-system/pages/project-overview.md`](../pages/project-overview.md)

### Avoid

- AI purple/pink gradients
- Hardcoded Tailwind palette colors outside the design tokens
- Emoji as icons
- Inset marketing-card heroes on product chrome
- Styling all `[role="alert"]` elements identically (separates global banners from inline field errors)
