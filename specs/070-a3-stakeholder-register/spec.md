# Feature Specification: A.3 — Project Stakeholder Register (فهرست ذی‌نفعان پروژه)

**Feature Branch**: `070-a3-stakeholder-register`

**Created**: 2026-12-31

**Status**: Confirmed Decisions Incorporated — Ready for Planning

**Input**: Original customer requirement:
> فهرست ذینفعان
>
> تکمیل فهرست و اطلاعات تماس
>
> کنترل تکرار و ارتباط پروژه و خروجی.

**Consolidated Feature Baseline**: `apps/docs/content/docs/stakeholders/` (`index.mdx`, `evidence.mdx`, `gaps.mdx`, `register.mdx`, `identity.mdx`, `project.mdx`, `reports.mdx`, `stories.mdx`, `acceptance.mdx`) and confirmed policy `D06` (`docs/delivery/A3-01-stakeholder-identity-policy.md`).

**Scope Boundary**:
- **In Scope**: Completing Feature A.3 — resolving existing stakeholder register defects (`G01`–`G10`), regression preservation of `A.3.01` and `A.3.02`, confidential spreadsheet export (`A.3.03`), ten-role stakeholder classification alignment (`A.3.04`), integrated analytical & data-quality views (`R02`–`R05`), project relationship integrity, and technical verification/acceptance preparation (`A.3.05`), covering user stories `US01` through `US25` and acceptance scenarios `T01` through `T25` plus all `D06` scenarios `SC-01` through `SC-21`.
- **Out of Scope**: `US26` and `T26` (linking communication plans to correspondence, meetings, and open actions in phase `A.3.C`, and immutable versioned standard `stakeholder_status` historical reporting in phase `A.10`), PDF or CSV stakeholder register exports, automatic merging or automatic restoration of soft-deleted stakeholders, automatic user-account creation or invitation messaging from the stakeholder register, automatic creation of operational subcontractor dossiers from stakeholder roles, and cross-project global address books. Existing integration contracts for `A.3.C` and `A.10` MUST be preserved untouched.

---

## Provenance and Authority Separation

1. **Explicit Customer Requirements**: Verbatim Persian business request above and core stakeholder register capabilities in `document (5).docx` (`P113`, `P117`, `P126`) and `output/delivery-plan-2026-11-03/delivery-plan.md` (`A.3`).
2. **Confirmed Stakeholder Decisions**:
   - **D06 Identity & Duplicate Policy** (confirmed 2026-12-23 by Project Manager): Official identity is optional; only an active same-project, same-role, same-entity-type valid official identity blocks creation/edit; same name alone or same contact alone is permitted; matching name plus at least one matching contact channel raises a confirmable warning; soft-deleted records do not block new registration and are never auto-restored or auto-merged.
   - **Ten V1 Stakeholder Roles** (confirmed 2026-12-30): Owner (`کارفرما`), Consultant (`مشاور`), Contractor (`پیمانکار`), Subcontractor (`پیمانکار فرعی`), Supplier (`تأمین‌کننده`), Designer (`طراح`), Supervisor (`ناظر`), Permitting Authority (`مرجع مجوز`), Community Representative (`نمایندهٔ جامعهٔ محلی`), and Other (`سایر`), with bilingual labels, legacy compatibility, and zero implicit system permissions.
   - **Accepted Export Format & Confidentiality** (confirmed 2026-12-30): Spreadsheet export (`XLSX`) only; phone and email columns included solely for users with sensitive contact viewing authorization; personal national IDs and organization national identifiers excluded for every user regardless of role.
   - **Sensitive Field Modification Protection** (confirmed 2026-12-30): Modifying or clearing existing sensitive stakeholder fields (`phone`, `email`, official identity, or entity type on a redacted record) requires BOTH project edit authorization AND sensitive contact viewing authorization in the same project; unauthorized sensitive mutations MUST be rejected atomically without applying any other field changes in the same request. Initial registration with newly provided contact details remains allowed per `D06`.
   - **Dedicated Export Authorization** (confirmed 2026-12-30): Spreadsheet export requires active project membership, project view authorization, AND a dedicated stakeholder export authorization (separate from subcontractor export and never implied by organizational observation or administrative visibility).
3. **Approved Existing Specifications**: `specs/003-central-data-model/`, `specs/016-stakeholders-docs-workflow/`, `specs/027-contractor-stakeholder-select/`, `specs/066-a2-contractor-management/`, and `specs/069-a3-02-stakeholder-dedup/` (preserved intact).
4. **Proposed Feature Designs Adopted as Baseline**: 11-column restricted and 13-column authorized spreadsheet layouts, six computed data-quality indicators, integrated analytical views (`R02`–`R05`), phone format rules with extension separation, searchable active-member relationship-owner selection, and server-side pagination with backward compatibility.
5. **External Standards & Guidance (Non-Contractual)**: PMBOK Guide (8th Ed.), Process Groups: A Practice Guide, Construction Extension to the PMBOK Guide (Ch. 13), Practice Standard for Scheduling (Section 3.5), and Practice Standard for WBS used to inform form grouping, role coverage, and audience-appropriate reporting without creating unconfirmed contractual obligations.

---

## User Scenarios & Testing *(mandatory)*

### Priority P1 — Security, Project Isolation, Confidentiality, and Core Register Integrity

#### User Story 1 — Strict Project Isolation & Safe Project Switching (`US01`, Priority: P1)

As a project manager who belongs to multiple construction projects, I want the stakeholder register to display, edit, and isolate only the parties of the currently selected project so that I never confuse or leak contacts between projects.

**Why this priority**: Multi-project tenant isolation is a non-negotiable security and operational safety boundary.

**Independent Test**: Open Project A with five stakeholders and switch to Project B with one stakeholder while requests are in flight; verify Project B shows only its own stakeholder, open forms/selections reset, and direct attempts to read, modify, delete, or restore a Project B stakeholder from Project A are rejected without revealing Project B data.

