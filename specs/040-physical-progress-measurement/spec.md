# Feature Specification: Physical Progress Measurement, Strict Financial Governance, and Technical Approval Workflow

**Feature Branch**: `040-physical-progress-measurement`  
**Created**: 2026-10-28  
**Status**: Draft  
**Input**: User description: "یک feature منسجم برای «سیستم جامع پیکربندی روشهای سهگانه اندازهگیری پیشرفت فیزیکی (مقدارمحور، نقاط عطف وزنی، و مستندمحور)، اعتبارسنجی بلادرنگ احجام و ممانعت از عبور از سقف ۱۰۰٪ (No Clamping)، تفکیک و محاسبه شاخصهای ۴ گانه پیشرفت، استناد قطعی صورتوضعیتهای مالی (IPC) صرفاً به پیشرفت تأییدشده ناظر، و ایجاد جریان کاربری تأیید فنی مهندسی ناظر»"

---

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Configuration and Synchronous Validation of Physical Measurement Methods (Priority: P1)

As a project controls engineer or planning manager (Planner), I want to configure, validate, and officially approve one of the three physical measurement methods (`quantity_based`, `weighted_milestones`, `evidence_based`) for every work package and activity in the WBS before any progress can be entered, so that site progress reporting is governed by standardized engineering formulas and no activity can register progress arbitrarily.

**Why this priority**: Core governance gate (G02, G05, G06). Allowing progress entry on unapproved measurement methods causes silent calculation drops in background tasks, corrupts physical progress metrics, and introduces arbitrary non-standard progress figures into executive reports.

**Independent Test**: Can be tested by creating a WBS activity without an approved measurement method and attempting to submit manual or daily report progress (verifying immediate synchronous rejection with `400 measurement_not_approved`), then configuring a quantity method with unit, configuring a milestone method with exactly 100% weights, approving the method, and verifying successful progress logging.

**Acceptance Scenarios**:

1. **Given** an activity configured with the quantity-based method (`quantity_based`),  
   **When** the user enters a valid total estimated quantity (`total_estimated_quantity > 0`) and selects a measurement unit (`unit_id`),  
   **Then** the measurement basis is approved, and subsequent progress is calculated strictly as `(quantity_actual / total_estimated_quantity) * 100`.
2. **Given** an activity configured with the weighted milestones method (`weighted_milestones`),  
   **When** the user defines milestone steps whose weight percentages sum to an amount other than exactly 100% (e.g., 90% or 110%),  
   **Then** the system rejects the definition with error code `incomplete_measurement_basis`, and visually highlights the imbalance until the total equals 100%.
3. **Given** an activity configured with the evidence-based method (`evidence_based`),  
   **When** the user attempts to approve the measurement method without defining the required technical documentation rules or checklist specifications (`evidence_rules`),  
   **Then** the system rejects the approval with error code `incomplete_measurement_basis`.
4. **Given** an activity that lacks a currently approved measurement version (`ActivityMeasurementVersion`),  
   **When** any user attempts to submit manual progress (`POST progress/manual/`) or directly adds an execution row on a consolidated daily report (`POST daily-reports/{id}/activities/`),\
   **Then** the system immediately and synchronously rejects the request with HTTP 400 Bad Request, returning error code `measurement_not_approved` and the Persian message: «روش اندازه‌گیری این فعالیت هنوز تأیید نشده است».
   **And when** a Buildings (`buildings`) reporter adds or edits an execution row referencing that activity in the Buildings daily report (`POST/PATCH units/buildings/daily-reports/{id}/activities/`, nested `PATCH units/buildings/daily-reports/{id}/`, or offline sync v2),\
   **Then** the row is saved once in `pending_measurement_approval` readiness state with a clear next action («تعیین و تأیید روش اندازه‌گیری توسط دفتر فنی»), the unit report may be formally submitted (`submitted`), and final approval of **both** the unit report and any consolidated `DailyReport` containing that row is synchronously blocked until Technical Office (`approve_measurement`) approves a valid measurement method and all compatibility/ceiling checks pass.
5. **Given** a project planner creating or editing an activity in the WBS activity drawer (`activity-drawer.tsx`),  
   **When** the drawer opens,  
   **Then** the planner has direct access to the comprehensive Measurement Method Editor (`MeasurementEditor.tsx`), enabling the selection and configuration of all three methods with unit selection, dynamic milestone table, and evidence rules.

---

### User Story 2 - Strict Financial Governance in Interim Payment Certificates (IPC) via Approved Progress (Priority: P1)

As a contracts manager, financial officer, or supervising engineer, I want the automatic generation of Interim Payment Certificates (IPC) to calculate billable quantities and financial values exclusively based on supervisor-approved progress (`approved_progress_pct`), so that unverified contractor claims are never monetized or paid out before official engineering sign-off.

**Why this priority**: Critical financial integrity and claim prevention (G01). Currently, the system uses claimed progress (`actual_progress`) to generate IPC line items, enabling contractors to trigger payouts on disputed or unapproved quantities even if rejected by the site supervising engineer.

**Independent Test**: Can be tested by recording an activity with 50% claimed cumulative progress but only 40% supervisor-approved progress (or 0% approved), running the IPC auto-population routine (`auto_populate_ipc_items`), and asserting that the billable period volume and monetary amount reflect strictly the 40% approved progress (or 0 if unapproved), with an audit warning flagging any unapproved claimed progress.

