# Tasks: A.3 — Project Stakeholder Register (فهرست ذی‌نفعان پروژه)

**Input**: Design documents from `/specs/070-a3-stakeholder-register/`

**Prerequisites**: `plan.md` (required), `spec.md` (required), `research.md`, `data-model.md`, `contracts/stakeholders-api.md`, `contracts/permissions-matrix.md`, `quickstart.md`

**Tests**: Required by specification & constitution — write defect-reproduction / regression tests FIRST and verify they FAIL before implementing fixes; verify backend `pytest`, `pnpm typecheck`, Playwright E2E (`T01`–`T25`, `SC-01`–`SC-21`), and programmatic `openpyxl`/XML XLSX verification.

**Organization**: Tasks are grouped by Setup, Foundational prerequisites, User Stories (`US1`–`US11`, mapping `US01`–`US25`), and Polish/Documentation/Acceptance Evidence.

---

## Phase 1: Setup & Baseline Defect Reproduction (TDD Red Phase)

**Purpose**: Establish failing regression tests reproducing confirmed defects `G01`–`G06`, shadowed `Stakeholder.clean()`, communication-plan inactive/deleted link, and unredacted sensitive fields in `AuditLogMiddleware` before editing production code.

- [X] T001 Re-verify baseline 38 stakeholder tests pass on clean pre-change code in `apps/api/core/projects/tests/` (`test_central_data_stakeholders.py`, `test_contractor_stakeholder_filter.py`, `test_project_contractor_ref.py`, `test_stakeholder_contacts_acl.py`, `test_stakeholder_identity_dedup.py`)
- [X] T002 [P] Write failing defect-reproduction tests for `G01` (unauthorized PATCH clearing phone/email/identity/changing entity_type without `view_sensitive_contacts`), `G02` (non-member `relationship_owner`), `G03` (invalid `phone="abc"`), `G04` (`Owner` vs `owner` filter mismatch), `G05` (`q` search ignored), `G06` (matrix ignoring `status=active` & missing `incomplete_count`), shadowed `Stakeholder.clean()` influence/interest validation, and inactive `CommunicationPlan.stakeholder` link in `apps/api/core/projects/tests/test_a3_stakeholder_register.py`
- [X] T003 [P] Write failing test asserting `AuditLogMiddleware._redact_data` redacts `phone`, `email`, `identity_number`, and `national_id` in `apps/api/core/audit/tests.py`
- [X] T004 Run newly added reproduction tests via `pytest` and confirm expected failures before implementation

---

## Phase 2: Foundational Infrastructure (Blocking Prerequisites)

**Purpose**: Schema, permissions catalog, canonical 10-role normalization, model `clean()` consolidation, audit redaction, and shared query/quality foundation required by all stories.

**⚠️ CRITICAL**: Complete all tasks in Phase 2 before starting story-specific implementation.

