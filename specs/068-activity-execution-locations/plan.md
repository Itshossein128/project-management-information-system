# Implementation Plan: Activity Execution Locations (`موقعیت اجرای فعالیت`)

**Branch**: `068-activity-execution-locations` | **Date**: 2026-12-14 | **Spec**: [spec.md](spec.md)

**Input**: Feature specification from `/specs/068-activity-execution-locations/spec.md`

## Summary

Add a project-scoped **Activity Execution Locations (`موقعیت اجرای فعالیت`)** management module grounded in Construction Management Location Breakdown Structure (LBS / LBMS / ISO 12006-2 / IFC) standards, accessible under the **"کارگاه"** (*Field*) dropdown in the project navigation bar. Integrate this structured location hierarchy into the **"موقعیت مکانی و توضیحات"** section of the **"ابنیه"** (*Buildings*) department activity form via a searchable hierarchical location picker that automatically derives and synchronizes `parcel`, `block`, `floor`, and `zone` for downstream tables, daily report rollups, and Excel/PDF exports while preserving full backward compatibility for legacy free-text rows.

## Technical Context

**Language/Version**: Python 3.12 (Django 4.2.11 + Django REST Framework) for API; TypeScript 5.x (React 19 + React Router 7 + Vite) for Web.
**Primary Dependencies**: Django 4.2.11, DRF, `common.viewsets.ProjectScopedViewSet`, `permissions.project`, TanStack React Query, Tailwind CSS, Lucide icons, `react-i18next`.
**Storage**: PostgreSQL 16 (UUID primary keys, `AuditSoftDeleteModel`, partial unique constraints); Redis 7 (cache/rate limiting).
**Testing**: `pytest` + `pytest-django` (backend); `pnpm typecheck` (`react-router typegen && tsc`), Vitest, and Playwright E2E (frontend).
**Target Platform**: Web application (desktop & tablet field browsers, RTL Persian + LTR English).
**Project Type**: Monorepo web application (`apps/api` + `apps/web`).
**Performance Goals**: Location list/tree fetch and client-side/server-side search complete in < 200ms for projects with up to 500 execution locations; zero N+1 queries via single-query project tree assembly.
**Constraints**: Pinned Django 4.2 boundary; server-enforced project isolation & permissions; offline-sync compatibility for `"ابنیه"` unit report activities; zero data loss on legacy free-text rows; full Persian/English bilingual parity.
**Scale/Scope**: 50–500 location nodes per project, up to 6 hierarchy levels, 2 Django apps touched (`projects`, `sub_reports`), 1 new frontend route + 1 reusable picker component + `"ابنیه"` activity section integration.

## Constitution Check

*GATE: Evaluated before Phase 0 research and re-checked after Phase 1 design.*

| Principle | Status | How This Plan Complies |
|-----------|--------|------------------------|
| **I. Server-Enforced Authorization & Tenant/Project Isolation** | PASS | `ExecutionLocationViewSet` inherits `ProjectScopedViewSet` (`view_permission='view_project'`, `edit_permission='edit_project'`). System-admin read-only observation works for `GET` only and is denied on mutations. Cross-project `parent` and `execution_location_ref` IDs are rejected server-side (`location_parent_not_in_project`, `location_not_in_project_scope`). |
| **II. Data Integrity & End-to-End Domain Consistency** | PASS | `DisciplineSubReportActivity.execution_location_ref` is nullable (`on_delete=PROTECT`) with automatic synchronization of `parcel`, `block`, `floor`, `zone` in both REST serializers and `offline_sync.py`, ensuring seamless parity across tables, daily report aggregation, Shiraz Excel exports, and PDFs without losing legacy rows. |
| **III. Bilingual & Locale-Correct Experience** | PASS | Stable language-independent API codes (`location_type` enum, error codes); all UI labels, type names, empty states, and errors localized in both `fa.json` (RTL) and `en.json` (LTR). |
| **IV. Explicit, Safe Business Mutations** | PASS | Deletion of locations with children or activity references is blocked with `409 Conflict` (`location_has_children`, `location_in_use`); deactivation is reversible and non-destructive to historical records. |
| **V. Minimal Coherent Changes** | PASS | Extends existing `projects` and `sub_reports` apps, reuses `ProjectScopedViewSet`, `AuditSoftDeleteModel`, existing form primitives, and React Query conventions without creating parallel apps or duplicate systems. |
| **VI. Evidence-Based Verification** | PASS | `quickstart.md` defines backend pytest suites, migration verification, frontend `pnpm typecheck`, and bilingual browser verification. |
| **VII. Accessible, Practical Construction-Management UX** | PASS | `ExecutionLocationSelect` provides keyboard-accessible search across name/code/path/axis, clear hierarchy breadcrumbs, derived read-only spatial breakdown preview, and helpful empty state. |

