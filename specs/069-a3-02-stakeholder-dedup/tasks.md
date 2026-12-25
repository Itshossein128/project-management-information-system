---

description: "Actionable, dependency-ordered task list for A.3.02 stakeholder duplicate & identity controls"
---

# Tasks: A.3.02 — کنترل ثبت و ویرایش اطلاعات تکراری ذی‌نفعان

**Input**: Design documents from `specs/069-a3-02-stakeholder-dedup/`  
**Prerequisites**: [plan.md](plan.md), [spec.md](spec.md), [research.md](research.md), [data-model.md](data-model.md), [contracts/stakeholders-api.md](contracts/stakeholders-api.md), [contracts/stakeholders-ui.md](contracts/stakeholders-ui.md), [quickstart.md](quickstart.md)  
**Policy Reference**: [`docs/delivery/A3-01-stakeholder-identity-policy.md`](../../docs/delivery/A3-01-stakeholder-identity-policy.md) (D06 Confirmed `2026-12-23`)

**Tests**: Included per `spec.md` (`SC-001`..`SC-006`), `quickstart.md` (`SC-01`..`SC-21`), and Constitution Principle VI (evidence-based verification across pytest, migrations, typecheck, and bilingual Playwright E2E).

**Organization**: Tasks are grouped by user story (`US1`, `US2`, `US3`) so each increment can be implemented and verified independently.

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no dependencies on incomplete tasks)
- **[Story]**: User story mapping (`[US1]`, `[US2]`, `[US3]`) — used only in user story phases
- Exact repository-relative file paths are included in every task

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Verify local runtime prerequisites and prepare module/test scaffolds without changing existing behavior yet.

- [X] T001 Verify PostgreSQL (`:5433`), Redis (`:6379`), Django 4.2.11 venv, and baseline green tests in `apps/api/core/projects/tests/test_central_data_stakeholders.py`, `apps/api/core/projects/tests/test_contractor_stakeholder_filter.py`, and `apps/api/core/projects/tests/test_stakeholder_contacts_acl.py`
- [X] T002 [P] Create service and test module scaffolds in `apps/api/core/projects/services/stakeholder_identity.py` and `apps/api/core/projects/tests/test_stakeholder_identity_dedup.py` per `specs/069-a3-02-stakeholder-dedup/plan.md`

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: Core normalization/validation primitives, `Stakeholder` schema & partial unique constraint, migrations, permission registration, redaction keys, i18n keys, and frontend API types required before any user story.

**⚠️ CRITICAL**: Complete all Phase 2 tasks before starting Phase 3 (`US1`), Phase 4 (`US2`), or Phase 5 (`US3`).