**Acceptance Scenarios**:

1. **Given** an activity with claimed cumulative progress of 50% and supervisor-approved progress of 40% for the billing period,  
   **When** the system auto-populates IPC items for that contract period,  
   **Then** the payable quantity and financial amount are computed strictly using the 40% approved progress delta, completely ignoring the unapproved 10% claimed progress.
2. **Given** an activity with recorded daily/manual progress but without any supervisor technical approval (`approved_progress` is null or 0),  
   **When** the IPC auto-population runs,  
   **Then** the system sets the billable quantity (`qty_current`) and amount to zero (0), and issues a structured warning: «پیشرفت این فعالیت فاقد تأیید فنی مهندس ناظر است».
3. **Given** an approved IPC document,  
   **When** an auditor inspects the line item provenance,  
   **Then** the system presents the exact approved progress percentage, the supervising engineer's electronic signature timestamp, and the referenced technical approval record.

---

### User Story 3 - Synchronous Rejection of Progress Exceeding 100% (No Clamping) (Priority: P1)

As a supervising engineer and system administrator, I want the system to synchronously reject any progress entry (manual or daily report) that would cause cumulative physical progress to exceed 100% of the approved total estimated quantity, without automatically capping/clamping to 100%, so that physical quantity inflation is stopped at entry and contractors are required to submit formal quantity change orders.

**Why this priority**: Physical and contract scope compliance (G03). Silently clamping values to 100% masks over-execution and measurement errors, while deferring validation to background Celery tasks allows invalid daily reports to be approved without immediate user feedback.

**Independent Test**: Can be tested by taking an activity with 95% cumulative progress and submitting a daily report row or manual progress entry with 10% incremental volume (totaling 105%), verifying that HTTP 400 Bad Request with code `progress_exceeds_100` and the exact standardized Persian message is synchronously returned, and that the database records remain unchanged.

**Acceptance Scenarios**:

1. **Given** an activity with 95% cumulative physical progress and total estimated volume of 100 m³,  
   **When** a user submits a manual progress entry or daily report execution row claiming 10 m³ (bringing cumulative volume to 105 m³ / 105%),  
   **Then** the system synchronously rejects the request with HTTP 400 Bad Request, returning error code `progress_exceeds_100` and the exact message:  
   «مجموع پیشرفت نمی‌تواند از ۱۰۰٪ بیشتر شود؛ لطفاً مقادیر اصلاح شوند».
2. **Given** a rejected over-100% progress submission,  
   **When** inspecting the activity records,  
   **Then** the system has NOT clamped the cumulative progress to 100%, and the cumulative progress remains at its previous valid value (95%).
3. **Given** an activity that legitimately requires physical quantities beyond the original estimate,  
   **When** an authorized user submits and approves an official Quantity Change Order (`ActivityQuantityChange`) with a new total quantity,  
   **Then** subsequent progress entries up to the newly approved quantity ceiling (100% of the new total) are accepted.

---

### User Story 4 - Supervising Engineer Technical Approval Workflow in UI (Priority: P1)

As a supervising engineer (Resident Engineer / Supervising Consultant) with `approve_reports` permission, I want a dedicated, accessible UI action and modal dialog in the activity progress table to review claimed progress, specify the technically approved percentage, and attach engineering evidence references, while ensuring that site photos alone never substitute for official technical approval.

**Why this priority**: Operational completeness and separation of roles (G04). The backend technical approval endpoint currently exists but is orphaned with zero frontend UI trigger, preventing supervisors from executing technical approvals and leaving the "Approved %" column permanently blank or zero.

**Independent Test**: Can be tested by logging in as a user with `approve_reports` permission, navigating to `/projects/:projectId/progress`, clicking the "تأیید فنی پیشرفت" (Technical Approve) action button on an activity with pending progress, entering the verified percentage with test certificate references, and verifying that `approved_progress_pct` updates immediately. Conversely, submitting photo-only verification must be rejected with `photo_not_technical_approval`.

**Acceptance Scenarios**:

1. **Given** an authorized supervising engineer viewing the Activity Progress Table (`ActivityProgressTable.tsx`),  
   **When** they inspect an activity with recorded claimed progress,  
   **Then** a prominent action button labeled «تأیید فنی پیشرفت» (Technical Approve) is available in the row action menu.
2. **Given** a user without `approve_reports` permission (e.g., contractor field worker or read-only guest),  
   **When** viewing the Activity Progress Table,  
   **Then** the technical approval button is hidden or disabled with an explanatory tooltip.
3. **Given** a supervising engineer opening the Technical Approval dialog,  
   **When** they enter the verified progress percentage, attach technical references (e.g., concrete break test results, topographic survey sign-offs), and confirm approval,  
   **Then** the system calls the technical approval endpoint, records the supervisor's user ID and timestamp, updates `approved_progress_pct`, and updates the progress view in real time.
4. **Given** an approval submission where the basis is specified solely as photographic documentation (`basis: "photo"`),  
   **When** the request is submitted,  
   **Then** the system rejects the operation with HTTP 400 Bad Request, returning error code `photo_not_technical_approval` and message: «بارگذاری عکس به‌تنهایی معادل تأیید فنی نیست؛ تأیید صریح ناظر الزامی است».

---

### User Story 5 - Four-Way Progress Calculation and Period Physical Quantity Reporting (Priority: P2)

