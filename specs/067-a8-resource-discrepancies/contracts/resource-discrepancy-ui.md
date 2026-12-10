# UI & Localization Contract: Resource Discrepancies, Zero-vs-Unknown, & Changed-Source Feedback (`A.8.03`)

**Feature**: `067-a8-resource-discrepancies` (`A.8.03`) | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

All UI feedback MUST work seamlessly in Persian (FA / RTL) and English (EN / LTR), support full keyboard navigation, and convey status via explicit text and accessible labels rather than color alone (Constitution Principles III & VII).

---

## 1. Specialty Unit Section Forms (`apps/web/src/components/department/`)

### 1.1 Online Submission Idempotency (`section-activities.tsx`, `section-labor.tsx`, `section-machinery.tsx`, `section-materials.tsx`)
- Each form maintains a per-attempt `submitIdempotencyKey` (UUIDv4) generated when a new create submission starts, reused if the user clicks Submit twice or retries the same unchanged network request, and rotated/cleared once the server confirms creation or the user edits the form fields.
- Passed via `Idempotency-Key` header in `apps/web/src/app/lib/api/unit-reports.ts` create helpers.

### 1.2 Materials Section (`section-materials.tsx`)
- `transaction_type` selector offers all 4 localized options:
  - `receipt` (`رسید / وارده` / `Receipt`) — requires `warehouse_document_reference`
  - `consumption` (`مصرف` / `Consumption`) — requires `consumption_location`
  - `return` (`برگشتی` / `Return`) — document reference and location optional
  - `waste` (`ضایعات` / `Waste`) — document reference and location optional
- `quantity` input distinguishes:
  - Empty string `""` → submits `null` (unrecorded/unset) and displays `<UnsetQuantityBadge>` (`ثبت‌نشده` / `Unset`) in the table.
  - `"0"` or `"0.00"` → submits `0` (measured zero) and displays numeric `0` in the table.
  - Negative number → inline localized validation error (`quantity_must_be_positive`, with updated non-negative `>= 0` FA/EN message).
- Section counters summarize all 4 transaction types (`receipt`, `consumption`, `return`, `waste`) without conflating them.

### 1.3 Machinery Section (`section-machinery.tsx`)
- `operating_hours`, `stoppage_hours`, and `repair_hours` default to empty string `""` (not `"8.00"` or `"0.00"`).
- Empty string `""` serializes as `null` (unknown/unrecorded); `"0"` or `"0.00"` serializes as `"0.00"` (explicit measured zero).
- Table cells render `<UnsetQuantityBadge>` when `null`, and numeric `0.00` when explicitly `0`.
- Section footer totals never coerce unknown rows to `0`: if any row has `null` for an hour column, display an explicit unknown/incomplete indicator (`نامشخص / ثبت‌نشده` / `Unknown / Unset`) instead of a misleading `0.00` sum.

### 1.4 Activities & Labor Sections (`section-activities.tsx`, `section-labor.tsx`)
- `section-activities.tsx`:
  - Explicitly entered `"0"` / `"0.00"` submits `0` (measured zero, accepted per ratified `C02`) and displays numeric `0`.
  - Empty input submits `null` (unset/unrecorded) and displays `<UnsetQuantityBadge>`.
  - Negative values are rejected with localized error feedback (`quantity_must_be_positive` updated to state non-negative `>= 0`).
- `section-labor.tsx`:
  - Audit all section headers and totals so labor row sums are labeled clearly as recorded headcount / person-shifts (`جمع نفرات ثبت‌شده (نفر-شیفت)` / `Recorded headcount sum (person-shifts)`), never mislabeled as unique persons or `نفرروز`.

---

## 2. Project Daily Summary & Resource Reconciliation View (`DailyReportSummaryView.tsx`, `IncompletenessBanner.tsx`, & `LaborTab.tsx`)

### 2.1 Changed-Source / Drift Warning Banner (`IncompletenessBanner.tsx`)
- When `aggregation.snapshot_source_comparison === "changed"`:
  - Render an accessible alert banner (`role="alert"`, `data-testid="daily-report-source-drift-banner"`):
    - **FA**: `منابع گزارش (گزارش واحد یا سند انبار) پس از آخرین تجمیع تغییر کرده‌اند.`
    - **EN**: `Upstream sources (unit report or warehouse document) have changed since the last aggregation.`
  - On approved reports, explicitly inform the user that the approved snapshot remains locked and an authorized correction cycle is required to update official figures.