- [X] T003 Implement pure deterministic normalization and Iranian identity validation functions in `apps/api/core/projects/services/stakeholder_identity.py`: `normalize_persian_text` (`ي`→`ی`, `ك`→`ک`, `ة`→`ه`, `أ`/`إ`→`ا`, strip diacritics `\u064b-\u065f`/`\u0670` and kashida `\u0640`, collapse ZWNJ `\u200c` and whitespace to single space, Persian/Arabic digits to ASCII, `casefold()`), `normalize_role_key` (calling `normalize_stakeholder_role` then `normalize_persian_text`), `normalize_phone_key` (ASCII digits, split `داخلی`/`ext`/`x`/`#` extension with `#<ext>` suffix, canonicalize Iranian `+98`/`0098`/`98`/`0` prefix), `normalize_email_key` (`strip().lower()`), `normalize_identity_number` (ASCII digits, strip spaces/hyphens), `validate_iranian_national_id` (exact 10 ASCII digits, non-repeating, mod-11 check digit), and `validate_iranian_organization_national_id` (exact 11 ASCII digits, non-repeating, weighted `[29, 27, 23, 19, 17, 29, 27, 23, 19, 17]` with `d = d[9] + 2` mod-11 check digit)
- [X] T004 Extend `Stakeholder` in `apps/api/core/projects/models.py` with `StakeholderEntityType` (`person` / `organization`), `entity_type = models.CharField(max_length=20, choices=StakeholderEntityType.choices, blank=True, default='')`, `identity_number = models.CharField(max_length=20, blank=True, default='')`, `normalized_name = models.CharField(max_length=220, blank=True, default='')`, `normalized_role = models.CharField(max_length=120, blank=True, default='')`, `normalized_phone = models.CharField(max_length=40, blank=True, default='')`, `normalized_email = models.CharField(max_length=254, blank=True, default='')`, `normalized_identity_number = models.CharField(max_length=20, blank=True, default='')`, partial `UniqueConstraint` `uniq_active_stakeholder_project_type_identity_role` on `('project', 'entity_type', 'normalized_identity_number', 'normalized_role')` with `condition=Q(is_deleted=False, status=StakeholderStatus.ACTIVE) & ~Q(entity_type='') & ~Q(normalized_identity_number='')`, indexes `idx_stakeholder_proj_role_name` (`['project', 'is_deleted', 'normalized_role', 'normalized_name']`) and `idx_stakeholder_proj_del_ident` (`['project', 'is_deleted', 'entity_type', 'normalized_identity_number', 'normalized_role']`), plus automatic `normalized_*` recomputation in `Stakeholder.save()` (preserving `update_fields`) and identity validation in `Stakeholder.clean()`
- [X] T005 Create schema + backfill migration `apps/api/core/projects/migrations/0027_stakeholder_identity_dedup.py` (depending on `0026_remove_executionlocation_uniq_exec_location_project_code_and_more`) adding the new fields, running a `RunPython` backfill over all existing `Stakeholder` rows (including soft-deleted) to populate `normalized_*` without altering existing user data, and creating `uniq_active_stakeholder_project_type_identity_role`, `idx_stakeholder_proj_role_name`, and `idx_stakeholder_proj_del_ident` with clean reverse support
- [X] T006 [P] Register `'view_deleted_stakeholders': 'View deleted stakeholder history'` in `apps/api/core/permissions/constants.py` (granted by default to `project_manager` and excluded from other roles), add `'view_deleted_stakeholders'` to the organizational-observation exclusion list in `apps/api/core/permissions/project.py`, and add `'identity_number'` and `'national_id'` to `CONTACT_KEYS` in `apps/api/core/permissions/redaction.py`
- [X] T007 Create permission catalog data migration `apps/api/core/master_data/migrations/0021_a3_02_stakeholder_deleted_permission.py` (depending on `0020_shared_measurement_units`) inserting `('view_deleted_stakeholders', 'View deleted stakeholder history')` into `master_data.Permission` and attaching it to existing `project_manager` roles (safe no-op reverse following `0018_a2_subcontractor_permissions.py`)
- [X] T008 [P] Add bilingual localization keys for `entity_type`, `identity_number` (person national ID / organization national ID), duplicate blocking errors, duplicate warning confirmation dialog (`continue` / `cancel`), row edit/delete controls, and deleted-history notice in `apps/web/src/app/locales/fa.json` and `apps/web/src/app/locales/en.json`
- [X] T009 [P] Update `StakeholderRow` (`entity_type`, `identity_number`, `deleted_history_notice`), add `StakeholderEntityType` / `DeletedStakeholderHistoryNotice` types, support `confirm_duplicate` in `createStakeholder` and `updateStakeholder`, and add `deleteStakeholder` and `restoreStakeholder` functions in `apps/web/src/app/lib/api/central-data.ts`

**Checkpoint**: Foundation complete — migrations apply cleanly, permission & redaction constants are wired, and user story phases can now proceed.

---

## Phase 3: User Story 1 — جلوگیری قطعی از ثبت هویت تکراری در همان پروژه و نقش (Priority: P1) 🎯 MVP

**Goal**: Allow optional `entity_type` + validated `identity_number` on stakeholder creation, block duplicate active identities in the same `(project, entity_type, normalized_identity_number, normalized_role)` atomically (including concurrency/retries), allow cross-project/cross-role/inactive/`Subcontractor`-homonymous creation, and redact `identity_number` for users without `view_sensitive_contacts`.

**Independent Test**: Creating an active organization/person with a valid ID blocks a second active create with the same ID (even with Persian digits or role alias `پیمانکار`→`contractor`) via `409 stakeholder_duplicate_identity`, while allowing creation without an ID, in another project, in another role, alongside an inactive record, or alongside a homonymous `Subcontractor`; unauthorized viewers/editors never receive `identity_number` in GET/POST/error responses.

### Tests for User Story 1 ⚠️