As an executive project manager or project controls engineer, I want the system to compute and display the complete 4-way progress breakdown—including period progress percentage (`period_progress_pct`), period physical quantity (`period_quantity`), cumulative progress percentage (`cumulative_progress_pct`), planned baseline percentage (`planned_progress_pct`), and approved percentage (`approved_progress_pct`) along with variance—so that executive reporting provides absolute physical transparency.

**Why this priority**: Reporting precision and milestone tracking (G06, G07). Currently, the breakdown API and UI omit the physical volume executed in the period (`period_quantity`), showing only percentages. Furthermore, activities measured via weighted milestones must be able to report progress across periodic cycles.

**Independent Test**: Can be tested by querying `GET progress/activities/?period_start=...&period_end=...` and verifying that the response contains `period_quantity` in the activity's unit of measurement, and verifying that `ActivityProgressTable.tsx` displays a dedicated "حجم دوره" column alongside the four progress percentages.

**Acceptance Scenarios**:

1. **Given** an activity with an approved quantity-based measurement method and unit (e.g., "متر مکعب"),  
   **When** three approved daily reports in the active week record 2 m³, 3 m³, and 5 m³ respectively,  
   **Then** the activity breakdown reports `period_quantity = 10` with unit "متر مکعب", and `period_progress_pct = 10%` (for a 100 m³ total).
2. **Given** the Activity Progress Table in the web frontend,  
   **When** the user views the table for any selected period,  
   **Then** the table displays distinct columns for:
     - حجم کل مصوب (Total Quantity)
     - حجم دوره (Period Quantity with Unit)
     - پیشرفت دوره٪ (Period Progress %)
     - پیشرفت تجمعی٪ (Cumulative / Claimed Progress %)
     - پیشرفت برنامه‌ای٪ (Planned Baseline %)
     - پیشرفت تأییدشده٪ (Approved Progress %)
     - انحراف از زمان‌بندی (Variance % with red/green status indicator)
3. **Given** an activity configured with weighted milestones (`weighted_milestones`),  
   **When** daily or periodic reports mark milestone steps as achieved,  
   **Then** the system increments period and cumulative progress by the exact sum of weights of the achieved milestones.

---

### Edge Cases

- **Zero Total Quantity in Draft Activity**: If an activity has `total_quantity = 0` or null, selecting the quantity-based method must prevent approval until a strictly positive quantity is specified.
- **Precision and Floating-Point Tolerances**: In the weighted milestone editor, floating-point sums between 99.99% and 100.01% are tolerated within `±0.01%` (or weights represented in basis points `0.0001` / decimal percentages `0-100`), but any sum outside this range must trigger `incomplete_measurement_basis`.
- **Approved Method Modification Locked**: Once a measurement method version is approved, direct inline modification of the active version is locked (`400 measurement_locked`). Any modification must be initiated via the formal method change workflow (`activities/{id}/measurement/change/`) requiring a documented justification (`reason`).
- **Retroactive Daily Report Approvals**: When an older daily report is approved out of chronological sequence, cumulative quantities must be recomputed across all subsequent reports to verify that cumulative totals at no point exceeded 100% of the approved volume.
- **Technical Approval Greater Than Claimed**: If a supervisor attempts to approve a progress percentage greater than the claimed cumulative progress without a recorded measurement basis, the system must require an explicit reason code or reject the submission.
- **Multiple Disciplinary Sub-Reports on the Same Activity in One Day**: When two sub-reports (e.g., Day Shift and Night Shift) log quantities for the same activity on the same day, the synchronous 100% ceiling check must evaluate the running cumulative sum of all approved and in-flight draft entries for that day.

---

## Requirements *(mandatory)*

### Functional Requirements

#### Physical Measurement Methods & Configuration (US-PR-01, G05, G06)
- **FR-001**: The system MUST support exactly three mutually exclusive measurement methods for any WBS activity, identified by standardized string enums:
  1. `quantity_based`: Units complete based on ratio of executed volume to total estimated volume.
  2. `weighted_milestones`: Discrete milestone steps with assigned weight percentages summing to 100%.
  3. `evidence_based`: Qualitative or document-based progression governed by engineering rules and supervisor verification.
- **FR-002**: For `quantity_based` activities, the system MUST require both a strictly positive total estimated quantity (`total_quantity > 0`) and a valid measurement unit reference (`unit_id`) before the measurement method can be approved.
- **FR-003**: For `weighted_milestones` activities, the system MUST require at least one milestone step and enforce that the sum of milestone weights equals exactly 100% (within a tolerance of ±0.01%). If the sum differs, the system MUST reject approval with error code `incomplete_measurement_basis`.
- **FR-004**: For `evidence_based` activities, the system MUST require a non-empty technical rules specification (`evidence_rules`) before approval.
- **FR-005**: The system MUST maintain version history for measurement methods (`ActivityMeasurementVersion`). Once a version is approved, direct modification MUST be rejected with error code `measurement_locked`, requiring the user to submit a method change request with a mandatory documented justification (`reason`).
- **FR-006**: The WBS Activity Drawer (`activity-drawer.tsx`) and the standalone Measurement Editor (`MeasurementEditor.tsx`) MUST provide a unified, bilingual interface to configure, review, and approve measurement definitions, including dynamic addition/removal of milestones with real-time weight summation indicators.

