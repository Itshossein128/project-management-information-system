# Financial Control, Contracts & Procurement Specification

> **Scope:** `/projects/:projectId/costs`, `/projects/:projectId/contracts/*`, `/projects/:projectId/cash-flow`, `/projects/:projectId/economic`, `/projects/:projectId/procurement/*`
> **Inherits:** [`design-system/velora/MASTER.md`](../velora/MASTER.md)

---

## 1. Numeric & Currency Presentation

- All monetary figures, percentages, and quantities **MUST** use `tabular-nums` and `<bdi dir="ltr">` isolation so separators and negative signs remain legible in RTL Persian.
- Keep currency units adjacent to figures (`StatItem unit="میلیون ریال"`).
- Financial variance semantics:
  - **Inflow / Paid / Savings / Lowest Price:** `success-*` tokens
  - **Committed / Remaining / Pending Payment:** `warning-*` tokens
  - **Overrun / Cash Gap / Delay Slip:** `danger-*` tokens
  - **Baseline / Contracted Total:** `brand-*` or `foreground`

---

## 2. Procurement Workflow & Quote Comparison

- Requisition → Technical Review → RFQ Quotes → Selection → Purchase Order → Site Delivery progress renders via `WorkflowStepper` (horizontal on desktop, compact or vertical on detail drawers).
- Workshop-scoped requisitions use `Badge variant="safety"` (never off-palette `purple-*`).
- Quote comparison matrices highlight winning offers with `bg-success-50 dark:bg-success-950/30` and semantic badges (`منتخب` → `success`, `کمترین جمع` → `info`, `سریع‌ترین تحویل` → `warning`).

---

## 3. Charts & Economic Analytics

- All Recharts series (S-Curve, Cash Flow, Sensitivity Tornado, Monte Carlo, Performance Radar) resolve strokes and fills exclusively via `chartColor()` / `chartPalette()` from `@/design/tokens`.
- Pair every financial chart card with a `StatStrip` or `KPICard` summary row so screen-reader and mobile users have immediate numeric takeaways.