> **NOTE: Write these tests FIRST and verify they FAIL before implementing T011–T013.**

- [X] T010 [P] [US1] Write API, DB constraint, and concurrency tests covering `SC-01`..`SC-09` (optional IDs, `400` codes `entity_type_required_for_identity` / `invalid_national_id` / `invalid_organization_national_id`, `409 stakeholder_duplicate_identity` with Persian digits and role alias `پیمانکار`, distinct valid IDs allowed, cross-project/cross-role/inactive/`Subcontractor` coexistence allowed, and concurrent `IntegrityError` mapped to `409`) in `apps/api/core/projects/tests/test_stakeholder_identity_dedup.py`
- [X] T011 [P] [US1] Extend contact ACL and export redaction tests to assert `identity_number` is redacted (`None`, `contacts_redacted: True`) without `view_sensitive_contacts` in `apps/api/core/projects/tests/test_stakeholder_contacts_acl.py` and `apps/api/core/permissions/tests/test_redaction.py`

### Implementation for User Story 1

- [X] T012 [US1] Implement `validate_identity_fields` (`entity_type_required_for_identity`, `invalid_national_id`, `invalid_organization_national_id`), `check_active_identity_conflict` (scoped to `project_id`, `is_deleted=False`, `status='active'`, `entity_type`, `normalized_identity_number`, `normalized_role`, raising privacy-safe `ConflictError(..., code='stakeholder_duplicate_identity')` with `can_continue: False`), and `save_stakeholder_with_dedup` (`transaction.atomic()` converting `IntegrityError` on `uniq_active_stakeholder_project_type_identity_role` to the same `409`) in `apps/api/core/projects/services/stakeholder_identity.py`
- [X] T013 [US1] Update `StakeholderSerializer` (expose `entity_type` and `identity_number`, run `validate_identity_fields`, redact `identity_number = None` when `not _user_may_view_sensitive_contacts`) and `StakeholderViewSet.perform_create` (delegate create save through `save_stakeholder_with_dedup`) in `apps/api/core/projects/stakeholder_views.py`
- [X] T014 [US1] Add `entity_type` select (`data-testid="stakeholder-entity-type"`), dynamic-label optional `identity_number` input (`data-testid="stakeholder-identity-number"`), redacted-safe list display, and blocking `409 stakeholder_duplicate_identity` error alert (`data-testid="stakeholder-duplicate-error"`, `role="alert"`, preserving inputs with no continue button) in `apps/web/src/app/routes/project-stakeholders.tsx`
- [X] T015 [US1] Run `pytest` against `apps/api/core/projects/tests/test_stakeholder_identity_dedup.py`, `apps/api/core/projects/tests/test_stakeholder_contacts_acl.py`, `apps/api/core/projects/tests/test_contractor_stakeholder_filter.py`, `apps/api/core/projects/tests/test_central_data_stakeholders.py`, and `apps/api/core/permissions/tests/test_redaction.py` to confirm US1 passes independently

**Checkpoint**: User Story 1 (MVP) is fully functional, privacy-safe, and verified independently.

---

## Phase 4: User Story 2 — هشدار قابل ادامه برای تکرار احتمالی و مجاز بودن همنامی / تماس مشترک (Priority: P1)

**Goal**: Trigger a continuable warning (`409 stakeholder_possible_duplicate`) ONLY when normalized `name` AND at least one non-empty normalized contact (`phone` or `email`) match another non-deleted stakeholder in the same project and role (without distinct valid IDs), allow homonymy alone / shared contact alone / empty contacts without warning, support explicit `confirm_duplicate: true` continuation, and prevent any leakage of contact or other-record details when the user lacks `view_sensitive_contacts`.

**Independent Test**: Homonymous names with different/empty contacts and different names sharing an office phone or generic email save immediately (`201`) with zero warnings; matching normalized Persian name + normalized phone/email in the same project and role returns `409 stakeholder_possible_duplicate` (`can_continue: true`), scrubs all sensitive/other-record details for editors lacking `view_sensitive_contacts`, and saves (`201`) when resubmitted with `confirm_duplicate: true`.

### Tests for User Story 2 ⚠️

> **NOTE: Write these tests FIRST and verify they FAIL before implementing T017–T019.**

