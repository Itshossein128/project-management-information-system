# Quickstart Validation Guide: Activity Execution Locations (`موقعیت اجرای فعالیت`)

**Feature**: `068-activity-execution-locations` | **Date**: 2026-12-14

This guide documents runnable validation steps to verify the feature end-to-end after implementation. See [data-model.md](data-model.md) and [contracts/execution-locations-api.md](contracts/execution-locations-api.md) for schema and API details.

## Prerequisites

1. PostgreSQL (port `5433`) and Redis (port `6379`) running locally.
2. Root `.env` configured with `DATABASE_URL`, `AUDIT_LOG_ASYNC=false`, `CELERY_TASK_ALWAYS_EAGER=true`.
3. Migrations applied:
   ```bash
   pnpm db:migrate
   ```
4. Seeded dev database (`pnpm db:seed`) with at least one project and users having different roles (e.g., Project Manager with `edit_project`, Site Supervisor with `view_project` + `edit_reports`, Viewer with `view_project`).

## 1. Backend Verification (pytest)

Run the focused backend tests covering `ExecutionLocation` CRUD, hierarchy invariants, permissions, `DisciplineSubReportActivity` synchronization, offline sync, and Excel/PDF parity:

```bash
cd apps/api/core && set -a && source ../../../.env && set +a
../.venv/bin/python -m pytest projects/tests/test_execution_locations.py sub_reports/tests/test_activity_execution_location.py
```

**Expected outcomes**:
- Multi-level LBS tree creation (Parcel → Block → Floor → Zone → Space), code uniqueness per project, max depth (6) enforcement, and circular-parent rejection all pass.
- Cross-project IDOR attempts return `404` / `400` (`location_not_in_project_scope`).
- Users without `edit_project` (including read-only system-admin observers and `viewer`/`site_supervisor`) can `GET` but receive `403 Forbidden` on `POST`/`PATCH`/`DELETE`.
- Deleting a location with children or referenced by an activity returns `409 Conflict` (`location_has_children` / `location_in_use`).
- Deactivating a parent marks descendants `is_effectively_active=False` and excludes them from `?active_only=true`.
- Creating/updating a `"buildings"` activity row with `execution_location_ref` (via REST and offline sync) automatically populates `parcel`, `block`, `floor`, `zone` and preserves legacy rows where `execution_location_ref=None`.

## 2. Frontend Typecheck & Unit Tests

```bash
pnpm typecheck
```

**Expected outcomes**:
- Zero TypeScript errors across routes, navigation config, API clients, `ExecutionLocationSelect`, and `section-activities.tsx`.

## 3. End-to-End Browser Verification (Persian RTL & English LTR)

Start the API and web dev servers (`pnpm dev:api` and `pnpm dev:web`), then verify in browser (both `fa` and `en` locales):

1. **Navbar & Location Management (`کارگاه › موقعیت اجرای فعالیت`)**:
   - Open a project → click **"کارگاه"** (*Field*) dropdown → click **"موقعیت اجرای فعالیت"** (*Activity Locations*).
   - Confirm the page loads and the **"کارگاه"** dropdown remains highlighted.
   - Create a 4-level hierarchy: `قطعه ۱۰ (P10)` → `بلوک ۳۲ (B32)` → `طبقه دوم (F02, +6.40 m)` → `زون شمالی (Z-N, A-C / 1-4)`.
   - Verify full breadcrumb paths render (`قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی`).
   - Test search (by code `F02`, name `بلوک ۳۲`, axis `A-C`), type filter, and active/inactive filter.
   - Deactivate one zone and verify it no longer appears in the active selection list.

2. **"ابنیه" (Buildings) Page Integration (`موقعیت مکانی و توضیحات`)**:
   - Navigate to the project's **"ابنیه"** (*Buildings*) department page and open a draft daily unit report.
   - In the activity form's **"موقعیت مکانی و توضیحات"** section, search and select `قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی`, enter optional notes, and save the activity row.
   - Verify the saved row displays the full location path in the table and derived `parcel/block/floor/zone` values in the daily report summary and Excel/PDF exports.
   - Reopen the row for editing and confirm the selected location is pre-selected.
   - Switch language to English (`en`) and verify all labels, location types, empty states, and validation messages render cleanly in LTR.