- [X] T005 Register dedicated `export_stakeholders` (`Export stakeholders`) permission in `PERMISSIONS` and add `'export_stakeholders'` to `_DEFAULT_PM_EXCLUDED` in `apps/api/core/permissions/constants.py`
- [X] T006 [P] Create idempotent least-privilege catalog migration `apps/api/core/master_data/migrations/0024_a3_03_export_stakeholders_permission.py` inserting `Permission(codename='export_stakeholders', label='Export stakeholders')` without auto-assigning to existing roles
- [X] T007 [P] Add `'phone'`, `'email'`, `'identity_number'`, and `'national_id'` to `SENSITIVE_KEYS` in `apps/api/core/audit/middleware.py`
- [X] T008 Consolidate the two shadowed `clean(self)` methods on `Stakeholder` into a single `clean(self)` enforcing `influence`/`interest` (`None` or integer `1..5`) AND `identity_error(self.entity_type, self.identity_number)`, and add additive field `normalized_organization_name` (`CharField(max_length=220, blank=True, default='', editable=False)`) plus index `idx_stakeholder_proj_del_org` on `(project, is_deleted, normalized_organization_name)` in `apps/api/core/projects/models.py`
- [X] T009 Expand canonical role normalization for all 10 confirmed roles (`owner`, `consultant`, `contractor`, `subcontractor`, `supplier`, `designer`, `supervisor`, `permitting_authority`, `community_representative`, `other`) with Persian/English alias mapping while preserving blank and unrecognized legacy roles, update `contractor_queryset` to filter `normalized_role=CONTRACTOR_ROLE`, and add `validate_phone_number` + `validate_email_address` + `'organization_name': normalize_persian_text` to `NORMALIZERS` in `apps/api/core/projects/contractor_utils.py` and `apps/api/core/projects/services/stakeholder_identity.py`
- [X] T010 Create non-destructive additive + collision-safe backfill migration `apps/api/core/projects/migrations/0029_stakeholder_a3_register.py` adding `normalized_organization_name` + `idx_stakeholder_proj_del_org`, backfilling `normalized_organization_name`, and updating `normalized_role` only where no active `uniq_active_stakeholder_project_type_identity_role` collision occurs (preserving raw `role` untouched)
- [X] T011 [P] Create dry-run pre-migration audit management command `apps/api/core/projects/management/commands/audit_stakeholder_roles.py` reporting per-project raw role counts, unrecognized roles, and potential active unique-key collisions without mutating data
- [X] T012 Apply migrations (`manage.py migrate`) against local PostgreSQL and verify `manage.py audit_stakeholder_roles` and `manage.py verify_blueprint_schema` succeed cleanly

**Checkpoint**: Foundation ready — permissions, schema, 10-role normalization, contact validators, and audit redaction are in place.

---

## Phase 3: Priority P1 Stories — Isolation, Confidentiality, Sensitive-Edit Protection, Relationship Ownership, Validation, Roles & D06 (`US1`–`US6` / `US01`, `US03`–`US15`) 🎯 MVP

**Goal**: Close defects `G01`–`G04`, enforce atomic sensitive-field modification protection, active-member relationship ownership, strict phone/email/name/score validation, 10-role canonical behavior with legacy preservation, and full `D06` regression guarantees.

**Independent Test**: Run `test_a3_stakeholder_register.py` + all 38 baseline tests verifying `T01`, `T03`–`T15`, and `SC-01`–`SC-21`.

- [X] T013 [US2] Implement atomic server-side sensitive-field modification guard in `StakeholderSerializer` rejecting `PATCH` containing `phone`, `email`, `identity_number`, or changed `entity_type` with `403 permission_denied` when caller lacks `view_sensitive_contacts` (leaving all fields unmodified) while permitting initial `POST` creation per D06, and rejecting server-controlled fields (`id`, `project`, `project_id`, `is_deleted`, `deleted_at`, `contacts_redacted`, `normalized_*`) with `400 server_controlled_field` in `apps/api/core/projects/stakeholder_views.py`
- [X] T014 [US3] Implement save-time active project membership validation on `relationship_owner` (requiring active `ProjectMember` in `project_pk` on create and on owner changes, preserving unchanged historical inactive owners on unrelated edits, allowing `null` clear) and expose read-only `relationship_owner_name` and `relationship_owner_active` (without user phone/email) in `apps/api/core/projects/stakeholder_views.py`
- [X] T015 [US4] Implement consistent `name` (trimmed non-blank `1..200` chars), `organization_name` (`0..200` chars), integer `influence`/`interest` (`1..5` or `null`, rejecting `0`, `6`, decimals/booleans), `phone` (validated via `validate_phone_number` on create or changed phone, preserving display string including leading zero and extension, allowing unrelated edits on legacy invalid phones), and single-address `email` (`≤254` chars on create or changed email) validation in `apps/api/core/projects/stakeholder_views.py`
- [X] T016 [US5] Wire 10-role canonical write normalization (`validate_role` mapping known aliases to canonical codes while preserving blank `""` and unknown legacy strings) and add `Cache-Control: private, no-store` header on stakeholder responses in `apps/api/core/projects/stakeholder_views.py`
- [X] T017 [US1] [US6] Verify strict project isolation, D06 identity/warning/concurrency/soft-delete/explicit-restore rules (`SC-01`–`SC-21`), and add full backend tests for `T01`, `T03`–`T15`, and `G01`–`G04` in `apps/api/core/projects/tests/test_a3_stakeholder_register.py`

