# Browser Acceptance Evidence — A.8.01 Reconciliation

- **Date**: 2026-12-07
- **Candidate Base Commit**: `40a463f3b760fc46fb1b620449233680b4638604` (dirty working tree with Waves 1–3 convergence changes)
- **Environment**:
  - Real-stack local Django API (`127.0.0.1:8000`) with `V2_OFFLINE_SYNC_ENABLED=true`, `CELERY_TASK_ALWAYS_EAGER=true`, `AUDIT_LOG_ASYNC=false`
  - Real-stack Vite / React Router 7 frontend (`127.0.0.1:5173`)
  - Native PostgreSQL 16 (`127.0.0.1:5433`) + Redis (`127.0.0.1:6379`)
  - Synthetic project: `SIM-A8-01` (redacted ID `a8010000-…-0001`); reference day `2027-05-22` / `1406-03-01`; isolated lifecycle/offline dates `2027-05-23` through `2027-05-27` (cleaned deterministically before/after each test). No tokens, cookies, or raw cost exports recorded.

## Exact Command & Results

```bash
env -u http_proxy -u https_proxy -u HTTP_PROXY -u HTTPS_PROXY -u ALL_PROXY -u all_proxy -u NODE_USE_ENV_PROXY \
  pnpm exec playwright test --config apps/web/e2e/playwright.config.ts \
    apps/web/e2e/tests/a8-01-reconciliation.spec.ts \
    apps/web/e2e/tests/a8-01-offline-retry.spec.ts \
    apps/web/e2e/tests/a8-01-offline-conflict.spec.ts
```

- **Observed Result**: **7 passed, 0 failed** in 2.4m (Chromium desktop, 1 worker).

### Test-by-Test Breakdown

1. **`apps/web/e2e/tests/a8-01-reconciliation.spec.ts` (US1 — 3/3 passed)**:
   - **Test 1 (26.5s) — Drill-down, deep links, 72.5% ↔ 75% (card & settings), reload persistence, FA/EN & Jalali/Gregorian parity, invalid date**:
     - Verified `72.5%` under default 40/60 origin on `2027-05-22` / `1406-03-01`.
     - Expanded `ACT-A8-A` and `ACT-A8-B` via keyboard (`Enter`), verified distinct daily (`reconciliation-daily-status`) vs unit (`reconciliation-unit-status`) badges, followed both daily report (`…/daily-reports/a8010000-…-0100/view`) and unit source (`…/buildings?date=2027-05-22&reportVersion=a8010000-…-0200`) deep links, and confirmed `72.5%` persisted across `page.reload()`.
     - Updated contractual weights to 50/50 via `ReconciledProgressCard` AND via `/projects/{id}/settings` (`project-settings-progress-weights`), verified `75%` persisted across `page.reload()`, and restored default 40/60.
     - Verified Persian (`fa`, `1406`) and English (`en`, `2027-05-22`, `"Approved physical progress"`) locale rendering, API parity between `as_of=1406-03-01` and `as_of=2027-05-22`, and localized `progress-invalid-date-alert` on `as_of=not-a-valid-date`.
   - **Test 2 (25.4s) — Full unit → daily → approval → progress + open/cancel/approve correction lifecycle**:
     - On isolated day `2027-05-23` (`1406-03-02`), submitted `buildings` (`0.40`, `submitted`) and approved `mechanical` (`0.20`, `approved` by separate `approver` actor; verified SoD rejection on `submitter` self-approve).
     - Verified draft daily report contributed `0` (`72.5%`), then after daily submit + separate-actor approve, verified `89%` (`1.60/2.00` on `ACT-A8-A`) and distinct `submitted`/`approved` unit states persisted across reload.
     - Opened & cancelled a daily correction (verified `89%` preserved while draft open and after cancel).
     - Corrected `mechanical` unit report (`0.20` → `0.40`), opened/rebuilt/approved replacement daily correction with reason `"A8.01 late correction approved"`, and verified `94.5%` plus `reconciliation-correction-meta` (original report date, actual revision timestamp, correction reason) persisted across `page.reload()`.
   - **Test 3 (8.6s) — Role matrix & redaction (SC-005)**:
     - `unauthorized` (`viewer` without `view_costs`/`view_reports`): sees `reconciliation-cost-redacted` and `reconciliation-sources-redacted`, no weight edit button, read-only `settings-weights-readonly`, and `403` on direct weight `PATCH` and daily report `GET`.
     - `submitter` (`site_supervisor` without `view_dashboard`): blocked on progress page and direct `GET /progress/?reconciliation=true` (`403`).
     - `outside` (non-member): blocked on progress page and direct API (`403`/`404`).