#### Synchronous Progress Validation Gate & Approved Workflow A2 (US-PR-01, US-PR-03, G02, G03, CR-040-01)
- **FR-007**:
  - For **manual progress** (`POST progress/manual/`), **direct execution rows on consolidated daily reports** (`POST/PATCH daily-reports/{id}/activities/`), and **all non-buildings specialty unit reports** (`electrical`, `mechanical`, etc.), the system MUST synchronously validate the existence of an active, approved measurement version (`ActivityMeasurementVersion`), unit compatibility, and the exact 100% cumulative ceiling at row/record creation or update.
  - For **Civil / Buildings unit daily reports (`unit == 'buildings'`, گزارش ابنیه)** — the sole approved scope of Workflow A2 — the system MUST allow saving and editing an execution row once (consistently across `POST/PATCH units/buildings/daily-reports/{id}/activities/`, nested `PATCH units/buildings/daily-reports/{id}/`, and offline sync v2) and formally submitting (`submitted`) the unit report even when the referenced activity does not yet have an approved measurement version. Such rows MUST be exposed with readiness status `pending_measurement_approval` («در انتظار تأیید روش اندازه‌گیری») and explicit next action for Technical Office, and MUST NOT contribute to physical progress (`ActivityProgress`) or IPC calculations prior to `DailyReport.APPROVED`.
  - The system MUST synchronously and atomically validate every activity-linked row during **both** final approval transitions: `approve_unit_report` (`POST units/{unit}/daily-reports/{id}/approve/`) and `approve_report` (`POST daily-reports/{id}/approve/`), under row/project transaction lock so invalid reports can never be approved and concurrent/duplicate requests never double-apply quantities.
- **FR-008**:
  - On `POST progress/manual/`, `POST/PATCH daily-reports/{id}/activities/`, and non-buildings unit activity writes (`POST/PATCH units/{unit}/daily-reports/{id}/activities/` or nested `PATCH` for `unit != 'buildings'`), referencing an activity without an approved `ActivityMeasurementVersion` or exceeding the exact 100% ceiling MUST be synchronously rejected with **HTTP 400 Bad Request** and error code `measurement_not_approved` / `measurement_unit_mismatch` / `progress_exceeds_100`.
  - On `POST units/{unit}/daily-reports/{id}/approve/` and `POST daily-reports/{id}/approve/`, if any active linked row lacks an approved `ActivityMeasurementVersion`, has an incompatible unit for a `quantity_based` method (`measurement_unit_mismatch`), has invalid milestone references (`invalid_milestone_reference`), or strictly exceeds the 100% approved cumulative ceiling (`progress_exceeds_100` via exact `Decimal` comparison `cumulative > effective_total`, zero slack above 100%), the server MUST synchronously reject the approval with **HTTP 400 Bad Request** (while section contract schema/scope errors on `POST/PATCH units/{unit}/daily-reports/{id}/activities/` remain **HTTP 422 Unprocessable Entity** per `contracts/progress-rejection.md`). The report MUST remain in its trackable pre-approval status (e.g., `submitted` / `under_review`), the user's entered quantity MUST be preserved untouched for correction, and the structured error payload MUST identify each blocking row (`row_id`, `row_number`, `activity_id`, `activity_name`), the failure reason (`code`, `message`), and the explicit correction path (`next_action`, `correction_path`).
- **FR-008b (Technical Office Dedicated Measurement Permission)**:
  - Approving an activity measurement method (`POST activities/{id}/measurement/approve/`) MUST require a dedicated project-level permission `approve_measurement` assignable to authorized Technical Office (`technical_office`) members via project roles or member overrides using the existing RBAC and access-change audit framework.
  - Holding `technical_office` membership or `approve_measurement` MUST NOT grant global admin privileges, `approve_reports`, report approval authority, or supervisor technical progress approval authority. Report approvals and supervisor technical progress approvals remain governed by `approve_reports`.
- **FR-009**: The system MUST synchronously validate using ONE shared exact `Decimal` rule (`exceeds_quantity_ceiling`: `cumulative_quantity > effective_total_quantity`, zero tolerance above 100%) that cumulative executed progress does not exceed 100% of the approved total estimated quantity (including any approved `ActivityQuantityChange`): at write time for `POST progress/manual/`, direct `POST/PATCH daily-reports/{id}/activities/`, and non-buildings unit reports, and atomically at approval time for both `approve_unit_report` and `approve_report` (using unit-normalized quantities for `quantity_based` activities) as well as in `recalculate_activity_progress`.
- **FR-010**: If cumulative progress strictly exceeds 100%, the system MUST NOT clamp or truncate the value to 100%. The system MUST reject the request with **HTTP 400 Bad Request**, error code `progress_exceeds_100`, and the exact standardized Persian message:\
  «مجموع پیشرفت نمی‌تواند از ۱۰۰٪ بیشتر شود؛ لطفاً مقادیر اصلاح شوند». Previously approved progress records and statuses MUST remain untouched, and the user's entered row quantity MUST remain preserved so it can be corrected through the existing reject/edit or quantity-change workflow.
- **FR-011**: Approved quantity change orders (`ActivityQuantityChange`) MUST serve as the sole legitimate mechanism to increase the total approved physical volume ceiling for an activity.