**Acceptance Scenarios**:

1. **Given** a user is an active member of both Project A and Project B, **When** the user navigates from Project A's stakeholder register to Project B's stakeholder register (including during an active data load), **Then** page titles, record counts, filters, open forms, and rows show only Project B's data with zero transient display of Project A records.
2. **Given** a user lacks access to Project B, **When** the user attempts to view or act on Project B's stakeholder register or reference a Project B stakeholder inside Project A, **Then** access is denied or rejected as not found without exposing any Project B stakeholder attributes.

---

#### User Story 2 — Confidential Contact Redaction & Atomic Sensitive-Field Protection (`US07`, `US08`, Priority: P1)

As a restricted viewer or restricted editor without sensitive-contact authorization, I want to read public stakeholder information and update public attributes (such as role, influence, or communication need) without seeing hidden contact details or accidentally or intentionally overwriting/clearing hidden phone, email, or official identity data.

**Why this priority**: Closes confirmed defect `G01` where an editor without sensitive-contact authorization could wipe a hidden phone number, and enforces the confirmed 2026-12-30 sensitive-field protection policy.

**Independent Test**: Have an authorized user save a stakeholder with phone, email, and official identity; have an editor without sensitive-contact authorization (a) inspect the stakeholder and confirm all three sensitive fields are hidden, (b) update only influence and confirm hidden sensitive values remain intact, and (c) submit a combined edit changing both name and clearing phone/email/identity and confirm the entire request is rejected atomically with neither name nor sensitive values modified.

**Acceptance Scenarios**:

1. **Given** a stakeholder has stored phone, email, and official identity, **When** a project viewer, organizational observer, or restricted editor without sensitive-contact authorization views the list, details, matrix, or duplicate feedback, **Then** all three sensitive fields are omitted/masked, a redaction indicator is shown, and no filter, count, error message, or analytical summary reveals whether contact channels exist or what they contain.
2. **Given** a restricted editor has project edit authorization but NOT sensitive-contact authorization, **When** they create a brand-new stakeholder with newly supplied contact details, **Then** initial registration succeeds per `D06` and the returned record still masks the sensitive fields.
3. **Given** an existing stakeholder has stored phone, email, and official identity, **When** a restricted editor submits an edit modifying only public fields (e.g., `influence`, `role`, `communication_need`), **Then** the edit succeeds and all stored sensitive values remain completely unchanged.
4. **Given** an existing stakeholder, **When** a restricted editor without sensitive-contact authorization submits an edit attempting to set, change, or clear `phone`, `email`, `identity_number`, or change `entity_type` on a redacted record—even alongside a valid public field change such as `name`—**Then** the entire request is rejected atomically with an authorization error and ZERO fields (neither public nor sensitive) are modified.
5. **Given** an editor WITH both project edit AND sensitive-contact authorization, **When** they explicitly edit or clear phone, email, or official identity, **Then** the modification succeeds and persists accurately.

---

#### User Story 3 — Validated Relationship Ownership Within Active Project Members (`US05`, Priority: P1)

As a project manager, I want to assign a stakeholder's relationship owner from a searchable list of active members of the current project by display name so that accountability is assigned only to valid project personnel and historical records remain intact if a member later leaves the project.

**Why this priority**: Closes confirmed defect `G02` where arbitrary non-member users could be assigned via raw user identifier.

**Independent Test**: Assign an active member of Project A as relationship owner and verify their display name appears; attempt to assign a member of Project B only or a member whose Project A membership became inactive prior to save and confirm both are rejected without overwriting the existing owner; deactivate an already-assigned member and confirm the stakeholder remains intact with a "needs review" ownership indicator and editable non-owner fields.

**Acceptance Scenarios**:

1. **Given** an authorized editor is creating or editing a stakeholder in Project A, **When** they open the relationship owner selector, **Then** they can search and choose from active members of Project A by readable name (or clear the assignment), without typing raw system identifiers.
2. **Given** an edit or creation specifies a user who is not an active member of Project A (including a member of Project B only, or a Project A member whose membership was deactivated while the form was open), **When** the save is submitted, **Then** the system rejects the assignment at save time, leaves any previously stored owner intact, and prompts refreshed member selection.
3. **Given** a stakeholder has a historically assigned relationship owner whose project membership later becomes inactive, **When** an editor views the register or updates unrelated fields without changing the owner, **Then** the historical assignment is preserved safely, flagged as requiring ownership review, and does not block unrelated edits.

---

#### User Story 4 — Complete Register Entry, Incremental Completion & Contact Validation (`US03`, `US04`, Priority: P1)

As a project coordinator or office administrator, I want to register a stakeholder quickly with just a valid name, incrementally complete organization, entity type, role, influence/interest scores, and communication need, and receive immediate clear validation for malformed phone numbers or email addresses while keeping contact and official identity fields optional.

**Why this priority**: Closes confirmed defect `G03` (accepting `phone="abc"`) and `G07` (missing `communication_need` in forms and details).

**Independent Test**: Create a stakeholder with name only (no phone, email, or official identity); reject whitespace-only name and >200-char name; reject invalid scores (0, 6, decimal); reject invalid phone (`abc`, extension without number, multiple numbers, malformed prefix) and invalid email; save valid Iranian phone with leading zero and extension (preserving exact display string while normalizing for matching) and international phone; verify existing records with legacy invalid contact values can still have non-contact fields updated while surfacing an invalid-contact quality alert to authorized users.

**Acceptance Scenarios**:

1. **Given** a coordinator knows only a stakeholder's name, **When** they submit a valid non-blank name (1–200 characters) with empty phone, email, and official identity, **Then** the stakeholder is created with a stable unique record identifier and no user account, invitation, or message is created or sent.
2. **Given** an editor enters an invalid name (whitespace-only or over 200 characters), invalid influence/interest score (outside integer 1–5), invalid phone (non-phone text such as `abc`, extension without base number, incomplete Iranian prefix, or multiple phone numbers in one field), or invalid email (malformed address or multiple addresses), **When** they submit, **Then** field-level validation rejects the save while preserving all other valid inputs in the form.
3. **Given** an editor enters a valid Iranian phone number (e.g., with leading zero, Persian/Arabic digits, separators, and optional extension like `داخلی 101` or `ext 101`) or valid international phone (`+` followed by 7–15 digits), **When** saved, **Then** the exact display value (including leading zero, `+`, and extension) is preserved for authorized viewers while comparison keys are normalized independently.
4. **Given** a stakeholder record exists, **When** an authorized editor updates `communication_need`, `organization_name`, `influence`, or `interest`, **Then** those fields are editable in create/edit forms, visible in details, and persisted under the same stable record identifier.

---

#### User Story 5 — Ten Standardized Stakeholder Roles with Legacy Compatibility (`US06`, `US25`, Priority: P1)

As a project controls engineer, I want to classify, filter, and export stakeholders using all ten confirmed construction stakeholder roles in Persian and English while safely preserving any legacy or unrecognized role values without silent data alteration.

**Why this priority**: Closes confirmed defect `G04` (inconsistent role filtering between `Owner` and `owner`) and delivers `A.3.04`.

**Independent Test**: Create stakeholders across all ten confirmed roles and verify consistent bilingual display, filtering, and export; verify legacy `Owner` rows appear when filtering by `owner`; verify an unknown legacy role or blank role remains visible and unmodified when editing the stakeholder's name; verify no stakeholder role grants any application permission.

**Acceptance Scenarios**:

1. **Given** the stakeholder register in Persian or English, **When** a user creates, edits, filters, or exports stakeholders, **Then** all ten confirmed roles (`owner`, `consultant`, `contractor`, `subcontractor`, `supplier`, `designer`, `supervisor`, `permitting_authority`, `community_representative`, `other`) are selectable with consistent stable codes and localized Persian/English labels.
2. **Given** a legacy stakeholder stored with a case or localized variant (such as `Owner`, `کارفرما`, or `پیمانکار`), **When** a user filters by the canonical role code (e.g., `owner` or `contractor`), **Then** the legacy record is matched consistently across register listing, analytics, matrix, duplicate detection, and export.
3. **Given** a legacy stakeholder has a blank role or an unrecognized custom role value, **When** a user views the register or edits another field such as `name`, **Then** the blank role is distinguishable from `other` (labeled as missing/no role) and the unrecognized role value is preserved visibly without silent rewriting or deletion.
4. **Given** a stakeholder is assigned any role (including `owner`, `supervisor`, or `contractor`), **When** that record is saved, **Then** it grants ZERO system permissions and never automatically creates an operational subcontractor dossier.

---

#### User Story 6 — D06 Identity Verification, Duplicate Prevention, Confirmable Warning, Concurrency, Soft Delete & Explicit Restore (`US09`–`US15`, Priority: P1)

As a stakeholder register operator and project manager, I want the confirmed `D06` identity, duplicate-detection, concurrency, deactivation, soft-delete, and explicit restore rules to remain fully enforced across creation, editing, reactivation, and concurrent submissions without leaking sensitive information or deleted history to unauthorized users.

**Why this priority**: Preserves approved `A.3.01` / `A.3.02` guarantees (`SC-01` through `SC-21`) as new register, role, and export capabilities are delivered.

**Independent Test**: Execute all 21 `D06` scenarios (`SC-01`–`SC-21`) plus concurrent dual-submission testing, verifying hard blocking only on active same-project/same-role/same-entity-type valid official ID, confirmable warning only on same-project/same-role normalized name + normalized phone/email match (with extension sensitivity and distinct-valid-ID exemption), neutral warnings without sensitive contact authorization, non-blocking soft-delete registration, permission-gated deleted history notice, and explicit-only conflict-checked restore.

**Acceptance Scenarios**:

1. **Given** a valid Iranian 10-digit national ID (`person`) or 11-digit organization national ID (`organization`), including Persian/Arabic digits and hyphens, **When** entered without an entity type or with invalid check digit/repeated digits, **Then** validation rejects it with a clear field error before duplicate matching.
2. **Given** an active stakeholder with a valid official identity in Project A and role `contractor`, **When** a new active record or an edit/reactivation/restore attempts to use the same entity type, normalized official identity, and normalized role in Project A (even with a different name or with duplicate confirmation enabled), **Then** the operation is hard-blocked; whereas editing the same record itself, using the same identity in another role or another project, or registering alongside an inactive or soft-deleted record is not hard-blocked.
3. **Given** no hard identity conflict and no two distinct valid official identities of the same type, **When** a create or identity/contact edit matches another non-deleted stakeholder in the same project and same normalized role on BOTH normalized name (handling Arabic/Persian letters, diacritics, zero-width joiners, spacing, digits, case) AND at least one non-empty normalized contact channel (phone with normalized Iranian prefix and separate extension, or lowercased email), **Then** the system warns without saving; canceling preserves form values; explicitly confirming saves the record; users without sensitive-contact authorization receive a neutral warning disclosing zero candidate count, matched channels, names, IDs, or contact values.
4. **Given** matching name alone, matching phone/email alone, empty contacts, different phone extensions on the same landline, or two distinct valid official IDs sharing a name and office phone, **When** submitted, **Then** the save succeeds immediately with zero warning.
5. **Given** two concurrent submissions with the same active official identity, entity type, role, and project, **When** processed simultaneously, **Then** exactly one succeeds and the other receives a structured conflict rejection with zero server errors and only one active row persisted.
6. **Given** a soft-deleted stakeholder, **When** a new stakeholder with the same identity or contact is created, **Then** creation succeeds with a brand-new unique identifier (never auto-merged or auto-restored); users without deleted-history viewing authorization see zero notice, while authorized users receive a non-blocking history notice (without sensitive fields) and may explicitly restore the deleted record only if they hold BOTH project edit AND deleted-history viewing authorization and no active identity conflict exists.