**Checkpoint**: All P1 security, confidentiality, ownership, validation, role, and D06 backend invariants verified.

---

## Phase 4: Priority P2 Stories — Unified Search/Filter/Pagination, Communication Plans, Matrix & Analytics (`US7`–`US9` / `US02`, `US16`–`US18`, `US21`)

**Goal**: Implement the single shared query, filter, sort, pagination, quality-indicator, filtered matrix (`R05`), and integrated analytics (`R02`–`R04`) backend pipeline, plus active same-project `CommunicationPlan` stakeholder validation (`T16`).

**Independent Test**: Run `test_a3_stakeholder_register.py` verifying `T02`, `T16`, `T17`, `T18`, `T21` (including the exact `reports.mdx#example` numerical assertions for authorized and restricted users).

- [X] T018 [US7] [US9] Create shared server-side query, validation, quality-indicator, matrix, and analytics service in `apps/api/core/projects/services/stakeholder_query.py` implementing: single-value repeated-param rejection (`400 ambiguous_query_parameter`), Persian/English normalized `q` search (`≤200` chars) over `normalized_name` OR `normalized_organization_name` only, `role` (`normalized_role` + `__empty__`), `status` (`active`/`inactive`), `entity_type` (`person`/`organization`), `relationship_owner` (UUID or `unassigned`), `issue` (`missing_role`, `missing_owner`, `missing_scores`, `missing_need`, plus `view_sensitive_contacts`-gated `no_contact`, `invalid_contact` raising `403` when unauthorized), deterministic `ordering` (`name`, `-name`, `role`, `-role`, `status`, `-status` tie-broken by `normalized_name`, `id`), opt-in pagination (`page >= 1`, `page_size` default 50 max 100), batched single-query active-member set + `select_related('relationship_owner')`, `compute_stakeholder_issues()`, `build_stakeholder_matrix()`, and `build_stakeholder_analytics()` (`R02`, `R03` omitted without `S`, `R04` excluding contact issues from restricted union count)
- [X] T019 [US7] [US8] [US9] Wire `StakeholderViewSet.list()` (opt-in pagination + `count` + `quality_issues` + `relationship_owner_name`/`active`), `StakeholderMatrixView` (shared filters + `cells`, `total_count`, `complete_count`, `incomplete_count`), new `StakeholderAnalyticsView` (`GET stakeholders/analytics/`), and tighten `CommunicationPlanSerializer.validate_stakeholder()` (reject inactive/deleted/cross-project stakeholder on create or link change, add read-only `stakeholder_name`) in `apps/api/core/projects/stakeholder_views.py` and `apps/api/core/projects/urls.py`
- [X] T020 [US7] [US8] [US9] Add comprehensive backend tests covering `T02` (Persian search, combined filters, pagination parity, unpaginated backward compatibility, repeated/invalid param `400`), `T16` (communication plan active/inactive/deleted/cross-project validation on create & PATCH), `T17` (filtered matrix + incomplete count), `T18` (contractor picker & `Subcontractor` independence + historical snapshot retention), and `T21` (`R02`–`R04` numerical accuracy with/without `S` and zero-active "not calculable") in `apps/api/core/projects/tests/test_a3_stakeholder_register.py`

**Checkpoint**: Shared query, filtered matrix, R02–R04 analytics, and project relationships verified end-to-end on the backend.

---

## Phase 5: Priority P2 Stories — Confidential Excel Export `A.3.03` (`US10` / `US19`, `US20`, `US22`, `US23`, `US24`)