#### Financial Governance & Interim Payment Certificates (US-PR-02, G01, CR-040-01)
- **FR-012**: Approving a consolidated daily report (`DailyReport.APPROVED`) MUST enter valid executed quantities strictly into **actual physical progress** (`ActivityProgress.actual_progress` and `cumulative_quantity`) scoped strictly to valid approved current daily reports up to that report's date (`report_date <= report.report_date`, for both `quantity_based` and `weighted_milestones`), and MUST NOT auto-populate `approved_progress`, `technical_approved_at`, or `technical_approved_by`. Recalculating progress (`recalculate_activity_progress`) — including repeated or out-of-order historical recalculations — MUST be idempotent, MUST NOT rewrite earlier dates with future approved reports, and MUST NEVER overwrite an existing valid supervisor technical approval.
- **FR-012b**: In the contracts and billing domain (`contracts/services/ipc_service.py`), the automatic generation and draft recalculation of IPC line items (`auto_populate_ipc`) MUST derive payable period quantities (`qty_current`) and financial amounts strictly from the **auditable quantity basis of each explicit supervisor `TechnicalApprovalLog`** (`approved_quantity` / `basis_total_quantity` snapshotted at approval time, or legacy recovery from `measurement_version` + quantity changes approved `<= approved_at` — NEVER guessing from a later changed ceiling). If auditable basis evidence is missing, the item MUST be flagged (`approval_basis_unverified`) with `qty_current = 0`. Previously finalized IPC quantities (`qty_previous`) MUST be accounted for in the remaining payable balance (`already_accounted = max(qty_previous, approved_cum_before)`) so already-billed quantities are deducted **exactly once** (whether or not a prior `TechnicalApprovalLog` exists). Already finalized IPCs (`status != draft`) MUST remain unchanged.
- **FR-013**: If an activity has claimed/actual progress (`actual_progress`) — including from an approved `DailyReport` — or even a legacy `approved_progress` value without a valid auditable supervisor `TechnicalApprovalLog`, the IPC auto-population MUST set the payable quantity (`qty_current`) and monetary amount for that period to zero (0).
- **FR-014**: When generating an IPC for activities without an explicit supervisor technical approval record, the system MUST issue a structured audit warning indicating unapproved claimed progress:\
  «پیشرفت این فعالیت فاقد تأیید فنی مهندس ناظر است».

#### Supervisor Technical Approval Workflow (US-PR-03, G04)
- **FR-015**: The system MUST provide an interactive UI action button and modal dialog for "تأیید فنی پیشرفت" (Technical Approve) in the Activity Progress Table (`ActivityProgressTable.tsx`) and project progress views.
- **FR-016**: The technical approval action MUST be restricted to users possessing the `approve_reports` permission (Supervising Engineers, Project Managers, and System Admins).
- **FR-017**: The technical approval dialog MUST enable the supervisor to review claimed progress, specify or confirm the verified progress percentage or quantity, and optionally record technical document references (`evidence_refs`).
- **FR-018**: Photographic evidence alone MUST NEVER constitute technical engineering approval. Any approval request specifying photographic documentation as the primary approval basis (`basis: "photo"`) MUST be rejected with HTTP 400 Bad Request, error code `photo_not_technical_approval`, and Persian message:  
  «بارگذاری عکس به‌تنهایی معادل تأیید فنی نیست؛ تأیید صریح ناظر الزامی است».
- **FR-019**: Each technical approval MUST record the approving supervisor's user ID, an immutable timestamp, the approved percentage, and audit comments in the activity progress history.

#### Four-Way Progress & Physical Reporting (US-PR-02, G06, G07)
- **FR-020**: The activity progress breakdown endpoint (`GET progress/activities/`) and dataset MUST compute and return all four progress indicators:
  1. `period_progress_pct`: Percentage of physical progress achieved within the selected period window.
  2. `period_quantity`: Actual physical quantity executed during the period, formatted in the activity's unit of measurement.
  3. `cumulative_progress_pct`: Total claimed cumulative progress to date.
  4. `planned_progress_pct`: Planned baseline progress as of the period date according to the approved schedule baseline.
  5. `approved_progress_pct`: Officially certified progress approved by the supervising engineer.
- **FR-021**: The system MUST compute schedule variance as `variance = cumulative_progress_pct - planned_progress_pct` (or against approved progress) and render visual indicators (red badge for delay, green badge for ahead-of-schedule) in the UI.
- **FR-022**: The Activity Progress Table (`ActivityProgressTable.tsx`) MUST include a dedicated visible column for "حجم دوره" (Period Quantity) displaying the numeric value alongside the activity's measurement unit symbol.
- **FR-023**: For activities using the weighted milestones method, completing milestones via sub-reports or progress dialogs MUST advance period and cumulative progress according to the pre-defined milestone weight percentages.

---

### Key Entities *(mandatory)*

