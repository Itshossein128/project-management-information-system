# Velora Brand & Visual Identity Guidelines

## Product

**Velora** — Integrated Project Control Automation System for civil & construction projects.
Visual direction: **Engineering Precision meets Site Authority** — steel structure, site safety, architectural title blocks, and calm control-room clarity.

## Palette Story (OKLCH)

| Signal | Color | Token Scale | Why it fits |
|--------|-------|-------------|-------------|
| Structure | Steel slate | `brand-*` | Concrete, rebar, engineering drawings, control-room chrome |
| Attention | Safety orange | `safety-*` / `accent-*` | Construction site PPE / hazard marking; active datum & rare CTAs |
| On track | Operational green | `success-*` | Progress, approvals, cash inflow, HSE compliance |
| Caution | Site amber | `warning-*` | Delays, pending review, budget near limit |
| Critical | Safety red | `danger-*` / `destructive` | Overdue, overruns, risk flags, cash outflow |
| In progress | Steel blue | `info-*` | Informational callouts, syncing, active work |
| Surfaces | Cool concrete | `neutral-*` | Calm figure-ground separation in light & dark themes |

## Signature Architectural Motifs

- **BrandMark:** Steel-slate badge (`bg-brand-700` / dark `bg-brand-600`) with bold `"V"` and `3px` bottom `bg-safety-500` site-signal bar.
- **Structural Signal Rule (`.velora-structural-rule`):** `3px` steel + `safety-500` inline-start top bar on Auth cards, Blueprint cards, Dialogs, Drawers, and AlertDialogs.
- **Drafting Sheet (`.velora-drafting-grid`):** Subtle engineering dot matrix + corner registration ticks on Empty States and Blueprint surfaces.
- **Engineering Title Block (`StatStrip`, `CodeBadge`):** `1px` hairline-divided specification panels and monospace LTR engineering code stamps.
- **Axonometric Construction Loading (`ConstructionSite`, `LoadingMark`):** Tower-crane frame and three stacked slabs instead of generic spinners.

## Implementation Sources of Truth

- Primitives: `apps/web/src/design/tokens/palette.css`
- Elevation, Motifs & Motion: `apps/web/src/design/tokens/effects.css`, `typography.css`, `construction.css`
- Semantics + Tailwind: `apps/web/src/app/app.css`
- TS Helpers: `apps/web/src/design/tokens/index.ts` (`palette`, `semantic`, `spacing`, `elevation`, `chartColor()`)
- UI Primitives Barrel: `apps/web/src/components/ui/index.ts`
- Master UX Rules & Page Specs: `design-system/velora/MASTER.md` & `design-system/pages/`
- Live Storybook: `pnpm --filter web storybook`

## Do / Don't

**Do** use `bg-brand-*`, `bg-safety-*`, `bg-success-*`, `bg-warning-*`, `bg-danger-*`, `bg-info-*`, `bg-neutral-*`, semantic tokens (`primary`, `highlight`, `destructive`, `muted`), and shared primitives from `@/components/ui`.

**Don't** introduce raw Tailwind default hues (`emerald-*`, `blue-*`, `red-*`, `amber-*`, `purple-*`), hardcoded `#hex` values in components or Recharts series, emoji as UI icons, or `color-mix(in oklch, ...)` with neutrals (use `in oklab`).
