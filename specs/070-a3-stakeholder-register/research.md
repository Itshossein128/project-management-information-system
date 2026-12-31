# Technical Research & Architectural Decisions: A.3 — Project Stakeholder Register

**Feature**: `070-a3-stakeholder-register` | **Date**: 2026-12-31

---

## 1. Defect Root-Cause Audit (Current Codebase vs. Requirements)

| ID | Observed Code Location | Root Cause | Technical Fix |
|---|---|---|---|
| **G01** | `projects/stakeholder_views.py:60-75` | `StakeholderSerializer.update()` checks no permission before applying `phone`, `email`, `identity_number`, or `entity_type` from `PATCH`. Client UI omits blank hidden keys, so browser hid the hole, while direct `PATCH {"phone": ""}` cleared hidden data. | Enforce server-side atomic guard in `StakeholderSerializer.validate()` / `update()` inspecting `initial_data` keys (`phone`, `email`, `identity_number`) and changed `entity_type` whenever `self.instance is not None` and `not can_view_sensitive_contacts`. Raise `PermissionDenied` (`403`) before any field is mutated. |
| **G02** | `projects/stakeholder_views.py:28-46` | `relationship_owner` is a plain `ModelSerializer` FK field to `User` with zero validation of `ProjectMember` active membership in `project_pk`. | Validate `relationship_owner` in `StakeholderSerializer` on create and whenever `relationship_owner` changes to a different non-null user: require `ProjectMember.objects.filter(project_id=project_id, user_id=value.id, status='active').exists()`. Allow preserving unchanged historical inactive owner during unrelated edits and allow clearing to `null`. |
| **G03** | `projects/stakeholder_views.py` & `stakeholder_identity.py:26-34` | `normalize_phone_key` strips non-digits for dedup comparison (`"abc"` -> `""`) and never validates structural phone syntax. | Add deterministic `validate_phone_number(raw)` supporting Persian/Arabic digits, separators (` `, `()`, `.`, `-`), optional trailing extension (`داخلی`, `ext`, `ext.`, `x`, `#` + 1–8 digits), Iranian prefix + 10 national digits (`+98`, `0098`, `98`, `0`), or international (`+`/`00` + 7–15 digits). Reject letters, standalone extensions, incomplete Iranian numbers, and multiple numbers. Apply on create and on modified `phone` values; preserve exact trimmed display string. |
| **G04** | `projects/contractor_utils.py:20-27` & `stakeholder_views.py:141-142` | `normalize_stakeholder_role` only mapped contractor aliases; `get_queryset()` filtered `role=normalize_stakeholder_role(role)` (exact DB column match) instead of `normalized_role`. | Expand canonical alias table to all 10 confirmed roles in `normalize_stakeholder_role()` and `normalize_role_key()`. Filter via `normalized_role=normalize_role_key(role_param)`. Preserve blank and unrecognized legacy roles untouched. |
| **G05** | `projects/stakeholder_views.py:135-145` | `get_queryset()` never read `q`. | Add `normalized_organization_name` column + index on `Stakeholder`, normalize `q` with `normalize_persian_text`, and filter `Q(normalized_name__contains=nq) | Q(normalized_organization_name__contains=nq)` inside shared `stakeholder_query.py`. Never search phone, email, or official ID. |
| **G06** | `projects/stakeholder_views.py:157-172` | `StakeholderMatrixView` queried `Stakeholder.objects.filter(project_id=project_pk, is_deleted=False, influence__isnull=False, interest__isnull=False)` directly, ignoring all list filters and omitting incomplete count. | Route `StakeholderMatrixView` through the exact same `filter_stakeholders()` service used by list, analytics, and export. Return `cells`, `incomplete_count`, and `total_count` so `sum(cells) + incomplete_count == total_count`. |
| **Model `clean()`** | `projects/models.py:657-673` | Two `def clean(self)` methods exist sequentially on `Stakeholder`; Python overwrites the first, disabling model-level `influence`/`interest` 1..5 range validation. | Consolidate into a single `clean(self)` method validating both score range (`1..5`) and `identity_error(self.entity_type, self.identity_number)`. |
| **C01 / T16** | `projects/stakeholder_views.py:191-196` | `CommunicationPlanSerializer.validate_stakeholder` checks `assert_same_project` but does not reject inactive (`status='inactive'`) stakeholders on new/changed links. | On create or when `stakeholder` changes, require `not value.is_deleted and value.status == StakeholderStatus.ACTIVE` in addition to `assert_same_project`. |
| **Audit Leakage** | `audit/middleware.py:13-31` | `SENSITIVE_KEYS` omits `phone`, `email`, `identity_number`, `national_id`, so POST/PATCH stakeholder payloads were stored unredacted in `AuditLog.changes`. | Add `'phone'`, `'email'`, `'identity_number'`, `'national_id'` to `SENSITIVE_KEYS` in `AuditLogMiddleware`, plus record structured zero-PII export audit events in `stakeholder_export.py`. |