- **ActivityMeasurementDefinition**: Represents the measurement method governance shell for a WBS activity. Contains the current method (`quantity_based`, `weighted_milestones`, `evidence_based`), current status (`draft`, `approved`, `superseded`), and foreign key to the active approved version.
- **ActivityMeasurementVersion**: An immutable, versioned snapshot of the approved measurement basis for an activity. Contains version number, method enum, approved total quantity, measurement unit ID, serialized milestone steps list (with title and weight percentage), serialized evidence rules, approving user reference, and approval timestamp.
- **ActivityProgress**: Represents periodic and cumulative progress records for an activity on a specific date or reporting cycle. Contains references to activity, measurement version, source (`daily_report`, `manual`), period progress percentage, period physical quantity (`period_quantity`), cumulative actual progress percentage (`cumulative_progress_pct`), planned baseline percentage (`planned_progress_pct`), approved progress percentage (`approved_progress_pct`), and technical approval audit metadata.
- **ActivityQuantityChange**: Represents an official quantity change order (variation order) that modifies the approved total estimated quantity of an activity. Contains activity reference, previous total quantity, proposed new total quantity, justification reason, status (`draft`, `approved`, `rejected`), approving user reference, and approval date.
- **TechnicalApprovalLog**: An immutable audit log tracking every technical approval or rejection event performed by supervising engineers. Contains activity reference, progress record reference, approving supervisor user ID, approved percentage, evidence document references, and timestamp.
- **IPCItem (Interim Payment Certificate Item)**: A financial billing line item representing work performed in a contract billing period. Strictly references the activity's `approved_progress_pct` (never `actual_progress`) to calculate period payable volume (`qty_current`) and payable monetary amount.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: 100% of draft Interim Payment Certificate (IPC) line items generated or recalculated by the system calculate payable quantities and billing amounts exclusively from the auditable quantity basis of an explicit supervisor `TechnicalApprovalLog` (never retroactively inflated by later `ActivityQuantityChange`, flagging unverified legacy logs with `qty_current = 0`, and deducting previously finalized `qty_previous` exactly once), with zero financial disbursement based on unapproved actual progress or auto-stamped report approvals, while finalized IPCs remain immutable.
- **SC-002**: 100% of manual progress writes (`POST progress/manual/`), direct consolidated daily-report activity writes (`POST daily-reports/{id}/activities/`), and non-buildings specialty unit reports (`electrical`, `mechanical`, etc.) without an approved measurement method are synchronously blocked with HTTP 400 `measurement_not_approved`; 100% of Civil/Buildings (`unit == 'buildings'`) unit report rows without an approved measurement method can be captured once in `pending_measurement_approval` state and submitted, while 100% of approval attempts on both Buildings unit reports and consolidated daily reports containing unapproved/incompatible/over-100% rows are synchronously blocked with HTTP 400 and row-level diagnostics.
- **SC-003**: 100% of progress entries strictly exceeding 100% of the approved volume ceiling (exact `Decimal` comparison with zero slack, e.g. `95 + 5.005` or `95 + 10` on ceiling `100`) are synchronously rejected with HTTP 400 and code `progress_exceeds_100` before any status transition, with zero instances of automatic clamping/truncation to 100%.
- **SC-004**: Supervising engineers with `approve_reports` permission can complete a technical approval action directly from the Activity Progress Table UI in under 3 clicks and less than 15 seconds.
- **SC-005**: 100% of photo-only approval attempts submitted without explicit supervising engineer sign-off are rejected with HTTP 400 and code `photo_not_technical_approval`.
- **SC-006**: The Activity Progress Table renders all four progress metrics plus the period physical quantity (`period_quantity`) with unit symbol in 100% of project progress views.
- **SC-007**: 100% of weighted milestone measurement methods approved in the system have weights summing to exactly 100% (within ±0.01% tolerance).

---

## Assumptions

- **Existing RBAC Permissions**: The user role model already includes `view_activities`, `edit_activities`, `view_dashboard`, and `approve_reports` permissions as defined in `schedule_and_progress_ENDPOINTS.md` and `constitution.md`.
- **Unit Catalog Availability**: A standard project or global measurement unit catalog (`unit_id` referencing unit definitions like m³, m², kg, etc.) is available in the system for binding to quantity-based activities.
- **Jalali and Gregorian Dual-Calendar**: All date-based progress calculations and queries accept either Jalali (`1404-01-15`) or ISO Gregorian strings, handled consistently with the rest of the Velora application.
- **EVM and Contract Decoupling**: Earned Value Management (EVM) indices (PV, EV, AC, CPI, SPI) consume approved progress as calculated by this feature, but complex cost-variance algorithms remain scoped to EVM specific modules.
- **Offline Sync Reconciliation**: In offline mobile/site scenarios, daily report activities entered offline are validated against the approved measurement version upon synchronization, rejecting over-100% entries before committing to the server state.

---

## Change Requests & Conflict Registry

### CR-040-01: Non-Blocking Civil Unit Report Activity Entry Pending Measurement Method Approval

- **Status**: `Approved` *(decisions finalized 2026-12-15; normative requirements FR-007, FR-008, FR-008b, FR-009, FR-010, FR-012, FR-012b, FR-013, SC-001, SC-002 and contracts updated accordingly)*
- **Date Logged**: 2026-12-15
- **Date Approved**: 2026-12-15
- **Reported Stakeholder Need (Verbatim Summary)**:
  در Velora، هنگام افزودن ردیف «کاشت میلگرد فونداسیون» به گزارش ابنیه (`units/buildings/daily-reports/{id}/activities/`) با فعالیتی که روش اندازه‌گیری تأییدشده ندارد، کار ثبت گزارش نباید متوقف شود و دفتر فنی (به‌عنوان مسئول انتساب روش اندازه‌گیری به فعالیت) باید بتواند روش اندازه‌گیری را بعداً تکمیل و تأیید کند.
- **Responsible Role for Measurement Method Assignment**: دفتر فنی (`technical_office`) via dedicated project-level permission `approve_measurement`

