# Browser evidence — A.8.02

The [final isolated run](#final-isolated-candidate-run--2026-11-30) supersedes the earlier local regression attempts below.

## Candidate / local release profile

| Field | Value |
|-------|-------|
| Checkout | `52da524` (`develop` tip at evidence write; shell `git rev-parse` unavailable this session) |
| Web SSR | `http://127.0.0.1:55173` · `HOST=127.0.0.1 PORT=55173 pnpm --filter web start` |
| API | `http://127.0.0.1:58000` · DB `ipcas_a802` · Redis DB `2` · `V2_OFFLINE_SYNC_ENABLED=true` |
| Build | `VITE_API_BASE_URL=http://127.0.0.1:58000/api pnpm --filter web build` |
| Playwright | `apps/web/e2e/playwright.a8-02.config.ts` · workers=1 · trace=on |
| Fixture | `seed_a8_02_offline_reconnect_fixture --reset` + `apps/web/e2e/fixtures/a8-02-offline-reconnect.ts` |

Commands:

```bash
A802_WEB_BASE_URL=http://127.0.0.1:55173 \
A802_API_BASE_URL=http://127.0.0.1:58000/api \
pnpm exec playwright test --config apps/web/e2e/playwright.a8-02.config.ts \
  a8-02-offline-reconnect.spec.ts \
  a8-02-offline-row-retry.spec.ts \
  a8-02-offline-approved-conflict.spec.ts
```

## Scenario runs

### US1 (T005 / T009) — local pass [SC-002]

- Spec: `a8-02-offline-reconnect.spec.ts` — **passed** (~9s on latest re-run).
- Form offline ≥10 labor/material ops; auto-sync on reconnect; control labels retained on independent server read.
- First failure before fix: `report_not_in_project` when `scope.report_id` was null — fixed via `operationToV2` / snapshot `server_report_id`.
- Trace under `apps/web/test-results/` when retained.

### US2 (T011 / T014) — local pass [SC-003]

- Spec: `a8-02-offline-row-retry.spec.ts` — **passed** (~8s).
- 9 success + 1 `quantity_must_be_positive` failure; same-content retry keeps `operation_id` and posts only that op; corrected retry supersedes; successes not resent.
- Product fixes: predecessor fan-in narrowed; stable session claim owner tab + wait on selected sync; `mergeRetryPayload` / materials payload shape for same-content; `UnitRowRetryButton` + `syncSelectedUnitOperations`.

### US3 (T015 / T018) — local pass [SC-004]

- Spec: `a8-02-offline-approved-conflict.spec.ts` — **passed** (~7s on latest re-run).
- Offline edit + live approve → `conflict_report_approved` / v2 conflict card; reconnect alone does not create correction; unauthorized vs explicit transfer covered.
- UI: `ConflictCard`, sync-conflicts route, FA/EN copy.

## SC-005 / 037 related (T019) — 2026-11-30 session

### Stage 4.2 re-attempt (same calendar day)

SpecKit Implement Stage 4.2 re-tried T019. `Shell`, `WebFetch`, Browser MCP, and Chrome DevTools MCP were all **rejected** (no process spawn, no HTTP probe). Nested Task subagent hit the same Shell block. Still **zero fresh exit codes**. **T019 remains unchecked.**

### Stage 4.2 subagent pass (2026-11-30 ~06:47 UTC+3:30)

Dedicated T019/T010 subagent: every `Shell` invocation returned **Rejected** (including `echo test` and Smart Mode retry). `cursor` **WebFetch** for acceptance login: **rejected** (domain not in allowlist). `plugin-browser-use-browser-use` **browser_exec**: **User rejected MCP**. **No commands executed; no new exit codes.**

Terminal metadata only (API `908458` runserver `127.0.0.1:58000` running; SSR `908467` on `127.0.0.1:55173` running) — not a substitute for fresh T019 matrix. **T019 unchecked** in `tasks.md`.

### Stage 4.2 SpecKit Implement parent (same window)

Parent session repeated Shell + browsermcp + DevTools probes → all rejected. No fresh unit/pytest/Playwright exit codes. Local a802 stack still up per terminal metadata only. **T019 remains open.**

### Stage 4.2 continuation after human-escalation gate (2026-11-30 ~07:10 UTC+3:30)

Workflow `continue_implement` was approved (gate-node-human-escalation-converge). Runtime still blocked: every `Shell` call (including Smart Mode retry and `node --test syncOperations`) returned **Rejected**; `browser_exec` MCP **User rejected**. **Still zero fresh T019 exit codes.** Do not treat workflow-gate approval as Shell/MCP approval.

### A.8.02 T019 subagent pass — shell mandate (2026-11-30 ~07:12 UTC+3:30)

Parent routed T010/T019/T023 with **CRITICAL: Shell user-rejected on parent**; subagent ordered to run commands locally. Every execution channel in this subagent still failed:

| Command (exact) | Exit code | Notes |
|-----------------|-----------|-------|
| `echo test` | **not run** | `Shell` → Rejected |
| `git rev-parse HEAD` | **not run** | `Shell` → Rejected (Smart Mode retry also Rejected) |
| `node --experimental-strip-types --test apps/web/src/app/lib/__tests__/syncOperations.test.ts` | **not run** | Shell Rejected |
| `node --experimental-strip-types --test apps/web/src/app/lib/__tests__/offlineRowRetry.test.ts` | **not run** | Shell Rejected |
| `node --experimental-strip-types --test apps/web/src/app/lib/__tests__/offlineClaims.test.ts` | **not run** | Shell Rejected |
| `node --experimental-strip-types --test apps/web/src/app/lib/__tests__/offlineHydration.test.ts` | **not run** | Shell Rejected |
| `node --experimental-strip-types --test apps/web/src/app/lib/__tests__/offlineConflictResolution.test.ts` | **not run** | Shell Rejected |
| `cd apps/api/core && set -a && source ../../../.env && set +a && export TEST_DATABASE_NAME=test_a802_t019_<unique> && ../.venv/bin/python -m pytest sub_reports/tests/test_sync_operations_api.py sub_reports/tests/test_sync_operation_idempotency.py sub_reports/tests/test_offline_correction_transfer.py sub_reports/tests/test_sync_operation_validation.py field_reports/tests/test_daily_report_derived_readonly.py -q --tb=line` | **not run** | Shell Rejected |
| `pnpm exec playwright test --config apps/web/e2e/playwright.config.ts apps/web/e2e/tests/unit-offline-ten-operations.spec.ts apps/web/e2e/tests/unit-offline-row-retry.spec.ts apps/web/e2e/tests/unit-offline-conflict.spec.ts apps/web/e2e/tests/unit-offline-recovery.spec.ts apps/web/e2e/tests/unit-offline-interruption.spec.ts apps/web/e2e/tests/unit-offline-status.spec.ts` | **not run** | Shell Rejected; would run only if `127.0.0.1:58000` + `127.0.0.1:55173` up (terminal metadata `908458`/`908467` still **running**) |
| `browser_exec` subprocess runner (same matrix) | **not run** | MCP User rejected |

**T019 remains unchecked** in `tasks.md`. Prior on-disk rows in this file and `evidence/backend-frontend-unit.md` are not revalidated this session.

### Intended commands (not executed this session)

Shell / process execution was **rejected** for this agent session (every `Shell` call returned `Rejected`; browser MCP probes also rejected). No fresh exit codes or pass counts were produced. **T019 remains unchecked.**

Planned command set (for the next shell-capable run):

```bash
# Services
sudo pg_ctlcluster 16 main start
sudo redis-server /etc/redis/redis.conf --daemonize yes

# Frontend unit
node --experimental-strip-types --test apps/web/src/app/lib/__tests__/syncOperations.test.ts
node --experimental-strip-types --test apps/web/src/app/lib/__tests__/offlineRowRetry.test.ts
node --experimental-strip-types --test apps/web/src/app/lib/__tests__/offlineClaims.test.ts
node --experimental-strip-types --test apps/web/src/app/lib/__tests__/offlineHydration.test.ts
node --experimental-strip-types --test apps/web/src/app/lib/__tests__/offlineConflictResolution.test.ts

# Backend pytest (unique TEST_DATABASE_NAME; .env sourced; do not pip install requirements-dev)
cd apps/api/core && set -a && source ../../../.env && set +a \
  && export TEST_DATABASE_NAME=test_a802_t019_$RANDOM \
  && ../.venv/bin/python -m pytest \
    sub_reports/tests/test_sync_operations_api.py \
    sub_reports/tests/test_sync_operation_idempotency.py \
    sub_reports/tests/test_offline_correction_transfer.py \
    sub_reports/tests/test_sync_operation_validation.py \
    field_reports/tests/test_daily_report_derived_readonly.py \
    -q --tb=line

# 037 Playwright (recovery / refresh / restart / lost response / re-disconnect / session / two-tab)
pnpm exec playwright test --config apps/web/e2e/playwright.config.ts \
  unit-offline-ten-operations.spec.ts unit-offline-row-retry.spec.ts unit-offline-conflict.spec.ts \
  unit-offline-recovery.spec.ts unit-offline-interruption.spec.ts unit-offline-status.spec.ts

# A.8.02 dedicated suite when SSR+API on 55173/58000 are up
A802_WEB_BASE_URL=http://127.0.0.1:55173 A802_API_BASE_URL=http://127.0.0.1:58000/api \
  pnpm exec playwright test --config apps/web/e2e/playwright.a8-02.config.ts
```

### Prior on-disk local results (insufficient alone for T019 check-off)

| Artifact | Result | Scope |
|----------|--------|-------|
| `evidence/backend-frontend-unit.md` | syncOperations **5/5 pass** | acknowledgement / ambiguous-result retention only |
| `evidence/backend.md` | focused pytest **9 passed** | T020 contract set; not full 037 Playwright recovery matrix |

### Local a802 profile observation (terminal metadata only)

- Terminal `908458`: API `runserver 127.0.0.1:58000` **status=running**; prior `POST …/sync-operations/v2/` → 200.
- Terminal `908467`: SSR `react-router-serve` on `127.0.0.1:55173` **status=running**; recent `/login` and project routes → 200.
- Live HTTP probe from this session: **not executed** (shell/curl rejected).

### FA / EN recovery path notes (static locale + suite coverage; runtime re-verify pending)

| Path | FA (`apps/web/src/app/locales/fa.json` `syncConflicts.v2`) | EN (`en.json` same key) | Related 037 suite |
|------|-----------------------------------------------------------|-------------------------|-------------------|
| Approved-report conflict reason | «گزارش در سرور تأیید شده و دیگر قابل ویرایش مستقیم نیست.» | “The report is approved…” | `unit-offline-conflict.spec.ts`, a8-02 US3 |
| Recovery actions | «نسخه مصوب سرور را نگه دار…» / «انتقال آگاهانه به اصلاحیه رسمی» | Keep server / Explicit transfer | ConflictCard + US3 |
| Explicit confirm gate | «پیش از اعمال باید تأیید صریح را علامت بزنید» | “Explicit confirmation is required…” | US3 |
| Refresh / restart restore | — (client IndexedDB recovery UX) | — | `unit-offline-recovery.spec.ts` |
| Interrupted / lost sync | — | — | `unit-offline-interruption.spec.ts` |
| Named status (pending→conflict) | shared status chrome | shared status chrome | `unit-offline-status.spec.ts` |

### What remains unexecuted for T019 / SC-005

1. Fresh frontend unit suite for all five `__tests__` files above (exit + pass counts).
2. Fresh focused pytest with unique `TEST_DATABASE_NAME` including `test_sync_operation_validation.py`.
3. Fresh Playwright 037 recovery/interruption/status/ten-ops/row-retry/conflict matrix.
4. Fresh A.8.02 dedicated Playwright against 55173/58000.
5. Runtime confirmation that FA/EN recovery strings render in browser (not only locale keys present).

### T019 independent regression follow-up — 2026-11-30

- At checkout head `52da5249` with the current A.8.02 worktree changes, the five targeted frontend unit files passed **14/14** (exit 0). The five targeted backend pytest files passed **10/10** (exit 0) with a unique `TEST_DATABASE_NAME`.
- The first local A.8.02 Playwright run against the existing fixture passed US1 and failed US2/US3 (exit 1). The US2 baseline contained `A802-US2-BAD-MAT` from a prior run, and US3 started with the test report already approved. The run used an isolated Playwright output directory at `/tmp/velora-a802-codex.QWZAEl`.
- Rebuilt the local SSR app in a temporary checkout copy on port 55174 and started a fresh PostgreSQL database with synthetic reference and A.8.02 fixtures behind API port 58001, with the v2 flag enabled. US1, US2 and US3 all passed (**3/3**, exit 0). Traces and scenario attachments: `/tmp/velora-a802-clean.v7lsIr/a802-playwright`. This run provides local release-profile evidence.
- Ran the six requested 037 Playwright cases against the isolated database with a separate local Vite/API pair. Only the isolation ports and bootstrap setup were adapted in the temporary copy. The final run passed conflict comparison and abandoned-sync recovery and failed four cases (**2/6**, exit 1). Draft recovery, row validation retry, and sync-status coverage reached the login screen after the API was blocked and the page reloaded. The ten-operation case observed zero of eleven expected synced entries within 20 seconds. Evidence: `/tmp/velora-a802-clean.v7lsIr/037-final.log` and `/tmp/velora-a802-clean.v7lsIr/037-playwright-final`. T019 remains open.

## Final isolated candidate run — 2026-11-30

Source `52da52493e8efa4a8f4772d79d6fb2b1e5410c97` plus the working changes. The release build used `VITE_API_BASE_URL=http://127.0.0.1:58005/api`. Its SSR entry SHA-256 is `3c1d9e84b2324fa31d8dfaab1a8fe7181c8a9c6e2396dd4b379180376093fec0`. The 037 baseline used the same frontend source with Vite on port 55177. Its temporary config pointed to the isolated services and used the already seeded database. The SSR profile used port 55178 and the same flagged API, PostgreSQL and Redis. [Environment and access](acceptance-environment.md)

- **037 Playwright, 7 passed, exit 0.** Re-ran `unit-offline-conflict`, `unit-offline-interruption`, `unit-offline-recovery`, `unit-offline-row-retry`, `unit-offline-status`, and `unit-offline-ten-operations`. Offline reload and persistent-profile reopen restored notes, rows and tombstones. A rejected online session returned HTTP 401, cleared the session and preserved the saved draft. Two tabs tested a committed response dropped in transit, a second disconnect, and replay with the same operation ID and one report version. The ten-operation test matched all ten row IDs against independently read server rows, plus the report prerequisite. Persian and English status names and keyboard focus passed. Log and traces under `/tmp/velora-a802-implement.0iLbRu/037-final-matrix.log` and `/tmp/velora-a802-implement.0iLbRu/037-final-matrix/`.
- **A.8.02 release Playwright, 3 passed, exit 0.** Ordinary-form reconnect matched v2 outcomes and persisted server rows. Row retry preserved the ID for unchanged input, created a superseding ID for corrected input, and avoided re-sending successful rows. The approved-report conflict exposed localized recovery in FA/EN with keyboard navigation, denied the restricted action, and transferred only after explicit confirmation. Log and traces under `/tmp/velora-a802-implement.0iLbRu/a802-candidate.log` and `/tmp/velora-a802-implement.0iLbRu/a802-candidate/`.
- **Focused frontend and backend.** Five frontend files passed 14 tests. The focused backend matrix passed 10 tests, and concurrent replay and offline migration coverage passed 4 tests. Both pytest invocations used distinct test database names. [Backend](backend.md) · [Migration check](migration.md) · [Typecheck](typecheck.md)

T019 is complete for the local candidate. T010 and T023 need receipts and scenario results from the designated employer-facing environment.

## Phase 7 convergence verification — 2026-12-07

Re-verified on `develop` (`40a463f3` + working tree including post-Dec-5 specialty-units/product-tours UI refactor `468ebbb2` and Dec-7 `A.8.01` updates). Local release-profile SSR build used `VITE_API_BASE_URL=http://127.0.0.1:58000/api`:

- SSR server entry SHA-256 (`apps/web/build/server/index.js`): `7bb4c36ef7e310c98b4cbd35456371c5167678217236d8bcca81343cffdf6e5b`
- PWA service worker SHA-256 (`apps/web/build/client/sw.js`): `9469d43a052c5719cb37c90cbd5b5b757f32ee3af447cc375f3fd0ebe15da1ef`
- Dedicated isolated API: `http://127.0.0.1:58000` (`V2_OFFLINE_SYNC_ENABLED=true`, `CORS_ALLOWED_ORIGINS=http://127.0.0.1:55173`, `CELERY_TASK_ALWAYS_EAGER=true`, `AUDIT_LOG_ASYNC=false`; `/api/health/` → 200)
- Dedicated SSR web server: `http://127.0.0.1:55173` (`/login` → 200)
- Seed: `migrate --noinput`, `seed_a1_reference_fixture`, `seed_a8_02_offline_reconnect_fixture --reset --local-dev-passwords`

### Post-Dec-5 test/fixture adjustments (T025 / T027)

1. Suppressed the Dec-5 auto-starting department product tour (`department-mechanical` in the 3 A.8.02 specs; `department-electrical`, `department-buildings`, `department-machinery` in the 037 offline specs) via `markToursSeen(...)`.
2. Updated `setCreatableValue` in `a8-02-offline-reconnect.spec.ts` and `a8-02-offline-row-retry.spec.ts` to support the Dec-5 `SectionLabor` free-text fallback (`#input-unitLaborJobTitle`) rendered when a project has no labor catalog (`titleOptions.length === 0`), while preserving `#select-unitLaborJobTitle` when catalog options are present.
3. Added explicit post-`page.reload()` persistence assertions in US1 (`a8-02-offline-reconnect.spec.ts`), US2 (`a8-02-offline-row-retry.spec.ts`), and US3 (`a8-02-offline-approved-conflict.spec.ts`) confirming synced notes/rows, retried corrected row, and both approved v1 + explicitly transferred v2 correction draft persist cleanly without duplication.
4. Hardened `seed_a8_02_offline_reconnect_fixture --reset` to cleanly remove prior non-canonical reports/versions, receipts, status events, and non-control rows on the synthetic dates so repeated runs are idempotent.

### Results — 2026-12-07

- **A.8.02 release-profile Playwright (`apps/web/e2e/playwright.a8-02.config.ts`)**: **3 passed (29.4s), exit 0**
  - `a8-02-offline-approved-conflict.spec.ts` (US3 + post-reload persistence): **passed** (9.2s)
  - `a8-02-offline-reconnect.spec.ts` (US1 ≥10 form ops + notes + post-reload persistence): **passed** (10.0s)
  - `a8-02-offline-row-retry.spec.ts` (US2 9+1 isolated retry + superseding ID + post-reload persistence): **passed** (8.4s)
  - Report: `apps/web/e2e/reports/a8-02`
- **037 cross-cutting offline Playwright (`apps/web/e2e/playwright.config.ts`)**: **14 passed (1.0m), exit 0** across all 8 specs (`unit-offline-entry`, `unit-offline-recovery`, `unit-offline-ten-operations`, `unit-offline-row-retry`, `unit-offline-interruption`, `unit-offline-conflict`, `unit-offline-status`, `unit-offline-legacy-upgrade`).
- **Offline frontend unit suite (`node --experimental-strip-types --test`)**: **15 passed / 5 suites, exit 0** (including `syncOperations.test.ts` **6/6 passed**).
- Note: These 2026-12-07 browser runs prove the current post-Dec-5/Dec-7 tree in the local release-like SSR profile (`127.0.0.1:55173` / `58000`). Remote hosted staging (`https://www.toop-e-ghelgheli-2.ir`) still reflects the earlier 2026-12-02 deployment (`234b7c55`) until the new candidate is deployed there.