---

### Priority P2 — Search, Filtering, Pagination, Project Relationships, Analytics & Confidential Export

#### User Story 7 — Unified Search, Multi-Facet Filtering, Stable Sorting & Pagination (`US02`, Priority: P2)

As a project coordinator, I want to search stakeholders by normalized Persian/English display name or organization name, combine role, status, entity type, relationship owner, and data-quality filters, sort deterministically, and navigate cleanly across pages so I can quickly locate the right person among homonyms.

**Why this priority**: Closes confirmed defect `G05` (ignored `q` search) and provides the shared query foundation for register, matrix, analytics, and Excel export.

**Independent Test**: Search `"كيان"` (Arabic letters) combined with `role=contractor` and `status=active` using page size 1 across pages 1 and 2; confirm `A1` and `A2` appear once each in deterministic order with total count 2; search a non-existent term and confirm zero results with a clear-filters action; clear filters and confirm all 5 non-deleted stakeholders return; verify phone/email/national ID values are never matched by search; verify omitting pagination returns all matching records for backward compatibility.

**Acceptance Scenarios**:

1. **Given** stakeholders in Project A with Persian/Arabic spelling variations, **When** a user searches via `q`, **Then** the system performs server-side partial matching across normalized `name` OR normalized `organization_name` (never matching phone, email, or official identity) combined by logical AND with active role, status, entity type, relationship owner, and issue filters.
2. **Given** default view with no status filter, **When** the register loads, **Then** all non-deleted stakeholders (both active and inactive) are displayed in deterministic default order (normalized name ascending, tie-broken by unique record identifier), and users can explicitly choose ordering by name (asc/desc), role, or status.
3. **Given** pagination parameters are requested (e.g., page size 50 default, max 100, or smaller for testing), **When** navigating between pages, **Then** every matching record appears on exactly one page with accurate total pre-slice count, while callers that do not request pagination continue receiving all matching records.
4. **Given** a project with zero stakeholders vs. a filter yielding zero matches vs. a network error, **When** rendered, **Then** the interface clearly distinguishes empty register ("no stakeholders registered yet" + create action if permitted), empty filter result ("no results found" + clear-filters button), and error state (with retry action).

---

#### User Story 8 — Same-Project Relationships: Communication Plans, Filtered Influence-Interest Matrix & Contractor References (`US16`, `US17`, `US18`, Priority: P2)

As a coordinator, project manager, and site specialist, I want communication plans, the influence-interest matrix, and contractor reference pickers to strictly enforce same-project active relationships and reflect effective register filters without breaking historical records or operational subcontractor dossiers.

**Why this priority**: Closes confirmed defect `G06` (matrix ignoring active/inactive and register filters), hardens `C01` (communication-plan stakeholder validation on create/edit for inactive/deleted/cross-project rows), and preserves `027` & `066` contractor/subcontractor boundaries.

**Independent Test**: Link a communication plan in Project A to active stakeholder A1 (succeeds); attempt to link Project B's B1, inactive A5, or soft-deleted A6 on create and edit (all rejected without modifying existing link or leaking Project B info); verify adding two communication plans for A1 does not inflate stakeholder count; filter matrix between All and Active and verify cell counts + incomplete count always sum to filtered register count; verify contractor picker lists only active same-project `contractor` stakeholders, rejects ambiguous names without ID, preserves historical project contractor snapshots when a stakeholder's role changes, and stays completely independent from operational `Subcontractor` dossiers.

**Acceptance Scenarios**:

1. **Given** a communication plan in Project A, **When** creating or updating its optional stakeholder link, **Then** free-text audiences without a stakeholder link remain valid, linking an active non-deleted Project A stakeholder succeeds, and linking a cross-project, inactive, or soft-deleted stakeholder is rejected with preserved prior state and zero cross-project disclosure.
2. **Given** the influence-interest matrix for Project A, **When** viewed unfiltered or with any effective register filter (such as status=active, role, search, or quality issue), **Then** each matching stakeholder having both influence and interest (1–5) appears in exactly one of the 25 matrix cells (with public ID and name only, zero contacts), stakeholders missing either score are counted separately as incomplete, and `sum(matrix cells) + incomplete_count` ALWAYS equals the total filtered stakeholder count.
3. **Given** Project A has active contractors (including homonyms), inactive contractors, non-contractors, and an operational subcontractor dossier sharing the same name, **When** contractor pickers and contractor reference APIs run, **Then** only active non-deleted Project A `contractor` stakeholders are selectable, ambiguous names require explicit unique record ID selection, historical contractor names on existing projects/reports/activities remain intact if a stakeholder is renamed/deactivated/reclassified, and operational subcontractor dossiers remain completely independent.

---

#### User Story 9 — Integrated Data-Quality Indicators & Analytical Views (`US21`, `R02`–`R05`, Priority: P2)

As a project manager or authorized coordinator, I want integrated analytical summaries inside the stakeholder page showing role/status distribution (`R02`), contact channel coverage (`R03`, restricted to authorized users), ownership and assessment completeness (`R04`), and the filtered influence-interest matrix (`R05`) so I can spot and fix missing stakeholder information before meetings.

**Why this priority**: Delivers the core "تکمیل فهرست و اطلاعات تماس" completeness workflow while strictly preventing indirect inference of hidden contact presence.