**Goal**: Implement `GET /api/v1/projects/{project_pk}/stakeholders/export.xlsx` with dedicated `StakeholderExportPermission` (`active member + view_project + export_stakeholders`), 11 vs 13 columns (`A3-1`), zero national IDs, formula injection safety, PII-in-public-fields guard, RTL/LTR print layout, safe JSON errors, and zero-PII audit logging.

**Independent Test**: Run `test_a3_stakeholder_export.py` programmatically inspecting generated XLSX files via `openpyxl(..., data_only=False)` AND raw ZIP XML parts (`sharedStrings.xml`, `worksheets/*.xml`, `docProps/*.xml`, comments, hyperlinks).

- [X] T021 [US10] Implement `apps/api/core/projects/services/stakeholder_export.py` providing: strict PII-in-public-field & `q` detector (without echoing sensitive value), `A3-1` single-sheet XLSX renderer (RTL in `fa`, LTR in `en`, metadata rows 1–3 with UTC + local offset + export ID + row count + effective filters + ordering + confidentiality level, frozen/auto-filtered header row 4, 11 public columns or 13 columns with text `@` Phone & Email for `S`, zero `identity_number`/`communication_need`/`normalized_*`, `literalize_cell` on every string cell, `configure_report_print(sheet, title_rows='1:4', landscape=True)`), safe filename generator `stakeholders-{safe_code}-{utc}.xlsx`, and zero-PII `AuditLog` writer for `success`, `denied`, `invalid_request`, and `error` outcomes
- [X] T022 [US10] Add `StakeholderExportPermission` (active project member + `view_project` + `export_stakeholders`, zero observer/subcontractor-export bypass, recording denied audit events without row counts) and `StakeholderExportXlsxView` (`GET stakeholders/export.xlsx` ignoring pagination, setting `Cache-Control: private, no-store` and `X-Stakeholder-Export-*` headers, catching unexpected exceptions as `500 stakeholder_export_failed` JSON with `export_id` and no partial file) in `apps/api/core/projects/stakeholder_views.py` and register route in `apps/api/core/projects/urls.py`
- [X] T023 [US10] Write comprehensive export test suite in `apps/api/core/projects/tests/test_a3_stakeholder_export.py` covering `T19` (paginated view -> full filtered XLSX UUID & ordering parity), `T20` (11 vs 13 columns + raw ZIP/XML zero-leak scan for phone/email/national ID), `T22` (`=1+1`, `@Org`, `+12025550101`, `0912...` zero formula cells + Persian RTL & English LTR print setup), `T23` (revoking `S` -> 11 cols, revoking `X` -> `403`, observer/`export_subcontractors`/inactive member -> `403`, audit log verification with zero PII), `T24` (zero-row valid workbook, invalid filter `400` JSON, PII-in-public-field guard `400` JSON without echo, simulated generation failure `500` JSON without partial file)
- [X] T024 Run full backend stakeholder + audit + affected-domain regression pytest suites and verify 100% pass

**Checkpoint**: Entire backend A.3 implementation and automated test suite green.

---

## Phase 6: Priority P2/P3 Stories — Frontend API, Bilingual Localization, Accessible Responsive UI (`US1`–`US11` / `US01`–`US25`)

**Goal**: Deliver a native Velora bilingual (Persian RTL & English LTR), responsive desktop/mobile, keyboard-accessible stakeholder workspace with all 10 roles, 3-section create/edit form (including `communication_need` and searchable active-member `relationship_owner` selector), search/filters/sorting/pagination, integrated `R02`–`R05` analytical views, active-stakeholder communication plan picker, accessible `AlertDialog` confirmations, and permission-gated Excel download.

**Independent Test**: `pnpm typecheck`, `pnpm --filter web build`, and live Playwright E2E across `a3-02-stakeholder-dedup.spec.ts` and `a3-stakeholder-register.spec.ts` (`T01`–`T25`, `SC-01`–`SC-21`, `fa`/`en`, desktop/mobile, keyboard-only, real browser XLSX downloads).