3. **Legacy Row & Deactivated Location Resilience**:
   - View a pre-existing legacy row (free-text `parcel/block/floor/zone`, no `execution_location_ref`) → confirm values display intact without loss.
   - Deactivate a location already used by a saved activity row → confirm the historical row still displays the location name/path while the deactivated location is absent from the picker for new rows.

---

## 4. Final-Tree Verification Evidence (2026-12-14)

All checks below ran against the final changed tree on branch `develop` (feature `068-activity-execution-locations`) with PostgreSQL 16 (`:5433`) and Redis 7 (`:6379`) running locally.

### 4.1 Backend Tests, Concurrency & Performance (`pytest`)
- **Command**:
  `cd apps/api/core && set -a && source ../../../.env && set +a && ../.venv/bin/python -m pytest projects/tests/test_execution_locations.py sub_reports/tests/test_activity_execution_location.py sub_reports/tests/test_shiraz_subreport_excel.py sub_reports/tests/test_sync_concurrent_replay.py -v --reuse-db`
- **Result**: **37 passed, 0 failed** (36 feature/Excel/PDF/concurrency tests + 1 offline replay regression test).
- **Verified invariants**:
  - Organization-scoped read-only observation (`observation_scope_required = True`): same-organization active `owning_unit` admin can `GET` (`can_manage=False`), denied `403` on mutations; foreign-org, unassigned-org, and inactive-org observers denied `403` on reads.
  - Explicit required valid `location_type` at creation; new/moved parent assignments restricted to `is_effectively_active` same-project locations while ordinary maintenance of historical branches stays permitted.
  - Resolved FR-006 active-code uniqueness (`uniq_exec_location_project_active_code` on `Lower('code'), project` where `is_deleted=False, is_active=True`): duplicate active codes (exact and case-variant) rejected (`location_code_duplicate`); deactivating frees code for reuse; reactivating a retired node blocked while another active node holds the code; independent across projects.
  - Atomic project-first locking (`Project.objects.select_for_update()`): concurrent conflicting reparents cannot form cycles; concurrent child creation and parent deletion serialize cleanly without orphans.
  - Both activity-row API (`/activities/`) and nested unit-report replacement (`PATCH /daily-reports/{id}/`) validate scope/active rules, enforce canonical spatial values on partial updates omitting `execution_location_ref`, clear derived fields on explicit unlink, preserve legacy free-text rows, and reject structured locations on non-Buildings units (`location_not_supported_for_unit`).
  - **Row-scoped inactive retention during nested replacement (T049)**: `match_existing_activity_row` scopes inactive-location retention strictly to the same existing activity row (`id` when provided, else unclaimed `row_number`), rejecting new rows, changed rows, duplicate claims, and `id`-piggybacking onto either directly deactivated or ancestor-deactivated locations with atomic rollback.
  - **Six-level unclipped breadcrumb & backfill (T050)**: `DisciplineSubReportActivity.execution_location_path_snapshot` migrated to `TextField` (`sub_reports.0024`), `[:500]` clipping removed in serializer and `sync_editable_activities_for_location_subtree`; verified 6-level near-max-length path (> 900 chars) survives create, edit, and draft ancestor rename without clipping; verified `0024` backfill restores 500-char truncated snapshots on verifiable rows while preserving diverged approved history and legacy free-text rows.
  - Offline sync (`dispatch_operations`) returns canonical `location` metadata on synced activity operations and rejects stale queued creates referencing deactivated locations on reconnect (`location_inactive`).
  - Bilingual (`Accept-Language: fa` / `en`) API validation (`400`/`422`) and protected-delete (`409`) messages preserve language-independent error codes.
- **530-Node Performance & Bounded Query Budget**:
  - `build_location_tree_metadata` on 530 nodes (5 parcels × 5 blocks × 5 floors × 3 zones + parents): **2 SQL queries** (O(1), zero N+1).
  - Full HTTP `GET /execution-locations/` (530 nodes): **103.8 ms** (< 200 ms target), **23 constant queries** (auth/permission prefetches + 2 location queries).
  - Full HTTP `GET /execution-locations/?search=P03-B02-F04`: **64.0 ms** (< 200 ms target), **23 constant queries** (identical budget).