**Independent Test**: On the Project A reference dataset (5 non-deleted stakeholders: 4 active, 3 active with valid contact, 1 active without owner, 2 active without communication need, 2 active with incomplete scores), verify exact numbers for authorized users (75% contact coverage, distinct quality badge counts, clickable drill-down filters); verify zero active stakeholders displays "not calculable" rather than division-by-zero; verify a user without sensitive-contact authorization receives ZERO contact-coverage views, counts, percentages, or contact-issue filters, and that their union count of deficient stakeholders excludes contact deficiencies.

**Acceptance Scenarios**:

1. **Given** a filtered stakeholder set `S0` (all matching non-deleted rows before pagination) and its active subset `A`, **When** the analytical views load, **Then** `R02` shows counts grouped by role (including explicit blank-role and legacy role buckets) and status summing exactly to `|S0|`, and clicking any cell filters the register to those exact records.
2. **Given** an authorized user with sensitive-contact viewing permission, **When** viewing `R03`, **Then** contact coverage is calculated as `100 × (active rows in A with ≥1 structurally valid phone or email) / |A|` (rounded to one decimal place on display, or "not calculable" when `|A| = 0`), broken down into phone-only, email-only, both, and neither, alongside filterable `no_contact` and `invalid_contact` indicators.
3. **Given** a user WITHOUT sensitive-contact viewing permission, **When** viewing the register, filters, or analytics, **Then** `R03`, contact coverage percentages/counts, `no_contact`/`invalid_contact` badges and filter options are completely absent from UI and server responses, direct requests using `issue=no_contact` or `issue=invalid_contact` are denied with authorization error, and `R04`'s union count of stakeholders with issues excludes contact issues so adding a phone number never changes any number visible to a restricted user.
4. **Given** `R04` ownership and assessment completeness for active subset `A`, **When** displayed, **Then** it counts active stakeholders with missing/inactive relationship owner, missing communication need, missing role, and incomplete influence/interest scores, plus the distinct union count of stakeholders with at least one visible issue.

---

#### User Story 10 — Confidential, Formula-Safe, Filter-Aligned Excel Export & Audit Trail (`US19`, `US20`, `US22`, `US23`, `US24`, Priority: P2)

As an authorized project controls engineer or privacy officer, I want to download a clean, printable, formula-safe `XLSX` spreadsheet containing all matching stakeholders across all pages in the exact register order, with 11 columns for general export users and 13 columns (adding phone and email) only for users who also hold sensitive-contact permission, never containing national IDs, and recording permission-aware audit events for every export attempt.

**Why this priority**: Delivers `A.3.03` and enforces all confirmed 2026-12-30 export format, authorization, confidentiality, and safety decisions.

**Independent Test**: On page 2 (page size 1) of a filtered register (`role=contractor`, `status=active`), download exports with two accounts—Account 1 (`view_project` + `export_stakeholders` + `view_sensitive_contacts`) and Account 2 (`view_project` + `export_stakeholders` without `view_sensitive_contacts`); verify both contain the exact same ordered record IDs across all pages, 13 vs. 11 columns, zero phone/email anywhere in Account 2's file (sheets, metadata, comments, shared text), zero national IDs in either file, safe text rendering of `=1+1`, `@Org`, `+12025550101`, `0912...`, valid zero-row workbook on empty filter, structured error on invalid filter/generation failure, immediate access rejection upon revoking `export_stakeholders`, and clean audit records without sensitive values.

**Acceptance Scenarios**:

1. **Given** an active project member with project viewing and stakeholder export permissions, **When** they trigger export from any page of a filtered/sorted stakeholder register, **Then** the system ignores current pagination boundaries, applies the exact same filter and sort criteria as the register, and downloads a valid spreadsheet workbook with a single visible sheet (RTL in Persian, LTR in English), top metadata rows (title, format version `A3-1`, project name & code, extraction UTC/local timestamp, export ID, data row count, effective filters, ordering, confidentiality level), frozen filterable column headers, print fit-to-1-page-wide with repeating headers, and data rows matching the exact record IDs and ordering of the register.
2. **Given** the exporting user also holds sensitive-contact viewing permission at the exact moment of export, **When** the workbook is generated, **Then** it contains 13 columns (adding text-formatted `Phone` and `Email` preserving leading zeros, `+`, and extensions, leaving empty cells for unset values); if the user lacks sensitive-contact viewing permission, the workbook contains only the 11 public columns and ZERO phone or email values anywhere in the workbook package.
3. **Given** ANY user (including project manager or system administrator), **When** an export is generated, **Then** personal national IDs, organization national IDs, free-text communication needs, internal comparison keys, soft-deleted records, duplicate-match details, hidden sheets, hidden columns, cell comments, external links, macros, and executable formulas are NEVER present in the file.
4. **Given** values starting with `=`, `+`, `-`, or `@` in stakeholder fields, **When** exported and reopened with formula inspection enabled, **Then** every data cell is stored strictly as literal text with zero formula cells.
5. **Given** an export request where public fields or search text contain explicit prohibited sensitive patterns (email address, valid phone number, or valid Iranian national/organization ID), **When** export is requested, **Then** export is blocked with a clear review message that does NOT echo the suspicious sensitive value.
6. **Given** a user lacks active project membership, project viewing permission, or stakeholder export permission (including organizational observers, holders of subcontractor export permission only, or a user whose permission was revoked after loading the page), **When** they request export directly or from the interface, **Then** the system denies the request with an authorization error (no partial file downloaded) and records an audit event without leaking real row counts or sensitive values.
7. **Given** a valid filter returning zero stakeholders, **When** exported, **Then** a valid spreadsheet workbook is returned with metadata showing record count `0` and column headers; invalid filter parameters return a validation error without a file; unexpected generation failures return a traceable error without a corrupt or partial file.
8. **Given** every export attempt (successful, denied, or failed), **When** processed, **Then** a permission-aware audit record captures export ID, actor, project, timestamp, outcome, confidentiality level, filter names (never raw search text or sensitive values), format version, and row count (for authorized attempts only).