#### Approved Decisions
1. **Workflow A2 Scope (`buildings` ONLY) & Dual Approval Gates**:
   - **Explicit Approved Scope**: Workflow A2 applies strictly to **گزارش ابنیه (`unit == 'buildings'`) و مسیرهای ثبت، ویرایش و ارسال ردیف آن** (`POST/PATCH units/buildings/daily-reports/{id}/activities/`, nested `PATCH units/buildings/daily-reports/{id}/`, and offline sync v2), together with final approval validation of any consolidated `DailyReport` containing those rows. Other specialty units (`electrical`, `mechanical`, etc.) preserve synchronous create/update measurement validation.
   - Pending rows expose readiness status `pending_measurement_approval` («در انتظار تأیید روش اندازه‌گیری») and clear next action for Technical Office; once approved, the exact same saved row continues without re-entry.
   - Final approval is synchronously gated inside the atomic approval transaction on **both** `approve_unit_report` and `approve_report` (`DailyReport.APPROVED`), using the exact unified `Decimal` 100% ceiling check (`exceeds_quantity_ceiling`, zero slack above 100%, including convertible units and approved `ActivityQuantityChange`), preserving user quantity and trackable pre-approval status on rejection with row, reason, and correction path details.
   - Direct `POST progress/manual/`, direct `POST daily-reports/{id}/activities/`, and non-buildings unit reports preserve their synchronous HTTP 400 validation gates.
   - Explicit HTTP contract documented in `contracts/progress-rejection.md`: HTTP 400 for governance/approval gates (`measurement_not_approved`, `measurement_unit_mismatch`, `invalid_milestone_reference`, `progress_exceeds_100`); HTTP 422 for unit-report section field/scope contract violations.
2. **Actual Progress, Historical Date Scoping & IPC Integrity**:
   - `DailyReport.APPROVED` is the sole stage where valid executed quantities enter **actual progress** (`actual_progress`, `cumulative_quantity`) via `recalculate_activity_progress` (`approve=False`), strictly scoped to approved current reports with `report_date <= report.report_date` (for both `quantity_based` and `weighted_milestones`). Pending/submitted rows contribute 0 to actual progress and IPC.
   - Measurement approval, report approval, and supervisor technical progress approval are independent actions.
   - Each `TechnicalApprovalLog` snapshots its immutable `measurement_version`, `basis_total_quantity`, and `approved_quantity` at approval time. Subsequent `ActivityQuantityChange` ceiling increases never inflate prior approvals. Legacy approvals without auditable basis evidence are flagged (`approval_basis_unverified`) with `qty_current = 0` rather than guessed from the current ceiling.
   - IPC (`auto_populate_ipc`) computes `already_accounted = max(qty_previous, approved_cum_before)` and `qty_current = max(approved_cum_end - already_accounted, 0)` so previously finalized IPC quantities are deducted exactly once (with or without a prior `TechnicalApprovalLog`). Recalculation preserves existing valid supervisor approvals. Finalized IPCs (`status != draft`) remain untouched.
3. **Technical Office Dedicated Project Permission (`approve_measurement`)**:
   - Defined as a dedicated project-scoped permission (`approve_measurement`) assignable to `technical_office` members/roles without granting global admin rights or `approve_reports`.
   - Enforced on both API (`ActivityMeasurementApproveView`) and UI (`MeasurementEditor.tsx`). Report approvals and supervisor technical progress approvals remain governed by `approve_reports`.

#### Observed Runtime Reproduction (Pre-Change Baseline)
1. **`POST /api/v1/projects/{project_pk}/units/buildings/daily-reports/{report_pk}/activities/`** (UI path via `apps/web/src/components/department/section-activities.tsx`):
   - Synchronously blocked by `UnitReportActivitySectionSerializer.validate()` (`apps/api/core/sub_reports/serializers.py:399-406`) and wrapped via `validate_activity_rows()` -> `SectionContractError` (`apps/api/core/sub_reports/unit_report_views.py:382-395`).
   - Returns **HTTP 422 Unprocessable Entity** with `error.code = "measurement_not_approved"`, message `«روش اندازه‌گیری این فعالیت هنوز تأیید نشده است.»`, and persists **0 rows** (`DisciplineSubReportActivity`).
2. **`POST /api/v1/projects/{project_pk}/daily-reports/{report_pk}/activities/`**:
   - Synchronously blocked by `DailyReportActivitySerializer.validate()` (`apps/api/core/field_reports/serializers.py:305-311`) with **HTTP 400 Bad Request** (`code = "measurement_not_approved"`).
3. **Observed Inconsistency (`PATCH /api/v1/projects/{project_pk}/units/buildings/daily-reports/{report_pk}/`)**:
   - Nested `activities` replacement uses `SubReportActivitySerializer` (`apps/api/core/sub_reports/serializers.py:176-248`), which currently omits the `get_current_approved_version()` check and persists the row with **HTTP 200 OK**.
4. **Observed Progress & IPC Pipeline**:
   - `submit_unit_report()` and `approve_unit_report()` (`apps/api/core/sub_reports/unit_report_services.py`) trigger `rebuild_daily_report_summary()` (`apps/api/core/field_reports/services/daily_report_aggregation.py`), which includes sub-reports in `{submitted, approved}` into the consolidated `DailyReport`.
   - `recalculate_activity_progress()` (`apps/api/core/field_reports/tasks.py:11-108`) runs only when `DailyReport` is approved (`approve_report()` in `apps/api/core/field_reports/services/__init__.py:125-141`). Activities without an approved `ActivityMeasurementVersion` are skipped (`measurement_not_approved`); once approved, `record_progress(..., approve=True)` writes `actual_progress`, `cumulative_quantity`, and `approved_progress`.
   - `auto_populate_ipc()` (`apps/api/core/contracts/services/ipc_service.py:203-250`) calculates payable quantities exclusively from `ActivityProgress.approved_progress`.