2. **`apps/web/e2e/tests/a8-01-offline-retry.spec.ts` (US2 — 2/2 passed)**:
   - **Case A (12.6s) — Pre-send transport abort on `POST .../daily-reports/sync-operations/v2/`**:
     - Queued real executed activity row (`ACT-A8-A`, qty `0.25`) offline on `2027-05-24`.
     - Aborted first v2 sync attempt before server receipt (`route.abort("failed")`), confirmed operation remained `pending` and server had `0` rows.
     - Reconnected and replayed the exact same immutable `operation_id`, confirmed `1` persisted server row, `1` success receipt, and `1` UI row after `page.reload()`.
   - **Case B (20.2s) — Post-commit lost response + single progress contribution**:
     - Queued real executed activity row (`ACT-A8-A`, qty `0.50`) offline on `2027-05-25`.
     - Forwarded attempt 1 to the real server via `route.fetch()` (server committed row & receipt with `server_id`), then dropped response to browser (`route.abort("failed")`).
     - Replayed exact same `operation_id` on reconnect: server returned the identical `operation_id` and `target.server_id` with `1` persisted unit row (zero duplication) and `1` UI row after `page.reload()`.
     - Completed online unit submit + daily rebuild/submit/approve and verified reconciled progress on `2027-05-25` equals `86.25%` (single `0.50` contribution, NOT duplicated to `100%`) with 1 source link after `page.reload()`.

3. **`apps/web/e2e/tests/a8-01-offline-conflict.spec.ts` (US3 — 2/2 passed)**:
   - **Case A (14.6s) — Two-session real server `stale_target_revision` conflict + FA/EN keyboard Use Server**:
     - Session 1 (`submitter`) queued offline header edit on `2027-05-26` carrying `base_target_revision`; Session 2 (`approver`) patched the draft on server, rotating `sync_revision`.
     - Reconnect triggered real server `stale_target_revision` conflict while preserving Session 2's authoritative notes.
     - Verified localized Persian & English conflict reason, verified `v2-conflict-choice-correction` is NOT offered for `stale_target_revision`, executed **Use Server** via keyboard (`Tab`/`Space`/`Enter`), and verified empty conflict state + zero re-queue + intact server truth across `page.reload()`.
   - **Case B (17.3s) — Two-session real server `conflict_report_approved` + unauthorized denial + authorized Transfer to Correction**:
     - Session 1 queued offline edit on `2027-05-27`; Session 2 submitted & approved the unit report AND approved the daily report (official progress `78%`).
     - Reconnect surfaced real server `conflict_report_approved` with zero auto-correction and unchanged `78%` progress & approved server notes.
     - Verified localized FA/EN reasons, verified `unauthorized` actor was denied transfer with local work preserved, then verified authorized `submitter` transferred local work via keyboard into correction draft v2 while approved v1 and official progress (`78%`) remained intact across `page.reload()`.

## Real Product Defects Discovered & Fixed During Browser Acceptance
1. `apps/api/core/common/jalali.py`: `parse_jalali_or_gregorian` treated hyphenated Solar Hijri dates (`1406-03-01`) as Gregorian year 1406 AD; fixed to resolve 1200–1600 hyphenated dates as Solar Hijri.
2. `apps/web/src/components/department/unit-daily-report-panel.tsx`, `unit-reports.ts`, `offlineWrite.ts`: Offline header edits did not send `report.sync_revision` as `base_target_revision`; wired `sync_revision` with predecessor chaining for consecutive offline header saves.
3. `apps/web/src/components/sync/ConflictCard.tsx`, `fa.json`, `en.json`: Added FA/EN localized reasons for `stale_target_revision`, `non_current_report`, and `report_not_editable`, and restricted `transferCorrection` to `conflict_report_approved` per server contract.
4. `apps/web/src/app/hooks/queries.ts`, `section-activities.tsx`, `offlineHydration.ts`: Propagated normalized ISO `report_date` to offline activity mutations (fixing `offline_report_date_unavailable` and Jalali/ISO snapshot key mismatch) and deduplicated synced overlay rows via `clientId -> serverId` mapping on reload.

- **Status**: PASSED