### 4.2 Migration Preservation & Rollback Evidence (Isolated Database)
- **Schema check**: `manage.py verify_blueprint_schema` → **40/40 blueprint tables**, **25 extension tables**.
- **Isolated `test_ipcas` forward/rollback test**:
  1. Migrated isolated `test_ipcas` to pre-feature state (`sub_reports 0021`, `projects 0024`) and inserted a legacy free-text `DisciplineSubReportActivity` (`parcel='قطعه ۵'`, `block='بلوک قدیم'`, `floor='همکف'`, `zone='غربی'`).
  2. Applied forward migrations (`projects 0025`, `projects 0026`, `sub_reports 0022`, `sub_reports 0023`, `sub_reports 0024`): legacy row preserved intact with `execution_location_ref_id=None`, `execution_location_path_snapshot=''`; `0024` expands snapshot storage to `TextField` and restores verifiable empty/500-char clipped snapshots without overwriting diverged approved history.
  3. Rolled back to `sub_reports 0021` and `projects 0024`: legacy row preserved intact (`('قطعه ۵', 'بلوک قدیم', 'همکف', 'غربی')`). Rollback implication: rolling back `projects 0025` / `sub_reports 0022`–`0024` drops `project_execution_locations`, `execution_location_ref`, and `execution_location_path_snapshot` while leaving all synchronized `parcel`/`block`/`floor`/`zone` columns intact on historical rows.
  4. Re-applied forward migrations cleanly (`sub_reports.0024` applied on both dev DB and `test_ipcas`).

### 4.3 Export & Daily Report Rollup Value Assertions
- **Ancestor rename consistency**: Renaming an ancestor block (`بلوک ۳۲` → `بلوک ۳۲-جدید`) atomically synced `block` and `execution_location_path_snapshot` on editable draft/rejected reports while leaving approved historical reports frozen (`بلوک ۳۲`, `قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی`), eliminating live-path vs stored-value mismatch.
- **Daily report aggregation (`rebuild_daily_report_summary`)**: Verified actual `DailyReportActivity` rows contain exact `parcel`, `block`, `floor`, `zone` for both structured (`قطعه ۱۰`, `بلوک ۳۲`, `طبقه دوم`, `زون شمالی`) and legacy (`قطعه ۵`, `بلوک قدیم`, `همکف`, `غربی`) rows.
- **Shiraz FILE 5 Excel (`ShirazSubReportExcelBuilder`)**: Verified via `openpyxl` cell assertions that column 6 retains **both** `parcel` and `zone` (`قطعه ۱۰ / زون شمالی` and `قطعه ۵ / غربی`), column 7 has `بلوک ۳۲` / `بلوک قدیم`, and column 8 has `طبقه دوم` / `همکف`, while preserving the 11-column FILE 5 template and all 11 existing Shiraz Excel tests.
- **Unit PDF (`generate_unit_report_pdf`, T053)**: Verified via `pdftotext` + Unicode NFKC text extraction in `test_pdf_renders_actual_structured_retired_and_legacy_location_values_bilingually` across **both** `language='fa'` (`فعالیتهای اجرایی`) and `language='en'` (`Executed activities`) PDFs that:
  1. Active structured location tiers (`Parcel Alpha › Block Bravo › Floor Two › North Wing`) actually appear in rendered PDF text.
  2. Retired historical location on an approved report retains its pre-rename approved path (`قطعه ده`, `بلوک سی`, `زون بازنشسته`) and does **not** render the post-approval renamed label (`تغییریافته`).
  3. Legacy free-text rows (`LegacyParcel5`, `LegacyBlock9`, `LegacyFloor1`, `LegacyZoneWest`) actually render in PDF output.

### 4.4 Frontend Typecheck, Unit Tests & Real-Browser Verification (Persian RTL & English LTR)
- **Typecheck**: `pnpm typecheck` (`react-router typegen && tsc`) → **0 errors**.
- **Unit tests**: `node --experimental-strip-types --test apps/web/src/app/lib/__tests__/executionLocationOfflineCache.test.ts apps/web/src/app/lib/__tests__/offlineActorCache.test.ts apps/web/src/app/lib/__tests__/offlineHydration.test.ts` → **15 passed, 0 failed**:
  - Shared query-key prefix normalization & actor+project-scoped offline cache keys (T041, T047).
  - Explicit 401/403/404 access-denial cache eviction vs network `TypeError` / HTTP 503 connectivity fallback and HTTP 400 non-fallback (T048).
  - Offline Buildings activity change (`locA` → `locB`) and clear (`locA` → `null`) overlay alignment, `reconcileOperationAcks` canonical `location` + `revision` retention, and post-sync hydration preserving fresher server authority (T051).
