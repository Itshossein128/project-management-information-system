# Implementation Plan: A.3 — Project Stakeholder Register (فهرست ذی‌نفعان پروژه)

**Branch**: `070-a3-stakeholder-register` | **Date**: 2026-12-31 | **Spec**: [spec.md](./spec.md)

**Input**: Feature specification from `/specs/070-a3-stakeholder-register/spec.md`

---

## Summary

Deliver the complete, production-ready Feature **A.3 — Project Stakeholder Register** (closing defects `G01`–`G10`, preserving `A.3.01` & `A.3.02` D06 guarantees, delivering `A.3.03` confidential Excel export, `A.3.04` ten-role classification alignment, integrated `R02`–`R05` analytical & data-quality views, and `A.3.05` verification evidence covering `US01`–`US25`, `T01`–`T25`, and `SC-01`–`SC-21`).

The technical approach extends Velora's existing Django 4.2 / DRF `projects` app and React Router 7 / TypeScript frontend without creating parallel models or breaking existing consumers (`ContractorSelect`, `DailyReportForm`, `section-activities`, `section-labor`, `offlineCache`, `Project.contractor_ref`, `Subcontractor`). A single shared server-side query, filtering, quality-evaluation, and ordering service drives the register API, filtered influence-interest matrix, integrated analytical summary, and `openpyxl` XLSX export, while enforcing strict server-side authorization (`view_project`, `edit_project`, `view_sensitive_contacts`, `view_deleted_stakeholders`, and new least-privilege `export_stakeholders`) and privacy-safe audit logging.

---

## Technical Context

**Language/Version**: Python 3.12 (Django 4.2.11, DRF), TypeScript 5.x (React Router 7, React 19, Vite)

**Primary Dependencies**: Django 4.2.11 (hard pinned boundary), Django REST Framework, `openpyxl` (existing dependency), `field_reports.excel_safety` (`literalize_cell`, `configure_report_print`), `common.jalali`, TanStack Query, Radix UI primitives (`Dialog`, `AlertDialog`, `Drawer`, `Popover`, `Tabs`), `react-i18next`, Tailwind CSS, Fumadocs (Next.js)

**Storage**: PostgreSQL 16 (port 5433 local dev/test), Redis (port 6379 cache/throttling)

**Testing**: `pytest` (`apps/api/.venv/bin/python -m pytest`), `pnpm typecheck`, Playwright (`pnpm --filter web test:e2e`), programmatic `openpyxl` + ZIP/XML inspection of downloaded XLSX workbooks, Fumadocs production build verification

**Target Platform**: Linux server backend + modern desktop and mobile web browsers (Persian RTL & English LTR)

**Project Type**: Monorepo web application (`apps/api` + `apps/web` + `apps/docs`)

**Performance Goals**: Single-digit SQL queries per stakeholder list/matrix/analytics/export request (zero N+1 queries on relationship owners or active membership checks); support realistic construction projects (hundreds to low-thousands of stakeholders) cleanly with database-indexed normalized search and opt-in pagination (`page_size` default 50, max 100)

**Constraints**: Zero silent modification of legacy role or contact values; zero breaking changes to unpaginated `fetchProjectContractors` callers; strict `Cache-Control: private, no-store` on sensitive responses and exports; zero sensitive fields in logs, audit events, error messages, or restricted exports; zero national IDs in ANY export; no destructive migrations; no auto-merge or auto-restore

**Scale/Scope**: Project-scoped register across multi-project organizations; 25 in-scope user stories (`US01`–`US25`), 25 acceptance scenarios (`T01`–`T25`), 21 D06 identity scenarios (`SC-01`–`SC-21`), 10 confirmed roles, 11/13-column XLSX export (`A3-1`), 4 integrated analytical views (`R02`–`R05`)

---

## Constitution Check

*GATE: Evaluated before Phase 0 research and re-checked post Phase 1 design.*

