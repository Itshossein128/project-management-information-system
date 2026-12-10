# Implementation Plan: Resolve Resource Discrepancies, Duplicate Records, Zero-vs-Unknown Semantics, and Changed-Source Integrity (`A.8.03`)

**Branch**: `067-a8-resource-discrepancies` (working branch `develop`) | **Date**: 2026-12-08 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from [specs/067-a8-resource-discrepancies/spec.md](spec.md)

---

## Summary

Deliver `A.8.03` (`رفع اختلاف منابع و اطلاعات تکراری`) by closing verified resource-discrepancy, duplicate-record, zero-vs-unknown coercion, and changed-source integrity gaps across the existing specialty-unit reporting, offline/online sync, daily aggregation, document-anchored material reconciliation, export, and daily summary UI surfaces:
1. Unify online unit-section create idempotency with existing offline sync v2 receipts (`OfflineOperationReceipt`) and harden concurrent daily summary rebuilds to guarantee 0 duplicate rows, receipts, or provenance links.
2. Extend unit/summary materials to support `receipt`, `consumption`, `return`, and `waste` plus nullable `quantity`, harden document-anchored reconciliation against unset quantities, incompatible measurement units, cross-project isolation, and upstream `InventoryTransaction` changes, and make `GET .../materials-reconciliation/` strictly read-only (`persist=False`) while adding an authorized `POST` refresh endpoint on editable drafts.
3. Preserve explicit measured `0` / `0.00` versus unknown (`None`) across unit forms, serializers, aggregation, Excel/PDF exports, and `DailyReportSummaryView`, add immutable `conflict_flags` for multi-unit shared-equipment conflicts (leaving derived hours `None` on `mixed_known_unknown_hours` and `hours_exceed_day_limit > 24h` while keeping all source rows intact), derive official person-hours strictly from recorded actual worked-shift durations (staying `None`/unknown whenever worked-shift durations are absent or incomplete — removing both hardcoded `8`h and `standard_shift_hours` fallbacks), and align multi-unit labor counting labels across unit views, `LaborTab`, summary UI, and Excel/PDF exports with the `A.1` data contract.
4. Surface upstream unit-report and warehouse-document drift on approved snapshots without mutating them, preserve full correction/cancellation lineage, and enforce server-side project/organization authorization (Constitution Principle I) and bilingual accessible UI feedback (Principles III & VII).

---

## Technical Context

**Language/Version**: Python 3.12 (backend, Django 4.2.11 pinned) & TypeScript 5.x (frontend, Node/pnpm workspace)

**Primary Dependencies**:
- Backend: Django 4.2.11, Django REST Framework, `drf-spectacular`, `openpyxl`, WeasyPrint/PDF renderer, `pytest` / `pytest-django`
- Frontend: React Router 7, React 19, Vite, TanStack Query, `react-i18next`, Tailwind CSS, Playwright (E2E)

**Storage**: PostgreSQL 16 (port `5433`, UUID primary keys, `select_for_update` transactional locking, additive Django migrations) & Redis (port `6379`, Django `RedisCache` + rate limiting)

**Testing**:
- Backend: `pytest` via `apps/api/.venv/bin/python -m pytest` (config in `apps/api/core/pytest.ini`)
- Frontend static checks: `pnpm typecheck` (`react-router typegen && tsc`)
- Browser E2E: Playwright (`pnpm exec playwright test`) against live API + Web servers in FA and EN

**Target Platform**: Linux server (Django API + PostgreSQL + Redis) + modern desktop/mobile browsers (RTL Persian & LTR English)

**Project Type**: Web application monorepo (`apps/api` + `apps/web`)

**Performance Goals**: Deterministic single-transaction daily rebuilds and reconciliation checks with zero N+1 regressions on daily report detail/summary endpoints; instant read-only reconciliation rendering without write locks on `GET`.

**Constraints**:
- Preserve pinned `Django==4.2.11` boundary (never upgrade via `requirements-dev.txt`).
- All migrations MUST be additive and preserve existing valid operational records (Constitution Principle II).
- `GET .../materials-reconciliation/` MUST perform zero database writes; approved snapshots MUST remain strictly immutable on upstream source edits.
- Keep `A.8.03` marked `remaining` in `apps/web/src/app/data/delivery-plan.ts` until SC-001 through SC-006 pass with fresh evidence on the final candidate.