- [X] T016 [P] [US2] Write backend API and ACL tests covering `SC-10`..`SC-16` (homonymy alone allowed, shared office phone/email alone allowed, empty contacts allowed, Persian/Arabic `ک`/`ي`/ZWNJ + Iranian phone `+98`/`09...` or case-insensitive email match in same project and role returning `409 stakeholder_possible_duplicate`, distinct phone extensions `#101` vs `#102` not colliding, distinct valid IDs bypassing warning, different role/project bypassing warning, retry with `confirm_duplicate: True` succeeding `201`, and neutral non-leaking warning body without `phone`/`email`/`identity_number`/`matched_channels`/`name` for editor lacking `view_sensitive_contacts`) in `apps/api/core/projects/tests/test_stakeholder_identity_dedup.py`

### Implementation for User Story 2

- [X] T017 [US2] Implement `check_possible_duplicate` in `apps/api/core/projects/services/stakeholder_identity.py` querying `Stakeholder.objects.filter(project_id=..., is_deleted=False, normalized_role=..., normalized_name=...)` where `normalized_name != ''` and matching non-empty `normalized_phone` or `normalized_email`, skipping candidates when both sides have distinct valid same-type `normalized_identity_number`, bypassing when `confirm_duplicate=True`, and raising `ConflictError(..., code='stakeholder_possible_duplicate')` with neutral zero-leak details when `can_view_sensitive_contacts` is `False`
- [X] T018 [US2] Add write-only `confirm_duplicate = serializers.BooleanField(default=False, required=False, write_only=True)` to `StakeholderSerializer` and invoke `check_possible_duplicate` inside `StakeholderViewSet.perform_create` in `apps/api/core/projects/stakeholder_views.py`
- [X] T019 [US2] Add accessible probable-duplicate confirmation dialog/panel (`data-testid="stakeholder-duplicate-warning"`, `role="alertdialog"`, `Escape`/keyboard support, `data-testid="stakeholder-duplicate-confirm"` retrying exact payload with `confirm_duplicate: true`, and `data-testid="stakeholder-duplicate-cancel"` preserving inputs) in `apps/web/src/app/routes/project-stakeholders.tsx`
- [X] T020 [US2] Run `pytest` on `apps/api/core/projects/tests/test_stakeholder_identity_dedup.py` to confirm all US1 + US2 scenarios (`SC-01`..`SC-16`) pass

**Checkpoint**: User Stories 1 and 2 both work independently and pass all backend checks.

---

## Phase 5: User Story 3 — کنترل ویرایش، ثبت پس از حذف نرم و حفظ محرمانگی سابقه (Priority: P2)

**Goal**: Enforce identical duplicate prevention and warning rules on `PATCH` while excluding the record itself (`pk != current.pk`), allow re-creation after soft delete without auto-restore/merge, emit `deleted_history_notice` exclusively to users holding `view_deleted_stakeholders` (without exposing contacts), and expose explicit `POST .../restore/` gated by `edit_project` + `view_deleted_stakeholders` with active conflict checking.

**Independent Test**: Self-`PATCH` succeeds without false conflict/warning; conflicting `PATCH` (changing identity, role, or reactivating `inactive`→`active`) returns `409 stakeholder_duplicate_identity`; `PATCH` creating a name+contact match triggers `409 stakeholder_possible_duplicate` and succeeds with `confirm_duplicate: true`; `POST` after soft-delete succeeds (`201`) with `deleted_history_notice: null` for unauthorized users and non-null non-sensitive notice for users with `view_deleted_stakeholders`; explicit `POST .../restore/` succeeds only for authorized users when no active conflict exists.

### Tests for User Story 3 ⚠️

> **NOTE: Write these tests FIRST and verify they FAIL before implementing T022–T025.**

- [X] T021 [P] [US3] Write backend API and ACL tests covering `SC-17`..`SC-21` and explicit restore (self-PATCH exclusion, conflicting PATCH on identity/role/reactivation returning `409 stakeholder_duplicate_identity`, warning PATCH returning `409 stakeholder_possible_duplicate` and passing with `confirm_duplicate: True`, create after soft-delete returning `deleted_history_notice: None` without `view_deleted_stakeholders` and non-sensitive `deleted_history_notice` with `view_deleted_stakeholders`, observation admin denied `view_deleted_stakeholders`, explicit `POST .../restore/` permission checks `403`, success `200`, conflict `409`, and no auto-restore/merge) in `apps/api/core/projects/tests/test_stakeholder_identity_dedup.py`
- [X] T022 [P] [US3] Extend `apps/api/core/projects/tests/test_nested_export_redaction.py` to verify `identity_number` is redacted in nested report export payloads when `view_sensitive_contacts` is absent