- [X] T025 [P] Update `apps/web/src/app/lib/api-client.ts` (if needed to return response metadata headers / propagate structured `ApiRequestError` from `downloadApiAttachment`) and extend `apps/web/src/app/lib/api/central-data.ts` with updated `StakeholderRow` (`relationship_owner_name`, `relationship_owner_active`, `quality_issues`), `StakeholderListParams`, `StakeholderListResponse`, `StakeholderMatrixResponse`, `StakeholderAnalyticsResponse`, `fetchStakeholderAnalytics`, filtered `fetchStakeholderMatrix`, `exportStakeholdersXlsx`, and `updateCommunicationPlan` (all accepting `AbortSignal`)
- [X] T026 [P] Add complete Persian and English localization keys (10 stakeholder roles, quality indicators, validation errors, `export_stakeholders` permission label, analytics `R02`–`R05`, export status/errors, empty/loading/error states, accessible dialog labels) in `apps/web/src/app/locales/fa.json` and `apps/web/src/app/locales/en.json`
- [X] T027 [P] Create role metadata, legacy/blank role display helpers, and client-side contact/score validation mirroring server rules in `apps/web/src/components/stakeholders/stakeholder-roles.ts`
- [X] T028 [P] Create accessible, keyboard-navigable searchable active-member relationship-owner combobox (displaying active project member names only, clearable, preserving inactive historical owner with review badge) in `apps/web/src/components/stakeholders/MemberOwnerSelect.tsx`
- [X] T029 [P] Create 3-section bilingual `StakeholderForm` (Identity & 10-Role select with legacy preservation, Contact & Official Identity with LTR inputs and redacted-edit lockout without `S`, Assessment scores `1..5`, `communication_need`, and `MemberOwnerSelect`) preserving existing `data-testid` contracts in `apps/web/src/components/stakeholders/StakeholderForm.tsx`
- [X] T030 [P] Create integrated `StakeholderAnalyticsPanel` (`R02` clickable role×status breakdown, `R03` contact coverage gated strictly by `canContacts`, `R04` active ownership/assessment completeness clickable KPIs, `R05` filtered 5×5 influence-interest matrix + incomplete count) in `apps/web/src/components/stakeholders/StakeholderAnalyticsPanel.tsx`
- [X] T031 [P] Create responsive `StakeholderRegisterList` (desktop accessible table + mobile expandable cards, localized 10-role/status/quality badges, redacted contact indicator, expandable `communication_need` details, Edit & Delete actions) and `CommunicationPlansSection` (searchable active same-project stakeholder dropdown replacing raw UUID input) in `apps/web/src/components/stakeholders/StakeholderRegisterList.tsx` and `apps/web/src/components/stakeholders/CommunicationPlansSection.tsx`
- [X] T032 Integrate full workspace in `apps/web/src/app/routes/project-stakeholders.tsx`: project- and permission-keyed TanStack Queries with `AbortSignal`, unified search/filter/sort/pagination controls, disabled export button during loading/error/download stripping pagination params, Radix `AlertDialog` for delete and restore confirmations (replacing `window.confirm`), focus-managed duplicate warning `Dialog`, permission-gated deleted history notice, and clean project-switch reset
- [X] T033 Run `pnpm typecheck` and `pnpm --filter web build` to verify zero TypeScript or bundle errors

**Checkpoint**: Frontend compiles cleanly and is ready for comprehensive live browser verification.

---

## Phase 7: End-to-End Browser Verification, Real XLSX Inspection & Regression (`A.3.05`)

**Goal**: Prove `T01`–`T25`, `SC-01`–`SC-21`, bilingual desktop/mobile/keyboard UX, real downloaded XLSX integrity, and zero regressions across affected Velora modules.