---

## 2. Key Architectural Decisions

### Decision 1: Dedicated `analytics/` Endpoint vs. Inline List Metadata
- **Decision**: Expose `GET /api/v1/projects/{project_pk}/stakeholders/analytics/` powered by the same `filter_stakeholders()` function as `stakeholders/`, `matrix/`, and `export.xlsx`.
- **Rationale**: Keeps `GET /stakeholders/` lightweight and 100% compatible with existing consumers (`fetchProjectContractors`, `offlineCache`, `DailyReportForm`) while letting the Stakeholder page fetch `R02` (role/status), `R03` (contact coverage, omitted without `S`), and `R04` (completeness & union count) cleanly with the exact same query parameters.
- **Alternatives Considered**: Embedding full analytics on every `GET /stakeholders/` call (adds unnecessary computation to contractor pickers and offline sync calls).

### Decision 2: `normalized_organization_name` Additive Column
- **Decision**: Add non-editable `normalized_organization_name` (`CharField(max_length=220, default='')`) with DB index on `Stakeholder` via migration `0029`, populated by `Stakeholder.normalize_fields()` and backfilled safely in migration.
- **Rationale**: Enables fast SQL-level Persian/Arabic normalized `q` search across `name` OR `organization_name` matching `normalized_name` without loading every stakeholder row into Python memory. Fully non-destructive and trivially reversible.
- **Alternatives Considered**: In-memory Python filtering over all rows (does not scale cleanly and duplicates normalization on every read).

### Decision 3: Least-Privilege Permission Registration for `export_stakeholders`
- **Decision**: Register `export_stakeholders` in `permissions/constants.py` and `master_data/migrations/0024_a3_03_export_stakeholders_permission.py`, and include `'export_stakeholders'` in `_DEFAULT_PM_EXCLUDED` (matching `'export_subcontractors'`).
- **Rationale**: Directly implements Confirmed Decision 6.4 and `project.mdx#migration` ("مجوز جدید با حداقل دسترسی و انتساب صریح اضافه شود"). Prevents accidental implicit grant to existing roles, organizational observers, or `export_subcontractors` holders. Authorized project managers / admins assign it explicitly via Project Roles or Member Permissions.
- **Alternatives Considered**: Auto-granting `export_stakeholders` to `project_manager` in migration (contradicts explicit least-privilege allocation rule and diverges from `export_subcontractors`).

### Decision 4: Strict PII-in-Public-Fields Guard on Export
- **Decision**: Before writing XLSX rows, inspect `q` and exported public text columns (`project_code`, `project_name`, `name`, `organization_name`, `relationship_owner_name`) for strict email addresses, valid Iranian/international phone patterns, and valid checksummed 10-digit/11-digit Iranian IDs. If detected, block export with `400` (`sensitive_query_not_allowed` or `sensitive_data_in_public_field`) without echoing the matched value and record a safe audit event.
- **Rationale**: Implements `reports.mdx` lines 35 & 42 while using checksum-verified ID and full email/phone patterns so legitimate strings like `@Org`, `=1+1`, `P01`, or `سازه شرق ۲` never false-positive.
- **Alternatives Considered**: Naive substring checks like `'@' in text` or `any(c.isdigit() ...)` (would break T22's `@` name and numbered project codes).

### Decision 5: Reusable Excel Safety & Print Layout
- **Decision**: Reuse `field_reports.excel_safety.literalize_cell` and `configure_report_print` in `projects/services/stakeholder_export.py`, additionally setting `number_format = '@'` on string cells and forcing `rightToLeft = True` for Persian (`fa`) sheets.
- **Rationale**: Complies with Constitution Principle V (Minimal Coherent Changes) and ensures consistent formula-injection protection and printable landscape fit-to-1-page-wide output with repeating rows `1:4`.
- **Alternatives Considered**: Custom CSV/XLSX serializer or duplicating safety utilities (rejected).

### Decision 6: Frontend Component Decomposition & Accessibility
- **Decision**: Refactor `project-stakeholders.tsx` to compose modular components under `apps/web/src/components/stakeholders/` using existing Velora primitives (`PageHeader`, `KPICard`, `Dialog`, `AlertDialog`, `Drawer`, `Badge`, `Alert`, `EmptyState`, `QueryErrorState`, `Button`, `Select`, `Input`, `TextArea`), replacing `window.confirm` with Radix `AlertDialog` and replacing raw UUID inputs with searchable active-member / active-stakeholder selectors.
- **Rationale**: Delivers native Velora visual consistency (matching `project-subcontractors.tsx`), responsive desktop table + mobile cards, full keyboard & focus accessibility, and preserves all existing `data-testid` contracts used by `a3-02-stakeholder-dedup.spec.ts` (updating only the native browser confirm hook in that E2E spec to click the new accessible `AlertDialog` confirm button).
- **Alternatives Considered**: Patching everything into one 1,500-line monolithic route file (unmaintainable).