### Implementation for User Story 3

- [X] T023 [US3] Implement `find_deleted_history_notice` (querying `Stakeholder.all_objects.filter(project_id=..., is_deleted=True, normalized_role=...)` matching same valid `(entity_type, normalized_identity_number)` or normalized `name` + contact, returning only `has_deleted_history`, `count`, and `{id, name, role, deleted_at}` with zero contact/ID fields when caller holds `view_deleted_stakeholders`) and `restore_stakeholder` (checking `is_deleted=True` in project, running `check_active_identity_conflict` when `status == 'active'`, and atomically clearing `is_deleted=False, deleted_at=None`) in `apps/api/core/projects/services/stakeholder_identity.py`
- [X] T024 [US3] Update `StakeholderViewSet` in `apps/api/core/projects/stakeholder_views.py` to enforce hard-conflict and probable-duplicate rules in `perform_update` (excluding `instance.pk`), attach permission-gated `deleted_history_notice` on `create` response (`None` when unauthorized or no deleted match), and add explicit `restore` action requiring both `edit_project` and `view_deleted_stakeholders`
- [X] T025 [US3] Register `POST <uuid:project_pk>/stakeholders/<uuid:pk>/restore/` (`name='project-stakeholder-restore'`) in `apps/api/core/projects/urls.py`
- [X] T026 [US3] Add row edit modal/drawer (`data-testid="stakeholder-edit-<id>"` — keeping redacted `email`/`phone`/`identity_number` blank and omitting untouched redacted fields from `PATCH` payload so hidden values are never wiped, handling `409` blocking error and warning confirm flow), soft-delete button with confirmation (`data-testid="stakeholder-delete-<id>"`), and non-blocking deleted-history banner (`data-testid="stakeholder-deleted-history-notice"`, `role="status"`) with explicit restore button only when `deleted_history_notice` is returned in `apps/web/src/app/routes/project-stakeholders.tsx`
- [X] T027 [US3] Run full stakeholder and permission `pytest` suite (`projects/tests/test_stakeholder_identity_dedup.py`, `projects/tests/test_stakeholder_contacts_acl.py`, `projects/tests/test_contractor_stakeholder_filter.py`, `projects/tests/test_central_data_stakeholders.py`, `projects/tests/test_nested_export_redaction.py`, `permissions/tests/test_redaction.py`) to verify US1, US2, and US3 together

**Checkpoint**: All three user stories (`US1`, `US2`, `US3`) are implemented and verified independently on the backend.

---

## Phase 6: Polish & Cross-Cutting Concerns

**Purpose**: End-to-end bilingual browser verification, migration rollback/re-apply verification, typecheck, and knowledge graph refresh.

- [X] T028 Write bilingual (`fa` and `en`) Playwright E2E test suite verifying valid/invalid identity create, hard duplicate block, probable duplicate warning + confirm continue, full edit self/conflict, redacted-editor non-leakage, and soft-delete + re-create deleted-history notice in `apps/web/e2e/tests/a3-02-stakeholder-dedup.spec.ts`
- [X] T029 Verify migrations forward/rollback/re-apply (`migrate projects 0026`, `migrate projects 0027`, `migrate master_data 0021`) with pre-existing stakeholder rows and run `manage.py verify_blueprint_schema` per `specs/069-a3-02-stakeholder-dedup/quickstart.md`
- [X] T030 [P] Run frontend typecheck (`pnpm typecheck`) and resolve any TypeScript or React Router type issues across `apps/web`
- [X] T031 Run Playwright E2E suite `apps/web/e2e/tests/a3-02-stakeholder-dedup.spec.ts` against running local API and web dev servers in both Persian and English locales
- [X] T032 Run `graphify update .` to refresh `graphify-out/` after code changes and confirm all `SC-001`..`SC-006` evidence categories in `specs/069-a3-02-stakeholder-dedup/quickstart.md` are collected

---