- [X] T034 Align `apps/web/e2e/tests/a3-02-stakeholder-dedup.spec.ts` with accessible delete confirmation `AlertDialog` (preserving every D06 assertion in both `fa` and `en`) and run it against live local API + web servers
- [X] T035 Write comprehensive live E2E suite `apps/web/e2e/tests/a3-stakeholder-register.spec.ts` covering `T01`–`T25` & `SC-01`–`SC-21` using the documented synthetic two-project fixtures (`A1`–`A6`, `B1`), testing Persian desktop, English desktop, Persian mobile (`390×844`), English mobile (`390×844`), keyboard-only navigation, permission revocation, and programmatically verifying real browser-downloaded `.xlsx` files via Python `openpyxl` + ZIP XML inspection
- [X] T036 Execute both Playwright E2E suites against live PostgreSQL + Redis + Django API + Vite dev server, investigate and fix any UI, console, network, or assertion failures until 100% pass
- [X] T037 Run full backend affected-domain regression suites (`projects/tests/`, `inventory/test_department_activity_contractor_*.py`, `subcontractors/tests/test_a2_*.py`, `permissions/tests/test_nested_export_redaction.py`, `audit/tests.py`) and verify 100% pass

---

## Phase 8: Documentation, Delivery Plan, Decision Tree, Traceability & Final Verification

**Goal**: Update Fumadocs stakeholder documentation, decision-tree docs, delivery-plan status, graphify knowledge graph, and produce the full Requirement Traceability Matrix (`US01`–`US25`, `T01`–`T25`) without falsely claiming customer UAT sign-off.

- [X] T038 [P] Update `apps/docs/content/docs/stakeholders/gaps.mdx`, `acceptance.mdx`, `index.mdx`, `project.mdx`, and `reports.mdx` separating historical 2026-12-30 findings from verified current implementation and executed test evidence (explicitly keeping formal customer acceptance sign-off pending PM approval)
- [X] T039 [P] Update `docs/decision-tree/login/submit-valid-credentials/select-project/[navigate-stakeholders]/` (add `[export-stakeholders]` and update `README.md` + child nodes for filters, analytics, and sensitive-field edit rules) and update `docs/decision-tree/README.md` index
- [X] T040 Update `apps/web/src/app/data/delivery-plan.ts` (mark `A.3.03`, `A.3.04`, `A.3.05` `implemented` with verified technical notes while noting formal customer acceptance remains open) and `apps/web/src/config/delivery-plan-status.ts` (include `A.3.03`, `A.3.04`, `A.3.05` in `/projects/:id/stakeholders` rule so navigation shows complete) + update `apps/web/src/config/delivery-plan-pages.test.ts` if affected
- [X] T041 Create Requirement Traceability Matrix artifact in `specs/070-a3-stakeholder-register/traceability-matrix.md` mapping Business Requirement -> Fumadocs Reference -> Spec FR -> US01–US25 -> Task ID -> Changed Files -> Automated Test -> T01–T25 -> Verification Evidence -> Final Status (`PASS` / `OUT OF SCOPE`)
- [X] T042 Validate `pnpm typecheck`, `pnpm --filter web build`, `pnpm --filter docs build` (Fumadocs links & search), run `graphify update .`, and re-run final verification checks against the clean final tree (never pushing, merging, or modifying unrelated user files)

---

## Dependencies & Execution Order

- **Phase 1 (Setup/TDD Red)**: Must complete first so every defect (`G01`–`G06`, model `clean()`, `CommunicationPlan`, `AuditLogMiddleware`) is reproduced as a failing test before code edits.
- **Phase 2 (Foundational)**: Depends on Phase 1; blocks Phases 3–5. Tasks `T005`, `T006`, `T007`, `T011` can execute in parallel.
- **Phase 3 (P1 Core/Security)**: Depends on Phase 2 (`T008`–`T012`). Tasks `T013`–`T016` modify `stakeholder_views.py` sequentially, verified by `T017`.
- **Phase 4 (P2 Query/Matrix/Analytics)**: Depends on Phase 2 and Phase 3 (`T018` -> `T019` -> `T020`).
- **Phase 5 (P2 Excel Export)**: Depends on Phase 2 (`T005`–`T006`) and Phase 4 (`T018` shared query service). `T021` -> `T022` -> `T023` -> `T024`.
- **Phase 6 (Frontend UI)**: API client (`T025`), locales (`T026`), and standalone components (`T027`–`T031`) can be authored in parallel once API contracts are finalized; route integration (`T032`) depends on `T025`–`T031`, followed by `T033`.
- **Phase 7 (Live E2E & Regressions)**: Depends on Phases 5 and 6 passing.
- **Phase 8 (Docs, Delivery Plan & Final Build)**: Depends on Phase 7 evidence passing; `T038` and `T039` can run in parallel before `T041` and `T042`.

