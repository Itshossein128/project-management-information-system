# Daily Reports & Specialty Units Specification

> **Scope:** `/projects/:projectId/daily-reports`, `/projects/:projectId/daily-reports/:reportId/*`, specialty unit panels (Buildings, Electrical, Mechanical, Machinery, Warehouse, Security)
> **Inherits:** [`design-system/velora/MASTER.md`](../velora/MASTER.md)
> **Primary Viewport:** 375×812 Mobile (Persian RTL) + Desktop Control Room

---

## 1. Field-First Mobile Ergonomics

1. **Touch Targets:** Every action button, tab trigger, and inline row control uses `min-h-10` or `min-h-11` on mobile (`< 640px`), stepping down to `sm:min-h-8` on desktop.
2. **Anti-Zoom Fields:** All inputs, selects, and inline grid editors apply `text-base sm:text-sm` to prevent iOS Safari zoom.
3. **Dropdown Clipping Safety:** Cards and panels containing `ExecutionLocationSelect`, `CreatableSelect`, or `JalaliDatePicker` use `overflow-x-clip` rather than `overflow-hidden`.
4. **Offline & Sync Visibility:** `OfflineIndicator` appears above `AppShellHeader` only when offline, syncing, or resolving conflicts. Per-row sync status uses semantic `Badge` / `StatusBeacon` cues.

---

## 2. Specialty Units Quick Bar & Editorial Header

- Daily report and specialty unit screens pair a leading structural accent bar (`PageHeader accent`) with the scrollable `SpecialtyUnitsQuickBar` using a `safety-500` active underline and smooth scroll-into-view.
- Use `StatStrip` for daily report metadata footers (report date, submission time, reviewer, approver) with tabular numerals and `<bdi dir="ltr">` timestamps.

---

## 3. Approval Lifecycle (`ApprovalStatusBar`)

- Workflow states (`draft` → `submitted` → `under_review` → `approved` / `rejected`) render using semantic `Badge` + `WorkflowStepper` semantics.
- Locked reports display an explicit `Lock` badge (`variant="outline"`) and disable editing inputs rather than hiding content.
- Rejection and correction-request actions use inline `Alert` (`variant="destructive"` / `"warning"`) or `AlertDialog` confirmations requiring explicit reason text (≥ 10 characters).

---

## 4. Responsive Tables (`.mobile-card-table-shell`)

- Below `680px` container width, tabular sections stack into clean vertical `.velora-surface` cards with Persian labels via `--col-label-N` CSS variables and `font-family: var(--font-sans); letter-spacing: normal;`.