- **Real-Browser E2E (Headless Chromium via Playwright against live API `:8000` + Web `:5173`)**:
  - **Phase 9 Convergence Browser Suite (`verify_phase9_browser.mjs`)**:
    - **T052 (WAI-ARIA & Empty-State Keyboard Activation in Persian RTL & English LTR)**: Trigger uses `aria-controls` to popover dialog (no duplicate `combobox`); search input (`role="combobox"`) sits outside `role="listbox"` and controls valid `role="listbox"` containing strictly `role="option"` children (`tabIndex={-1}` on scrollable listbox); empty-state `"تعریف موقعیت در بخش کارگاه"` / `"Define locations in Field settings"` and footer management `<Link>` sit outside `role="listbox"`; keyboard `Enter` opens → `Tab` reaches empty-state link → `Escape` returns focus to trigger → `Enter` + `Tab` + `Enter` activates navigation to `/projects/:id/execution-locations` in both `fa` (RTL) and `en` (LTR); `Tab` past footer link closes popover cleanly without trapping focus.
    - **T051 (Offline Change & Clear Alignment)**: Online activity linked to `Z-N` edited offline to `Z-S` immediately aligns table breadcrumb & parcel to `قطعه ۲۰ › بلوک ۹۹ › طبقه پنجم › زون جنوبی`; subsequent offline clear immediately clears path & parcel without stale `Z-N`/`Z-S` leakage.
    - **T048 (Explicit 403 Cache Eviction & Localized Error Alert)**: Intercepted `403` on `/execution-locations/?active_only=true` evicts IndexedDB `cached_execution_locations` entry (`0` remaining), blocks stale option/link rendering, and surfaces localized `role="alert"` messages in both Persian RTL and English LTR.
  - **Full Feature Regression Browser Suite (`verify_execution_locations_browser.mjs`)**:
    - **Persian (`fa`, `dir="rtl"`)**:
      - Navbar `"کارگاه"` › `"موقعیت اجرای فعالیت"` navigation & active highlight verified.
      - **SC-001 timing**: 4-level LBS hierarchy (`P10` → `B32` → `F02` → `Z-N`) created through UI modals with inline `"افزودن زیرموقعیت"` smart child-type defaults in **3.27 s** (< 2 min target).
      - Tree controls under search filter (`F02`): localized `aria-label`, `"بستن همه"` / `"باز کردن همه"` collapse & expand predictably while keeping matching ancestors readable.
      - Localized Persian duplicate-code (`400`) and protected-delete (`409 location_has_children`) alerts verified; deactivating `Z-S` hides `"افزودن زیرموقعیت"` and excludes `Z-S` from new parent options.
      - Buildings (`"ابنیه"`) `"موقعیت مکانی و توضیحات"` section:
        - **SC-002 timing**: keyboard search by grid axis `"A-C"` + select in **0.089 s** (< 10 s target).
        - **Keyboard accessibility**: `Enter` opens and immediately focuses search input; `aria-activedescendant` tracks active option; `Enter` selects and returns focus to trigger; `Tab` focuses independent Clear button (`#select-unitActivityExecutionLocation-clear`); `Enter` clears and returns focus to trigger; `ArrowDown` + `Escape` closes and returns focus to trigger.
        - Saved row displays full breadcrumb path in table and pre-selects on edit.
        - Actor-scoped IndexedDB `cached_execution_locations` populated and selectable while browser context is offline.
        - After retiring `Z-N`, historical row retains full path and `Z-N (غیرفعال)` remains available in the Buildings location filter.
        - Editing a legacy free-text row, tentatively selecting `F02`, and clearing restores the original legacy `قطعه ۵ / بلوک قدیم / همکف / غربی` summary intact.
    - **English (`en`, `dir="ltr"`)**:
      - `"Field"` › `"Activity Locations"` and `"Buildings"` › `"Location & Notes"` render cleanly in LTR with all spatial types, filter labels (`"All types"`, `"All locations"`), badges, and duplicate-code error localized and zero untranslated keys.
  - **Runtime health**: **0 console errors, 0 uncaught page errors**.
  - **Not proven locally**: File-attachment MinIO upload/download and RabbitMQ async audit delivery remain Docker-only services disabled in local dev (`.env` overrides `AUDIT_LOG_ASYNC=false`, `CELERY_TASK_ALWAYS_EAGER=true`).