## Phase 9: Convergence

- [X] T043 Enforce score-range and official-identity validation on direct Stakeholder model/domain writes and add regression coverage per FR-004, FR-008 (partial)

## Phase 10: Convergence

- [X] T044 CRITICAL: Enforce organization-scoped read observation (`observation_scope_required = True`) on `StakeholderViewSet`, `StakeholderMatrixView`, `StakeholderAnalyticsView`, and `CommunicationPlanViewSet` in `apps/api/core/projects/stakeholder_views.py` and update `apps/api/core/projects/tests/test_a3_stakeholder_register.py` to assert `403` for unassigned/foreign-organization observers and `200` (redacted, no `contact_coverage`) for same-organization active `owning_unit` observers per Constitution I, FR-001 (contradicts)
- [X] T045 Allowlist `ordering` against `ORDERING_FIELDS` before recording `AuditLog` entries in `StakeholderExportXlsxView` and reconcile unused `StakeholderExportPermission` in `apps/api/core/projects/stakeholder_views.py` with regression tests in `apps/api/core/projects/tests/test_a3_stakeholder_export.py` confirming untrusted query strings are never written to audit logs per FR-015, SC-002 (partial)
- [X] T046 Expand `detect_sensitive_pattern()` and `validate_export_public_safety()` in `apps/api/core/projects/services/stakeholder_export.py` to detect hyphen/space-formatted valid Iranian national/organization IDs, formatted Iranian landlines (`021-8877-6655`, `(021) 88776655`), formatted/`00`-prefixed international phones (`+1-202-555-0101`, `0012025550101`), and unrecognized legacy `row.role` values without false positives on formula/code inputs, with regression tests in `apps/api/core/projects/tests/test_a3_stakeholder_export.py` per FR-014, US10/AC5 (partial)
- [X] T047 Add communication-plan edit and accessible delete controls plus a searchable active same-project stakeholder picker in `apps/web/src/components/stakeholders/CommunicationPlansSection.tsx`, and wire `AbortSignal` through `fetchCommunicationPlans`, `updateCommunicationPlan`, and `handleExport` in `apps/web/src/app/lib/api/central-data.ts` and `apps/web/src/app/routes/project-stakeholders.tsx` per FR-012, US8/AC1, plan: CommunicationPlansSection (partial)
- [X] T048 Align legacy unknown role filter option values between `apps/web/src/components/stakeholders/StakeholderAnalyticsPanel.tsx` and `apps/web/src/app/routes/project-stakeholders.tsx` (using consistent normalized/raw values and preserving the currently selected legacy role option when filtered analytics return zero buckets) per FR-003, FR-013, US9/AC1 (partial)
- [X] T049 Fix inaccurate pytest function citations and `calculable=false` reference in `specs/070-a3-stakeholder-register/traceability-matrix.md` to match the exact automated tests and `coverage_pct: null` contract, and update `apps/docs/content/docs/stakeholders/project.mdx` to document `ownership_and_assessment` instead of `completeness` per T038, T041 (contradicts)

## Phase 11: Convergence