**Scale/Scope**: Project-scoped daily reporting across 6 canonical specialty units (`buildings`, `electrical`, `mechanical`, `machinery`, `warehouse`, `security`), multi-unit resource rows (activities, labor, machinery, materials), warehouse `InventoryTransaction` documents, and versioned daily report lineages.

---

## Constitution Check

*GATE: Evaluated before Phase 0 research and re-checked after Phase 1 design.*

| Principle | Pre-Design Gate | Post-Design Re-Check | Evidence / Design Safeguard |
|---|---|---|---|
| **I. Server-Enforced Authorization & Tenant/Project Isolation** | PASS | PASS | `GET .../materials-reconciliation/` is strictly read-only (`persist=False`); `POST .../materials-reconciliation/` requires active membership + `edit_reports` (no org-admin bypass); `resolve_warehouse_document` filters strictly by `project_id` with zero cross-project disclosure; `derived_readonly` enforced server-side across child/batch/offline/legacy endpoints; SoD unchanged. |
| **II. Data Integrity & End-to-End Domain Consistency** | PASS | PASS | Additive migrations (`sub_reports`, `field_reports`) preserve existing rows and are reversible; changes traced end-to-end across models, migrations, `correction_service.CHILD_CLONE_SPECS`, aggregation, reconciliation, serializers, Excel/PDF exports, UI forms/summary, locales, and tests. |
| **III. Bilingual & Locale-Correct Experience** | PASS | PASS | All reconciliation statuses, discrepancy reasons, conflict flags, and error codes remain language-independent; full FA/EN strings added in `fa.json` & `en.json` and verified in bilingual browser E2E. |
| **IV. Explicit, Safe Business Mutations** | PASS | PASS | Approved daily snapshots are never mutated by reads, background checks, or upstream edits; drift is surfaced explicitly; correction open/cancel/approve preserves exact lineage and restore behavior; all tests use clearly labeled synthetic fixtures. |
| **V. Minimal Coherent Changes** | PASS | PASS | Reuses `OfflineOperationReceipt`, `DailyReportDerivedSource`, `DailyReportMaterial`, `DailyReportMachineryRow`, `DailyReportSummaryView`, `IncompletenessBanner`, and existing unit section forms in place — zero parallel tables, services, or routes. |
| **VI. Evidence-Based Verification** | PASS | PASS | `quickstart.md` separates migration checks, pytest regressions, frontend typecheck, and real-stack bilingual Playwright E2E evidence categories; `A.8.03` status in `delivery-plan.ts` stays `remaining` until all pass on the final candidate. |
| **VII. Accessible, Practical Construction-Management UX** | PASS | PASS | Non-color-only reconciliation/conflict/unset badges with `aria-label`, keyboard-accessible toggles and provenance popovers, read-only derived rows, and zero-vs-unknown clarity in unit forms and daily summary. |

No Constitution violations — Complexity Tracking table is not required.

---

## Project Structure

### Documentation (this feature)

```text
specs/067-a8-resource-discrepancies/
├── spec.md                                   # Feature specification (/speckit-specify)
├── checklists/
│   └── requirements.md                       # Spec quality checklist
├── plan.md                                   # This file (/speckit-plan)
├── research.md                               # Phase 0 technical decisions & rationale
├── data-model.md                             # Phase 1 schema deltas, validation & state rules
├── quickstart.md                             # Phase 1 end-to-end validation guide
├── contracts/
│   ├── resource-reconciliation-api.md        # Backend API, idempotency, & serializer contracts
│   └── resource-discrepancy-ui.md            # Frontend forms, summary UI, & i18n contracts
└── tasks.md                                  # Phase 2 output (/speckit-tasks)
```

### Source Code (repository root)