---

### Priority P3 — Bilingual Accessibility, Responsive UX & Navigation Availability

#### User Story 11 — Bilingual (Persian RTL / English LTR), Responsive Desktop/Mobile & Keyboard-Accessible Experience (`US25`, Priority: P3)

As an operational user working on desktop or mobile in Persian or English (including keyboard-only navigation), I want accessible forms, labeled controls, clear status text, accessible confirmation dialogs, focus-managed duplicate warnings, and direct navigation access to the completed stakeholder register.

**Why this priority**: Satisfies Constitution Principles III & VII and acceptance criterion `T25`.

**Independent Test**: Run full create → duplicate warning (Escape cancels with focus return, Confirm submits) → edit → filter → delete confirmation dialog → export flow in Persian desktop, English desktop, Persian mobile, and English mobile, plus keyboard-only traversal, verifying zero console errors, zero failed unexpected requests, readable RTL/LTR alignment (LTR direction for phone/email/ID inputs), and accessible navigation entry.

**Acceptance Scenarios**:

1. **Given** the stakeholder page in Persian (RTL) and English (LTR) on both desktop and mobile viewports, **When** a user navigates via keyboard or touch, **Then** every input has a linked accessible label and error message, phone/email/official-ID inputs display LTR cleanly, status badges include readable text, mobile rows display responsive cards with expandable details, and destructive actions (delete/restore) plus duplicate warnings use accessible dialogs with proper focus management.
2. **Given** the stakeholder module is implemented and verified, **When** an authorized project user opens project navigation, **Then** the Stakeholders page is cleanly enabled and reachable in navigation without showing an incomplete-module visual disable state for completed A.3 tasks.

---

### Edge Cases

- **Whitespace and length boundaries**: Whitespace-only `name` is rejected; leading/trailing spaces are trimmed; 200-character `name` is accepted; 201-character `name` is rejected.
- **Score boundaries**: `influence` and `interest` accept `null`/empty or integers `1` through `5`; `0`, `6`, negative values, non-integer decimals (`2.5`), and non-numeric strings are rejected.
- **Phone edge cases**: Persian/Arabic numerals (`۰-۹`/`٠-٩`), spaces, parentheses, dots, hyphens, Iran prefixes (`+98`, `0098`, `98`, `0` + 10 digits), international numbers (`+` + 7–15 digits), and numeric extensions (`داخلی`, `ext`, `ext.`, `x`, `#`) are accepted; `abc`, `---`, standalone extension without base number (`ext 101`), incomplete Iranian numbers (`0912`), or two numbers (`09121111111 / 09122222222`) are rejected on new/modified phone inputs. Existing legacy invalid phone values do not block edits to unrelated fields.
- **Redacted record edits**: Sending `entity_type` unchanged in a redacted form edit is permitted if identical to stored value (or omitted by UI), while attempting to change `entity_type` or passing any `phone`, `email`, or `identity_number` key without sensitive-contact authorization is rejected atomically.
- **Permission revocation mid-session**: Revoking sensitive-contact viewing permission after page load causes immediate fallback to 11-column export and masked read views; revoking stakeholder export permission causes immediate authorization rejection on export retry; switching users or projects clears cached stakeholder data and cancels in-flight requests.
- **Data change between view and export**: Export reflects the live filtered dataset at extraction time, displays the extraction count and timestamp in the file/feedback, and triggers a register refresh if counts differ.
- **Legacy role migration collisions**: Before normalizing any legacy role values in data, duplicate active keys under the target mapping must be detected and reported per project without automatic merging or deactivation.
- **Consistent domain validation across all save paths**: Both influence/interest score range validation (`1..5`) and official identity validation must execute consistently across interactive forms and direct domain writes.
- **Audit log privacy**: Standard change-audit logging MUST mask sensitive stakeholder fields (`phone`, `email`, official identity) so sensitive values are never stored verbatim in audit histories.