**Post-Design Gate Result**: ALL GATES PASS (no violations; Complexity Tracking not required).

## Project Structure

### Documentation (this feature)

```text
specs/068-activity-execution-locations/
├── plan.md                                 # This file (/speckit-plan output)
├── research.md                             # Phase 0 CM & architecture research
├── data-model.md                           # Phase 1 schema, constraints & derivation rules
├── quickstart.md                           # Phase 1 end-to-end validation guide
├── contracts/
│   └── execution-locations-api.md          # Phase 1 REST & activity sync contracts
└── tasks.md                                # Phase 2 output (/speckit-tasks — not created here)
```

### Source Code (repository root)

```text
apps/api/core/
├── projects/
│   ├── location_models.py                  # ExecutionLocationType, ExecutionLocation (imported in models.py)
│   ├── location_services.py                # Tree assembly, full_path, is_effectively_active, derive_spatial_fields
│   ├── location_serializers.py             # ExecutionLocationSerializer (validation: cycles, depth, uniqueness)
│   ├── location_views.py                   # ExecutionLocationViewSet (ProjectScopedViewSet + 409 delete guard)
│   ├── models.py                           # Re-export ExecutionLocation, ExecutionLocationType
│   ├── urls.py                             # Mount <uuid:project_pk>/execution-locations/
│   ├── migrations/
│   │   └── 00XX_execution_locations.py     # Create project_execution_locations table & constraints
│   └── tests/
│       └── test_execution_locations.py     # CRUD, tree invariants, permissions, IDOR, 409 delete guards
└── sub_reports/
    ├── models.py                           # Add nullable execution_location_ref FK on DisciplineSubReportActivity
    ├── serializers.py                      # Accept/return execution_location_* + sync parcel/block/floor/zone
    ├── services/
    │   └── offline_sync.py                 # Support execution_location_ref in offline activity upsert + spatial sync
    ├── migrations/
    │   └── 00XX_activity_execution_location.py
    └── tests/
        └── test_activity_execution_location.py

apps/web/src/
├── app/
│   ├── routeVars.ts                        # Add ROUTES & PATHS for PROJECT_EXECUTION_LOCATIONS
│   ├── routes/
│   │   ├── business-setup.routes.ts        # Register /projects/:projectId/execution-locations
│   │   └── project-execution-locations.tsx # Management page (LBS tree, search, filters, CRUD modal)
│   ├── lib/
│   │   ├── api/
│   │   │   ├── execution-locations.ts      # Typed API client for execution locations
│   │   │   └── unit-reports.ts             # Extend UnitActivityRow types with execution_location_*
│   │   └── react-query-keys.ts             # Add executionLocations query key
│   ├── hooks/
│   │   └── queries/
│   │       └── use-execution-locations.ts  # React Query hooks (list, create, update, delete)
│   └── locales/
│       ├── fa.json                         # Persian translations (navbar, management page, picker, errors)
│       └── en.json                         # English translations (navbar, management page, picker, errors)
├── config/
│   └── project-navigation.config.ts        # Add "موقعیت اجرای فعالیت" under "کارگاه" dropdown + activePathExclude
└── components/
    ├── form/
    │   └── ExecutionLocationSelect.tsx     # Reusable searchable hierarchical location combobox
    └── department/
        └── section-activities.tsx          # Integrate ExecutionLocationSelect in "ابنیه" "موقعیت مکانی و توضیحات"
```

**Structure Decision**: Extend the existing monorepo apps (`apps/api/core/projects`, `apps/api/core/sub_reports`, and `apps/web/src`) following established domain boundaries and conventions.

## Complexity Tracking

No constitution violations — section not applicable.