```text
apps/api/core/
├── sub_reports/
│   ├── models.py                             # MaterialTransactionKind (+return/waste); nullable quantity on DisciplineSubReportMaterial
│   ├── migrations/
│   │   └── 0018_a8_03_material_tx_kinds_and_nullable_qty.py
│   ├── serializers.py                        # C02 measured-zero activities; return/waste + nullable/zero materials
│   ├── services/
│   │   ├── section_validation.py             # C02 activity >= 0 validation + non-negative error message; resolve_warehouse_document project isolation
│   │   └── offline_sync.py                   # Shared idempotency helper reusing OfflineOperationReceipt
│   ├── unit_report_views.py                  # Optional Idempotency-Key receipt enforcement on section creates (200 OK + X-Idempotent-Replay: true)
│   └── tests/
│       ├── test_section_contracts.py         # Update C02 measured-zero assertion
│       ├── test_materials_receipt_contract.py# Update C02 measured-zero/unset + return/waste coverage
│       └── test_a8_03_idempotency_and_materials.py
├── field_reports/
│   ├── models.py                             # Nullable DailyReportMaterial.quantity + reconciliation snapshot fields; DailyReportMachineryRow.conflict_flags
│   ├── migrations/
│   │   └── 0029_a8_03_resource_reconciliation_and_conflict_flags.py
│   ├── services/
│   │   ├── material_reconciliation.py        # Unset guard, unit compatibility, persist=False on GET, drift detection, bidirectional receipt_resolved
│   │   ├── daily_report_aggregation.py       # Warehouse doc fingerprint, return/waste mapping delegating to material_reconciliation, mixed/>24h machinery hours + conflict_flags, strict C03/FR-013 actual shift duration labor
│   │   ├── man_hours.py                      # Remove silent 8h fallback when shift hours are missing
│   │   └── correction_service.py             # Clone new reconciliation_* and conflict_flags fields in CHILD_CLONE_SPECS
│   ├── serializers.py                        # Non-coercing machinery type_summaries, strict actual-duration labor man_hours + counting_basis, materials grouped_summary unknown_quantity_count, sensitive-field protection
│   ├── daily_report_views.py                 # Method-branched required_permission & get_permissions() for GET (read-only view_reports) vs POST (active membership + edit_reports) on materials-reconciliation
│   ├── shiraz_file4_excel.py                 # Preserve None machinery/material/shift hours as unknown (never 0) + accurate labor counting labels
│   ├── pdf.py                                # Preserve None material/machinery/shift values as unknown (never 0) + accurate labor counting labels
│   ├── contracts/
│   │   └── daily_report_contract_v1.json     # Audit/align labor counting label semantics with counting_basis='row_headcount_sum'
│   └── tests/
│       ├── test_labor_totals.py              # Align with strict FR-013 actual worked-shift duration rule
│       ├── test_a8_03_resource_discrepancies.py
│       ├── test_a8_03_zero_unknown_and_drift.py
│       └── test_a8_03_permissions.py

apps/web/
├── src/
│   ├── app/
│   │   ├── lib/api/
│   │   │   ├── daily-reports.ts              # Extended reconciliation, machinery conflict, labor counting_basis, refresh API
│   │   │   └── unit-reports.ts               # Idempotency-Key header support & return/waste + nullable quantity types
│   │   ├── hooks/queries.ts                  # useDailyReportMaterialsReconciliation & refresh mutation hook
│   │   └── locales/
│   │       ├── fa.json                       # Bilingual FA labels for reconciliation, drift, conflicts, zero/unknown, return/waste, non-negative validation, labor counting
│   │       └── en.json                       # Bilingual EN parity
│   └── components/
│       ├── department/
│       │   ├── section-activities.tsx        # Idempotency-Key + explicit 0 vs null handling
│       │   ├── section-labor.tsx             # Idempotency-Key + accurate labor counting labels (never نفرروز)
│       │   ├── section-machinery.tsx         # Idempotency-Key + blank=null (no 8h/0 pre-fill/coercion) + non-coercing totals
│       │   └── section-materials.tsx         # Idempotency-Key + receipt/consumption/return/waste + blank=null vs explicit 0
│       └── daily_reports/
│           ├── LaborTab.tsx                  # Audit & align labor counting labels + strict actual worked-shift person-hours display
│           └── summary/
│               ├── DailyReportSummaryView.tsx# Remove ?? "0.00" coercion, show machinery row/type_summaries conflict & unknown badges, material reconciliation mismatch/unit/advisory balance + grouped_summary unknown counts + authorized refresh, strict labor labels/hours
│               └── IncompletenessBanner.tsx  # Accessible source-drift warning banner when snapshot_source_comparison === 'changed'
└── e2e/tests/
    └── a8-03-resource-discrepancies.spec.ts  # Real-stack bilingual Playwright E2E covering US1–US4 & SC-001–SC-006

docs/decision-tree/                           # Update permission-gate documentation for POST .../materials-reconciliation/ (Quality Gate)
```

**Structure Decision**: Preserve the established pnpm monorepo structure (`apps/api/core` Django apps `sub_reports` & `field_reports` + `apps/web` React Router 7 frontend). All changes extend existing modules, serializers, services, components, and locale files directly with no new apps, packages, or parallel architectures.

---

## Complexity Tracking

> No Constitution violations; table intentionally empty.