5. **Observed RBAC Gap for دفتر فنی**:
   - `ActivityMeasurementView` (`PATCH`) requires `edit_activities` and `ActivityMeasurementApproveView` (`POST`) requires `approve_reports` (`apps/api/core/schedule/measurement_views.py:70-86`).
   - `apps/api/core/permissions/constants.py` does not currently define a `technical_office` role in `DEFAULT_ROLE_PERMISSIONS`.

#### Registered Conflicts with Existing Spec 040 Requirements
| Reference | Existing Normative Rule | Conflict with CR-040-01 |
|---|---|---|
| **FR-007** (`spec.md:166`) | Synchronous validation of an active, approved `ActivityMeasurementVersion` at the API boundary whenever a daily report execution row referencing an activity is **created or updated**. | Conflicts directly with saving an execution row («کاشت میلگرد فونداسیون») before the activity's measurement method is approved by Technical Office. |
| **FR-008** (`spec.md:167-168`) | Mandatory synchronous rejection (`HTTP 400`, `measurement_not_approved`) on create/update of a daily report row referencing an unapproved activity. | Conflicts directly with non-blocking row capture; also note current canonical unit-report section endpoint returns HTTP 422 instead of 400. |
| **US-1 Acceptance Scenario 4** (`spec.md:31-33`) & **SC-002** (`spec.md:217`) | 100% of daily report / discipline sub-report execution row submissions without an approved measurement method MUST be synchronously blocked at the API boundary. | Must be scoped/revised once workflow is approved (e.g., gate moved from row creation to report submission or final approval, while keeping `POST progress/manual/` strictly blocked). |
| **data-model.md §4.1** & **contracts/progress-rejection.md** | Declares `DisciplineSubReportActivity` write rejection as an invariant at creation time. | Must be updated after workflow approval to distinguish pending/draft row capture from approved progress calculation. |
| **FR-009 / FR-010** (100% No-Clamping Ceiling) | Cumulative quantity > 100% must be synchronously rejected without clamping. | Cannot evaluate the 100% ceiling before `total_quantity` / measurement basis is approved; ceiling validation must be enforced deterministically at the chosen gate (before final approval / recalculation). |

#### Post-Approval Verification Criteria (CR-040-01)
- **A2 Scope (`buildings` ONLY)**: «کاشت میلگرد فونداسیون» without an approved measurement method is saved **once** in گزارش ابنیه (`unit == 'buildings'`) and formally submitted (`submitted`); pending status and Technical Office next action persist across reload, and both unit-report approval and consolidated `DailyReport` approval are synchronously blocked with row, reason, and correction path. Non-buildings specialty units (e.g., `electrical`) preserve synchronous write-time rejection (`400 measurement_not_approved`).
- **Technical Office RBAC**: After an authorized Technical Office user (`approve_measurement`) approves the measurement method, the exact same saved row continues through both approvals without re-entry; unauthorized users are rejected (`403`), and `approve_measurement` alone does not permit report approval or supervisor technical progress approval.
- **Exact Unified 100% Ceiling**: On ceiling `100` with prior `95`, `95 + 5` (including convertible units like `5000 kg = 5 ton`) is accepted, whereas `95 + 5.005` (`5005 kg`) and `95 + 10` are rejected (`400 progress_exceeds_100`) in unit approval, consolidated approval, and direct daily-report activity writes before any status transition; prior approved progress (`95`), pre-approval status, and the user's entered quantity remain preserved, and approved `ActivityQuantityChange` updates the ceiling cleanly.
- **Date-Scoped Recalculation**: Re-running `recalculate_activity_progress` on an earlier date (Day 1 = `30`, Day 2 = `20`) preserves Day 1 cumulative progress (`30`, `30%`) and Day 2 (`50`, `50%`) for both `quantity_based` and `weighted_milestones`, with no duplicate records and no overwrite of existing supervisor technical approvals.
- **IPC Quantity Basis & Non-Double-Billing**: Before `DailyReport.APPROVED`, pending/submitted rows have zero effect on `ActivityProgress` and `IPC`; upon `DailyReport.APPROVED`, actual progress updates while `IPC` payable quantity remains `0` until explicit supervisor `technical-approve` (`TechnicalApprovalLog`). After a `40%` approval on ceiling `100` (`40` units), increasing the ceiling to `200` keeps that approval at `40` payable units (never `80`), while a new approval uses its own basis; legacy approvals without auditable basis are flagged (`approval_basis_unverified`, `qty_current = 0`). With `30` units finalized in a prior IPC (even without a prior `TechnicalApprovalLog`) and `40` cumulative supervisor-approved units, the new IPC bills `10` (`qty_cumulative = 40`), and finalized IPCs remain untouched.
- **Cross-Path & Real Offline Parity**: `POST/PATCH .../units/buildings/daily-reports/{id}/activities/`, nested `PATCH /units/buildings/daily-reports/{id}/`, and real browser offline entry + IndexedDB persistence + `/daily-reports/sync-operations/v2/` behave consistently; duplicate/retried/reconnected requests never create a second row or overwrite valid supervisor technical approvals.