---

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001 (Project Isolation & Tenancy)**: Every stakeholder, matrix, analytical summary, communication-plan, and export operation MUST be strictly scoped to the target project; cross-project record access MUST fail closed (not found or access denied) without disclosing target existence or attributes, and switching projects in the UI MUST discard in-flight requests and previous project state.
- **FR-002 (Core Stakeholder Register CRUD)**: Authorized editors (active project members with `edit_project`) MUST be able to create, view, edit, activate/deactivate (`active`/`inactive`), and soft-delete stakeholders with all documented fields (`name`, `organization_name`, `entity_type`, `identity_number`, `role`, `status`, `phone`, `email`, `influence`, `interest`, `communication_need`, `relationship_owner`), preserving stable unique record identifiers across edits.
- **FR-003 (Ten Confirmed Roles & Legacy Compatibility)**: The system MUST support all ten confirmed stakeholder roles (`owner`, `consultant`, `contractor`, `subcontractor`, `supplier`, `designer`, `supervisor`, `permitting_authority`, `community_representative`, `other`) with bilingual Persian/English labels and consistent role-key normalization across create, edit, filter, duplicate checks, analytics, and export, while preserving blank and unrecognized legacy roles without silent mutation and granting zero application permissions from stakeholder roles.
- **FR-004 (Contact & Field Validation)**: The system MUST enforce consistent client- and server-side validation for required non-blank `name` (≤200 chars), optional `organization_name` (≤200 chars), optional integer `influence`/`interest` (1–5), valid single-address `email` (≤254 chars), and valid Iranian or international `phone` with optional extension (handling Persian/Arabic digits, preserving exact display string separately from normalized matching key), keeping phone, email, and official identity optional and permitting non-contact edits on legacy records with pre-existing invalid contacts.
- **FR-005 (Active-Member Relationship Ownership)**: Assigning or changing `relationship_owner` MUST require an active membership in the same project revalidated at save time, MUST present a searchable selector of active project members by display name (with option to clear), and MUST preserve historical assignments of subsequently deactivated members safely with a review indicator.
- **FR-006 (Confidential Contact Redaction)**: Users without sensitive-contact viewing authorization in the target project (including organizational observers and restricted editors) MUST receive masked/empty values for phone, email, and official identity alongside an explicit redaction indicator, and MUST NOT be able to infer hidden contact existence or content via search, filters, counts, aggregates, sorting, matrix, error messages, or audit logs.
- **FR-007 (Atomic Sensitive-Field Modification Protection)**: Modifying or clearing phone, email, official identity, or changing entity type on an existing stakeholder MUST require BOTH active project edit authorization AND sensitive-contact viewing authorization in that project; any unauthorized sensitive mutation (even combined with valid public-field changes) MUST be rejected atomically with an authorization error and zero field updates. Initial creation with newly supplied contact values by an editor without sensitive-contact viewing authorization remains permitted per `D06` with masked read output.
- **FR-008 (D06 Identity Validation & Hard Duplicate Blocking)**: Official identity MUST remain optional; when provided, entity type (`person` or `organization`) and Iranian 10-digit/11-digit check-digit validation MUST pass; active non-deleted uniqueness MUST be enforced across both interactive and concurrent writes per `(project, entity_type, normalized_identity, normalized_role)`, excluding the record itself on edits, and allowing the same identity across different roles, different projects, inactive records, soft-deleted records, or operational subcontractor dossiers.
- **FR-009 (D06 Confirmable Possible-Duplicate Warning)**: In the absence of a hard identity conflict or two distinct valid official identities of the same type, matching another non-deleted same-project, same-normalized-role record on BOTH normalized name AND at least one non-empty normalized contact channel (phone with extension sensitivity or email) MUST produce a non-persisting confirmable warning; canceling preserves form inputs; explicit confirmation persists the record; restricted users receive neutral warnings with zero candidate details.
- **FR-010 (Soft Delete, Permission-Gated History Notice & Explicit Restore)**: Deleting a stakeholder MUST soft-delete it without transferring its unique identifier or historical references; re-registration creates a new identifier and never auto-restores or auto-merges; deleted history notices appear ONLY to users with deleted-stakeholder viewing authorization (without sensitive fields); explicit restore requires BOTH project edit AND deleted-stakeholder viewing authorization, validating same-project deleted state and active identity conflict atomically.
- **FR-011 (Unified Search, Filtering, Ordering & Backward-Compatible Pagination)**: A single shared query layer MUST power the register, analytical views, matrix, and export, supporting normalized Persian/English search across display name OR affiliated organization name (never contacts or official identity), combined AND filters for role (normalized + legacy-compatible), status, entity type, relationship owner, and quality issue (with contact-related issue filters strictly gated by sensitive-contact viewing authorization), deterministic ordering (name asc/desc, role, status tie-broken by normalized name and record identifier), clear rejection of invalid or ambiguous filter parameters, and opt-in pagination (default 50 items per page, maximum 100) while preserving complete unpaginated lists for existing callers that omit pagination.
- **FR-012 (Same-Project Communication Plans & Contractor Reference Integrity)**: Communication plans MUST validate on both create and edit that any newly linked or changed stakeholder belongs to the same project, is active, and is not soft-deleted (while allowing free-text plans without a stakeholder link and preserving historical references); active contractor stakeholder selection MUST remain project-isolated, active-only, ambiguity-safe, independent of operational subcontractor dossiers, and non-destructive to historical contractor snapshots.
- **FR-013 (Integrated Analytical Views & Data Quality `R02`–`R05`)**: The system MUST compute from the shared filtered pre-pagination dataset `S0` (and active subset `A`): `R02` role/status distribution summing to `|S0|` with click-to-filter drill-down; `R03` contact coverage and breakdown exclusively for sensitive-contact authorized users (showing "not calculable" when `|A|=0`); `R04` active ownership/role/need/score completeness and distinct issue union count (excluding contact issues for restricted users); and `R05` filtered 5×5 influence-interest matrix plus incomplete count summing to `|S0|`.
- **FR-014 (Dedicated Export Authorization & Confidential Spreadsheet Generation `R01`)**: Stakeholder spreadsheet export (`XLSX`) MUST require active project membership + project viewing authorization + dedicated stakeholder export authorization (never granted via organizational observation or subcontractor export authorization); MUST export all matching rows across all pages in identical order using the shared query layer; MUST emit 11 public columns without sensitive-contact authorization or 13 columns (adding text-safe phone & email) with sensitive-contact authorization; MUST NEVER include national/organization IDs, free-text communication needs, internal comparison keys, deleted rows, hidden sheets/columns, comments, external links, macros, or executable formulas; MUST include versioned metadata rows (`A3-1`), RTL/LTR print formatting, zero-row empty export support, prohibited-sensitive-pattern guard on public/search fields, non-cacheable private download delivery, and structured error responses without partial files.
- **FR-015 (Privacy-Safe Audit Logging)**: Every stakeholder export attempt (success, denied, or error) MUST record an audit entry containing export ID, actor, project, timestamp, outcome, confidentiality level, filter names, format version, and authorized row count (never sensitive contact values, official IDs, raw search text, unauthorized row counts, or file contents); general change audit logging MUST mask phone, email, and official identity values.
- **FR-016 (Bilingual, Accessible, Responsive UX & Navigation)**: The stakeholder interface MUST support Persian RTL and English LTR on desktop and mobile viewports, accessible linked labels/errors, accessible dialogs for duplicate warnings and destructive confirmations with proper focus return, keyboard operability, clear empty/loading/error states, and enabled navigation availability once verified.

### Key Entities