| Principle | Status | Compliance Design |
|---|---|---|
| **I. Server-Enforced Authorization & Tenant/Project Isolation** | PASS | Every endpoint verifies active project membership and project-scoped permission server-side (`view_project`, `edit_project`, `view_sensitive_contacts`, `view_deleted_stakeholders`, `export_stakeholders`). Organizational observation grants read-only general visibility ONLY—never writes, sensitive contacts, deleted history, or bulk export. Cross-project references fail closed (`404` on path lookup, `400` on body FK). |
| **II. Data Integrity & End-to-End Domain Consistency** | PASS | Model (`Stakeholder.clean()` consolidated, additive `normalized_organization_name`), migrations (`0029` + `master_data/0024`), serializers, services, APIs, UI, exports, audit middleware, and tests traced end-to-end. Non-destructive migrations with collision-safe backfill and explicit rollback strategy. |
| **III. Bilingual & Locale-Correct Experience** | PASS | Stable English codes (`owner`, `permitting_authority`, `missing_owner`, `export_stakeholders`, etc.) with complete Persian (`fa.json`) and English (`en.json`) localization across UI, validation errors, role labels, analytical views, and XLSX headers/RTL sheet direction. Real browser verification in both `fa` and `en` on desktop and mobile. |
| **IV. Explicit, Safe Business Mutations** | PASS | Destructive delete and explicit restore use accessible confirmation dialogs (`AlertDialog`) with server-side conflict checks; duplicate warnings require explicit user confirmation; export validates permissions live; no auto-merge or auto-restore; zero production data touched. |
| **V. Minimal Coherent Changes** | PASS | Extends existing `Stakeholder`, `CommunicationPlan`, `stakeholder_identity.py`, `stakeholder_views.py`, `contractor_utils.py`, `excel_safety.py`, `AuditLogMiddleware`, `central-data.ts`, and `project-stakeholders.tsx` instead of building parallel systems. |
| **VI. Evidence-Based Verification** | PASS | Plans pytest regression + new backend suites, `pnpm typecheck`, Playwright live E2E (`T01`–`T25`, `SC-01`–`SC-21`, bilingual desktop/mobile/keyboard), programmatic `openpyxl`/XML inspection of real browser-downloaded XLSX files, migration checks, and Fumadocs build validation. |
| **VII. Accessible, Practical Construction-Management UX** | PASS | Linked labels and field errors, LTR inputs for phone/email/ID, searchable active-member relationship-owner selector, accessible Radix dialogs with focus return, keyboard navigation, responsive desktop table + mobile cards, status badges with readable text, clear empty/loading/error states. |
| **Architecture Constraints** | PASS | Preserves pnpm monorepo boundary, Django 4.2.11 pin, native PostgreSQL 5433 + Redis 6379 dev/test workflow; documents RabbitMQ/MinIO local-environment boundaries transparently. |

**Gate Result**: ALL 8 constitution checks PASS. Zero violations; Complexity Tracking table not required.

---

## Project Structure

### Documentation (this feature)

```text
specs/070-a3-stakeholder-register/
├── spec.md                              # Feature specification (technology-agnostic)
├── checklists/
│   └── requirements.md                  # Spec quality checklist (16/16 PASS)
├── plan.md                              # This file
├── research.md                          # Technical decisions, defect root-cause analysis & alternatives
├── data-model.md                        # Model extensions, validation rules, migration & rollback strategy
├── quickstart.md                        # Verification & acceptance runbook (backend, E2E, XLSX, docs)
├── contracts/
│   ├── stakeholders-api.md              # Complete REST & XLSX API contracts
│   └── permissions-matrix.md            # Server/UI permission, redaction & audit matrix
└── tasks.md                             # Executable dependency-ordered tasks (/speckit-tasks)
```

### Source Code (repository paths)

```text
apps/api/core/
├── audit/
│   ├── middleware.py                    # Redact phone, email, identity_number, national_id in request audit logs
│   └── tests.py                         # Regression test for sensitive contact redaction in audit middleware
├── master_data/
│   └── migrations/
│       └── 0024_a3_03_export_stakeholders_permission.py
├── permissions/
│   ├── constants.py                     # Register export_stakeholders (least-privilege, in _DEFAULT_PM_EXCLUDED)
│   └── project.py                       # Ensure export_stakeholders never satisfied by observation
├── projects/
│   ├── models.py                        # Consolidate Stakeholder.clean(), add normalized_organization_name + index
│   ├── contractor_utils.py              # Expand canonical role normalization (10 roles) & normalized_role contractor qs
│   ├── stakeholder_views.py             # Atomic sensitive-edit guard, owner/phone/role/plan validation, pagination, matrix, analytics, export
│   ├── urls.py                          # Add stakeholders/analytics/ and stakeholders/export.xlsx routes
│   ├── migrations/
│   │   └── 0029_stakeholder_a3_register.py
│   ├── management/commands/
│   │   └── audit_stakeholder_roles.py   # Dry-run legacy role & collision pre-check command
│   ├── services/
│   │   ├── stakeholder_identity.py      # 10-role normalization, phone/email validation, organization_name normalizer, D06 preservation
│   │   ├── stakeholder_query.py         # Shared filter/search/ordering/quality/matrix/analytics service
│   │   └── stakeholder_export.py        # Confidential A3-1 XLSX builder (11/13 cols), PII guard, formula safety, audit logging
│   └── tests/
│       ├── test_a3_stakeholder_register.py      # Comprehensive regression & T01-T25/G01-G10 backend tests
│       └── test_a3_stakeholder_export.py        # Dedicated XLSX binary/XML/openpyxl, permission revocation & audit tests

apps/web/src/
├── app/
│   ├── data/delivery-plan.ts            # Update A.3.03–A.3.05 status only after implementation + verification pass
│   ├── lib/
│   │   ├── api-client.ts                # Preserve export metadata headers & structured JSON error propagation on binary download
│   │   └── api/central-data.ts          # Extended StakeholderRow, query params, pagination, analytics, filtered matrix, export download
│   ├── locales/
│   │   ├── fa.json                      # Bilingual 10 roles, validation, quality indicators, analytics, export, permission label
│   │   └── en.json                      # Bilingual English parity
│   └── routes/
│       └── project-stakeholders.tsx     # Full native Velora stakeholder workspace
├── components/stakeholders/
│   ├── stakeholder-roles.ts             # 10 canonical roles, legacy/blank helpers, client contact validation
│   ├── MemberOwnerSelect.tsx            # Accessible searchable active project member selector
│   ├── StakeholderForm.tsx              # 3-section form with redacted-edit protection & LTR contact fields
│   ├── StakeholderAnalyticsPanel.tsx    # Integrated R02–R05 analytical views + filtered matrix
│   ├── StakeholderRegisterList.tsx      # Desktop table + responsive mobile cards + quality badges
│   └── CommunicationPlansSection.tsx    # Active same-project stakeholder dropdown + plans CRUD
├── config/
│   └── delivery-plan-status.ts          # Update stakeholders route rule taskIds once A.3.03–A.3.05 verified
└── e2e/tests/
    ├── a3-02-stakeholder-dedup.spec.ts  # Preserved & aligned with accessible delete AlertDialog
    └── a3-stakeholder-register.spec.ts  # Comprehensive T01–T25, SC-01–SC-21, desktop/mobile/keyboard/XLSX E2E suite

apps/docs/content/docs/stakeholders/     # Update gaps.mdx, acceptance.mdx, index.mdx, project.mdx, reports.mdx post-verification
docs/decision-tree/.../[navigate-stakeholders]/  # Update export & filter/analytics decision-tree nodes
```