- [X] T050 CRITICAL — Validate all free text emitted in `apps/api/core/projects/services/stakeholder_export.py`, including the role filter rendered in A3 even on zero-row exports. Catch emails followed by punctuation and adjacent formatted phone numbers. Reject prohibited values with localized, non-echoing 400 JSON and verify both workbook profiles in `test_a3_stakeholder_export.py` per Constitution I/IV, FR-014, US10/AC2/AC5, T046 (contradicts)
- [X] T051 CRITICAL — Prevent official identifiers in legacy phone/email values from reaching the 13-column workbook in `stakeholder_export.py`. Test a checksum-valid ID stored as a legacy contact, scan the XLSX XML, and preserve legitimate phone formatting and leading zeros per Constitution I, FR-014, US10/AC3, SC-002 (contradicts)
- [X] T052 CRITICAL — Make `apps/api/core/projects/management/commands/audit_stakeholder_roles.py` select only pre-0029 columns. Run the command against the 0028 schema with colliding active aliases, verify per-project reporting without writes, then test 0029 preservation and rollback per Constitution II, plan: migration strategy, T010–T012 (contradicts)
- [X] T053 CRITICAL — Map API field errors for identity, entity type, contacts and owner to the corresponding controls in `project-stakeholders.tsx`, `StakeholderForm.tsx` and `MemberOwnerSelect.tsx`. Associate localized errors with the controls, focus the first invalid input and preserve the draft on rejection. Restore focus to the initiating control on warning or confirmation dismissal. Verify in both languages per Constitution VII, FR-016, US3/AC2, US6/AC1, US11/AC1 (partial)
- [X] T054 CRITICAL — Complete `apps/web/e2e/tests/a3-stakeholder-register.spec.ts` with the full create, validation, warning/cancel/confirm, edit, filter, matrix, delete and download workflows in fa/en on desktop and mobile, plus keyboard-only operation and focus return. Switch projects in-app during a delayed request, check for transient stale rows and track unexpected request failures with only case-specific exclusions. After the remaining Phase 11 fixes, re-run the planned final suites and align `traceability-matrix.md`, acceptance docs and delivery notes with actual evidence per Constitution VI, SC-001, SC-007, T035–T042 (partial)
- [X] T055 Clear sensitive stakeholder data on permission loss and account/project changes in `apps/web/src/app/routes/project-stakeholders.tsx`. Scope the active picker query by authorization, cancel and evict old results, clear stale identity, phone and email values from mounted edit controls and pending confirmation state and refresh permissions and masked views on live export downgrade even with unchanged count. Test revoking contacts with an edit open and an export in progress per FR-001, FR-006, US2/AC1, spec: permission revocation mid-session (partial)
- [X] T056 Cover the complete authorized export pipeline in `StakeholderExportXlsxView` with a consistent error boundary, including query and safety check failures. Return safe JSON with export ID, record one error outcome, and prevent successful unaudited downloads when audit persistence fails in `record_stakeholder_export_audit`. Stub both failures in `test_a3_stakeholder_export.py` per FR-014, FR-015, US10/AC7/AC8 (partial)
- [X] T057 Render all 25 influence × interest positions in `StakeholderAnalyticsPanel.tsx` using the filtered R05 response, including empty cells, public identifiers/names only and a separate incomplete count. Verify sparse, full and empty results on desktop and mobile per FR-013, US8/AC2, T030 (partial)
- [X] T058 Handle loading, failure and retry separately for matrix, analytics, plans and their selection data in `project-stakeholders.tsx` and child components. Verify failed requests cannot appear as zero counts or empty datasets per FR-016, US7/AC4, T026, T032 (partial)
- [X] T059 Reconcile requested page with the returned total in `project-stakeholders.tsx` and refetch the last valid page when the current one disappears. Test deleting or filtering out the sole row on page 2 while page 1 still has rows per FR-011, US7/AC3/AC4, T032 (partial)
- [X] T060 Align single-address email validation between `stakeholder-roles.ts` and `stakeholder_identity.py` with shared boundary cases including consecutive dots in the local part and single-label domains. Preserve unchanged legacy invalid addresses on unrelated edits per FR-004, US4/AC2, T015, T027 (partial)