- **Project Stakeholder**: Project-scoped party record with stable unique identifier, display name, optional affiliated organization, optional entity type (`person` / `organization`), optional official identity, role classification (10 standardized roles + legacy preservation), lifecycle status (`active` / `inactive`), optional confidential contact channels (`phone`, `email`), optional assessment scores (`influence`, `interest` 1–5), optional free-text `communication_need`, optional `relationship_owner` (project member reference), computed normalized comparison keys, and soft-delete/audit metadata.
- **Stakeholder Data-Quality Assessment**: Computed, permission-aware indicators per non-deleted stakeholder (`missing_role`, `missing_owner`, `missing_scores`, `missing_need`, and sensitive-only `no_contact`, `invalid_contact`) plus aggregate views (`R02`–`R05`).
- **Communication Plan**: Project-scoped communication record (audience, message, channel, frequency, owner, status) with optional reference to an active same-project stakeholder.
- **Stakeholder Register Export**: Permission-checked, formula-safe, single-sheet `XLSX` deliverable (`A3-1`) matching the live filtered register with metadata header, 11 or 13 columns, and an accompanying privacy-safe audit record.
- **Deleted Stakeholder History Notice**: Non-persisted, permission-gated (`view_deleted_stakeholders`) post-creation notice listing matching same-project, same-role soft-deleted records using public fields only (`id`, `name`, `role`, `deleted_at`) for explicit user-initiated restore.

---

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001 (Full Acceptance Matrix Pass Rate)**: 100% of in-scope acceptance scenarios (`T01`–`T25`) and 100% of `D06` identity policy scenarios (`SC-01`–`SC-21`) execute and pass against live local services using synthetic two-project datasets.
- **SC-002 (Zero Confidentiality & Authorization Breaches)**: Across all automated permission, redaction, revocation, and spreadsheet inspection tests, 0 unauthorized disclosures of phone, email, or official identity occur in responses, errors, filters, aggregates, audit logs, or restricted exports, and 0 national/organization IDs appear in ANY exported workbook (100% exclusion across all roles).
- **SC-003 (Zero Unauthorized Sensitive Mutations)**: 100% of direct or UI attempts by editors lacking sensitive-contact authorization to modify or clear existing phone, email, official identity, or redacted entity type are rejected atomically with 0 fields altered.
- **SC-004 (100% Project & Relationship Integrity)**: 0 cross-project stakeholder reads, edits, deletes, restores, communication-plan links, contractor selections, or non-member relationship-owner assignments succeed across two-project isolation tests.
- **SC-005 (Exact Register-to-Export & Matrix Parity)**: For every tested filter and sort combination (including paginated views and zero-result filters), exported workbook record count, unique record ID set, and ordering match the full filtered register with 0 discrepancies; `sum(matrix cells) + incomplete_count` equals the exact filtered count in 100% of views; and 0 spreadsheet cells contain executable formulas when inspected programmatically.
- **SC-006 (Concurrency Integrity)**: Under concurrent duplicate-identity submissions, 100% of trials persist exactly 1 active record and return a structured conflict error for the losing request with 0 unhandled server errors.
- **SC-007 (Bilingual, Responsive & Keyboard Accessibility)**: Core stakeholder workflows (create, validate, duplicate warn/cancel/confirm, edit, filter, matrix, delete confirm, export) complete without console errors or failed unexpected network requests across Persian desktop, English desktop, Persian mobile, English mobile, and keyboard-only browser checks.
- **SC-008 (Zero Regressions Across Integrated Modules)**: 100% of existing stakeholder regression tests (38 baseline tests) plus affected contractor selection, project contractor reference, subcontractor, communication plan, and daily report regression tests pass after implementation.

---

## Assumptions & Baseline Audit Summary

- **Confirmed Business Decisions**: All decisions in the consolidated stakeholder baseline (2026-12-23 `D06` identity policy and 2026-12-30 role, export, sensitive-edit, and export-authorization decisions) are final and binding.
- **Explicit Least-Privilege Permission Allocation**: Dedicated stakeholder export authorization is registered as a standalone project permission with explicit assignment (never implicitly granted to existing roles or organizational observers).
- **Backward Compatibility**: Existing operational consumers (contractor pickers, offline synchronization, daily reports, department activities) that retrieve the stakeholder list without pagination continue receiving all matching records. Existing legacy role values and legacy invalid contact values remain readable and preserved until explicitly updated by authorized users.
- **Current Feature Readiness Classification (2026-12-31)**:
  - *Implemented & Verified*: Base project stakeholder register storage & soft-delete, `D06` core identity/duplicate/restore workflow (38/38 existing automated checks passing), basic contact masking on reads, active contractor selection filter.
  - *Defective*: `G01` (restricted editor able to clear hidden contacts via direct update), `G02` (non-member relationship owner accepted), `G03` (invalid phone accepted), `G04` (inconsistent role filtering across casing/aliases), `G05` (search query ignored), `G06` (influence-interest matrix ignores filters and omits incomplete count), shadowed model-level validation, unmasked contact fields in general change audit logs.
  - *Partially Implemented*: Form missing `communication_need`, raw identifier entry for relationship owner and communication-plan stakeholder, communication-plan stakeholder link missing active/non-deleted validation, only 3 of 10 roles selectable, native browser confirmation prompts instead of accessible dialogs, register lacking search/filters/sorting/pagination/mobile cards.
  - *Missing*: 7 additional confirmed stakeholder roles & bilingual normalization (`A.3.04`), dedicated stakeholder export permission, shared filter/analytics/export logic, confidential spreadsheet export & audit trail (`A.3.03`), integrated data-quality & analytical views (`R02`–`R04`), full `T01`–`T25` acceptance verification (`A.3.05`).
  - *Out of Current Scope*: `US26` / `T26` (`A.3.C` unified correspondence/meeting links and `A.10` immutable versioned `stakeholder_status` standard report), PDF/CSV exports, automatic merge/restore.