### 2.2 Materials Table & Reconciliation Details (`DailyReportSummaryView.tsx`)
- Fetch read-only `GET .../materials-reconciliation/` data via `useDailyReportMaterialsReconciliation(projectId, reportId)` and merge per `material_entry_id`.
- Main table (`summary-materials`) displays **ONLY** verified real receipts (`transaction_type === "receipt" && receipt_resolved === true`).
- Details panel (`summary-materials-details-panel`, toggled via keyboard-accessible button `summary-materials-details-toggle`) displays consumption (`issue`), `return`, `waste`, and unresolved receipts (including `quantity_unset` or `incompatible_unit` receipts) with distinct localized transaction-type labels, plus `grouped_summary` counters (`total_received`, `total_consumed`, `total_returned`, `total_waste`, and explicit `unknown_quantity_count` badge whenever `unknown_quantity_count > 0` instead of coercing unset rows to `0`).
- Quantity cell renders `<UnsetQuantityBadge>` whenever `quantity === null` (never blank or `0`), and numeric `0` whenever `quantity === 0`.
- Reconciliation cell (`data-testid="summary-material-reconciliation-{id}"`, `data-reconciliation-status="{status}"`) renders:
  - Non-color-only badge with icon/text + `aria-label` for `match`, `mismatch`, `insufficient_data`:
    - `match`: `مطابق با سند انبار` / `Matched with warehouse document`
    - `mismatch`: `مغایر با سند انبار` / `Mismatch with warehouse document` + inline comparison showing reported vs. document quantity (e.g., `گزارش‌شده: ۲۵ | سند: ۳۰` / `Reported: 25 | Document: 30`)
    - `insufficient_data` with `discrepancy_reason === "incompatible_unit"`: explicit unit-mismatch badge/subtext showing reported unit vs. document unit (`واحد اندازه‌گیری ناسازگار` / `Incompatible unit`)
    - `insufficient_data` (other reasons): `اطلاعات ناکافی` / `Insufficient data` with localized reason subtext (`مقدار ثبت‌نشده` / `Quantity unset`, `سند انبار یافت نشد` / `Warehouse document not found`, `شماره سند ثبت نشده` / `Document reference missing`)
  - Separate, clearly labeled advisory cross-check column/sub-row when `cross_check.global_balance != null`:
    - `data-testid="summary-material-advisory-balance-{id}"`
    - **FA**: `موجودی کل انبار (صرفاً راهنما): {{balance}}`
    - **EN**: `Global warehouse balance (advisory only): {{balance}}`
- Authorized Refresh Button (`data-testid="summary-materials-reconcile-refresh"`):
  - Shown ONLY when user has `edit_reports` AND report is editable (`draft` or `rejected` and `is_current`).
  - Hidden for read-only viewers, organizational observers, and locked/approved reports.
  - Triggers `POST .../materials-reconciliation/` and invalidates the report detail and reconciliation queries.

### 2.3 Machinery Summary Table (`DailyReportSummaryView.tsx`)
- Replace `r.operating_hours ?? "0.00"` (and stoppage/repair) with:
  - Numeric formatted value when non-null (explicit `0` renders `0.00`).
  - `<UnsetQuantityBadge>` (`data-testid="summary-machinery-hours-unset-{id}-{metric}"`) when `null` (including when cleared by `mixed_known_unknown_hours` or `hours_exceed_day_limit`).
- Whenever `r.conflict_flags?.length > 0`, render a keyboard-focusable, non-color-only conflict badge (`data-testid="summary-machinery-conflict-{id}"`) listing the localized conflict reason(s):
  - `conflicting_status`: `تعارض وضعیت تجهیز بین واحدها` / `Conflicting equipment status across units`
  - `hours_exceed_day_limit`: `مجموع ساعات ثبت‌شده بیش از ۲۴ ساعت` / `Combined reported hours exceed 24h`
  - `mixed_known_unknown_hours`: `ترکیب ساعت ثبت‌شده و نامشخص بین واحدها` / `Mixed recorded and unknown hours across units`
- For `machinery.type_summaries`, render `<UnsetQuantityBadge>` (or localized incomplete/conflict indicator) whenever a type summary hour metric is `null`, `hours_incomplete === true`, or `has_conflict === true` — never coercing unknown totals to `"0.00"`.

### 2.4 Labor Summary Labels & Actual Person-Hours (`DailyReportSummaryView.tsx` & `LaborTab.tsx`)
- Across both `DailyReportSummaryView.tsx` and `LaborTab.tsx`, multi-unit labor count headers and totals explicitly label summed counts as recorded headcount sum / person-shifts (`جمع نفرات ثبت‌شده (نفر-شیفت)` / `Recorded headcount sum (person-shifts)`), NEVER `نفرروز` or unique persons.
- Official person-hours displays numeric value ONLY when worked shifts exist and all worked shifts have recorded actual working durations (`actual_duration_hours`), and renders a localized unknown badge (`ثبت‌نشده / نامشخص` / `Unknown`) whenever worked shifts are absent or any worked shift duration is missing — never falling back to `standard_shift_hours`, never assuming 8 hours, and never coercing to `0.00`.

### 2.5 Locale Files (`apps/web/src/app/locales/fa.json` & `en.json`)
- Add all new keys under `dailyReports.summary.*`, `businessDepartment.unitReport.sections.materials.*` / `machinery.*` / `labor.*`, and updated non-negative `quantity_must_be_positive` validation text with complete parity between `fa.json` and `en.json` during Phase 2 so Phases 3–6 UIs can be verified bilingually as each story completes.