## Dependencies & Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: No dependencies — start immediately.
- **Phase 2 (Foundational)**: Depends on Phase 1 — **BLOCKS** all user story phases (`US1`, `US2`, `US3`).
  - Within Phase 2: `T003` → `T004` → `T005`; `T006` → `T007`; `T006`, `T008`, `T009` can run in parallel with `T003`–`T005`.
- **Phase 3 (`US1` — P1 🎯 MVP)**: Depends on Phase 2 completion.
- **Phase 4 (`US2` — P1)**: Depends on Phase 2 completion (and integrates cleanly into `stakeholder_identity.py`, `stakeholder_views.py`, and `project-stakeholders.tsx` after `US1` to avoid merge conflicts in the same files).
- **Phase 5 (`US3` — P2)**: Depends on Phase 2 completion (reuses `check_active_identity_conflict` from `US1` and `check_possible_duplicate` from `US2` for `PATCH` and `restore/`).
- **Phase 6 (Polish & Verification)**: Depends on Phases 3, 4, and 5 completion.

### Parallel Opportunities

- **Phase 2**:
  ```text
  Stream A (Backend Model & Migrations): T003 -> T004 -> T005
  Stream B (Permissions & Redaction):    T006 -> T007
  Stream C (Web Locales & API Client):   T008 [P], T009 [P]
  ```
- **Phase 3 (`US1`)**: `T010` and `T011` can be written in parallel before `T012` → `T013` → `T014` → `T015`.
- **Phase 4 (`US2`)**: `T016` (tests) precedes `T017` → `T018` → `T019` → `T020`.
- **Phase 5 (`US3`)**: `T021` and `T022` can be written in parallel before `T023` → `T024` → `T025` → `T026` → `T027`.
- **Phase 6 (Polish)**: `T030` (`pnpm typecheck`) can run in parallel with `T029` (migration checks) before `T031` (Playwright E2E) and `T032`.

---

## Implementation Strategy

### MVP First (User Story 1 Only)
1. Complete Phase 1 (Setup) and Phase 2 (Foundational).
2. Complete Phase 3 (`US1`: optional validated national/organization ID + PostgreSQL partial unique constraint + hard `409` block + `identity_number` redaction).
3. **STOP and VALIDATE**: Run `T015` to confirm hard duplicate prevention works end-to-end with zero regression.

### Incremental Delivery
1. **Foundation** (Phase 2) → normalized columns, partial unique constraint, migrations, `view_deleted_stakeholders` permission, redaction keys, i18n, API client types.
2. **US1** (Phase 3) → deterministic identity validation & hard conflict blocking (`SC-01`..`SC-09`) + `identity_number` redaction.
3. **US2** (Phase 4) → probable duplicate warning + `confirm_duplicate: true` continuation + zero-leak warning privacy (`SC-10`..`SC-16`).
4. **US3** (Phase 5) → `PATCH` self-exclusion/conflict/warning + soft-delete non-blocking permission-gated notice + explicit `POST .../restore/` (`SC-17`..`SC-21`).
5. **Polish** (Phase 6) → bilingual Playwright E2E, migration rollback/re-apply, `pnpm typecheck`, and `graphify update .`.

---

## Phase 7: Convergence

**Purpose**: Remaining gaps found by `/speckit-converge` (backend suite re-verified green: 45 passed).

- [X] T033 Update `docs/decision-tree/` for the new stakeholder decisions — add `[edit-stakeholder]`, `[delete-stakeholder]`, `[restore-deleted-stakeholder]` (permission `view_deleted_stakeholders`), duplicate-warning confirm/cancel, and `409 stakeholder_duplicate_identity` outcomes under `docs/decision-tree/login/submit-valid-credentials/select-project/[navigate-stakeholders]/`, refresh the existing `[create-stakeholder]/README.md` (entity type, identity number), and update `docs/decision-tree/README.md` and `inventory.json` per Constitution Quality Gates (documentation) and `.agents/rules/decision-tree.md` (partial)
- [X] T034 Review the unrelated modifications in `scripts/knowledge/cli.py`, `scripts/knowledge/mcp_server.py`, and `scripts/knowledge/test_mcp_server.py` (not called for by spec/plan/tasks of A.3.02); either split them into a separate change or justify them, so the A.3.02 diff stays minimal per Constitution Principle V (unrequested)