**Structure Decision**: Reuse Velora's established `projects/services/` pattern (mirroring `subcontractors/services/` from A.2) and `apps/web/src/components/<domain>/` modular layout. Keep all domain logic authoritative on the backend and share one filtering/authorization pipeline across list, matrix, analytics, and XLSX export.

---

## Migration, Rollback & Testing Strategy

### Migration Strategy
1. `master_data/0024_a3_03_export_stakeholders_permission.py`: Idempotent `get_or_create` for `Permission(codename='export_stakeholders')`. Does NOT auto-assign to existing roles (`_DEFAULT_PM_EXCLUDED`), enforcing explicit least-privilege assignment.
2. `projects/0029_stakeholder_a3_register.py`: Additive schema migration adding `normalized_organization_name` (`CharField(max_length=220, default='')`) and index `idx_stakeholder_proj_del_org`, plus safe data backfill of `normalized_organization_name` and collision-checked `normalized_role` update (never altering raw `Stakeholder.role`, `id`, `project`, or historical references).
3. Dry-run pre-check command `manage.py audit_stakeholder_roles` reports raw role distribution per project and flags any active-record key collisions before operator role cleanup.

### Rollback Strategy
1. **Application Rollback**: Reversing the release disables `export.xlsx` and `analytics/` routes cleanly; existing `stakeholders/` and `matrix/` endpoints remain schema-compatible with prior code.
2. **Schema Rollback**: `0029` reverses cleanly by dropping index `idx_stakeholder_proj_del_org` and column `normalized_organization_name` without losing any user-entered data or touching `0027`'s D06 unique constraint. `0024` preserves the permission catalog row and any post-release grants on reverse (`keep_catalog` no-op, matching `0018_a2_subcontractor_permissions.py`).
3. **Data Integrity Guarantee**: Zero user-entered `role`, `phone`, `email`, `identity_number`, `UUID`, or contractor snapshot values are modified destructively during migration or rollback.

### Testing Strategy
1. **Defect Reproduction & TDD**: Write regression tests reproducing `G01`–`G06`, duplicate `clean()`, communication-plan inactive/deleted link, and audit middleware redaction BEFORE implementing fixes, verify they fail, implement fixes, verify they pass.
2. **Backend Automated Suite (`pytest`)**: Re-run all 38 baseline stakeholder tests + new `test_a3_stakeholder_register.py` + `test_a3_stakeholder_export.py` + affected domain regression suites (`inventory`, `subcontractors`, `projects`, `audit`, `permissions`, `field_reports`).
3. **Frontend Typecheck & Build**: `pnpm typecheck` and web + Fumadocs production builds.
4. **Live Browser E2E (`Playwright`)**: Run against live native Postgres + Redis + Django API + Vite frontend for `a3-02-stakeholder-dedup.spec.ts` and new `a3-stakeholder-register.spec.ts` covering `T01`–`T25`, `SC-01`–`SC-21`, Persian desktop, English desktop, Persian mobile, English mobile, keyboard-only navigation, and zero console/network errors.
5. **Programmatic Excel Audit**: Capture real browser-downloaded `.xlsx` files from E2E and backend tests; parse with `openpyxl(..., data_only=False)` AND inspect raw ZIP archive entries (`xl/sharedStrings.xml`, `xl/worksheets/*.xml`, `docProps/*.xml`, comments, hyperlinks, hidden sheets) to mathematically prove 11 vs 13 columns, exact UUID parity, zero formulas, zero national IDs, and zero leaked contacts.
