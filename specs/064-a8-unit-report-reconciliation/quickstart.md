# A.8.01 Validation Quickstart

This guide is for implementation and Stage 5 acceptance. The following baselines and evidence steps cover development or disposable QA data.

## 1. Prepare the environment and fixture

Use the repository's Postgres, Redis, API venv and pnpm. Run from the repository root with the root `.env` configured for an isolated development database and the existing v2 offline feature flag set for the API used by the browser. Apply migrations with `pnpm db:migrate`. Install Chromium through `pnpm exec playwright install chromium` if needed. If the Playwright configuration reuses an existing server, verify the database and the actual v2-enabled API on that server before running acceptance.

Seed the published A.1 reference fixture on disposable data only. Use its synthetic project day `1406-03-01` / `2027-05-22` as a reference for a clearly labeled A.8.01 derivative, with distinct synthetic project/actors and explicit test activity references. Seed earlier and later days, approved baseline duration, approved activity-level budget and quantity basis, and a project manager/controller. Provide a submitter, separate authorized daily approver, a project member without the relevant permission, and an outside-project actor. Include the two-activity values from US1.2. The original seed creates the daily reference data and does not supply the complete A.8.01 journey. [A.1 setup and data](../057-a1-b01-data-contract/quickstart.md#3-validation-scenario-2--seed--verify-sim-a1-001-reference-day-fixture-us1-fr-001-fr-002)

```bash
(
  set -a
  source .env
  set +a
  cd apps/api/core
  ../.venv/bin/python manage.py seed_a1_reference_fixture
)
```

## 2. Run existing checks, then feature-specific coverage

```bash
(
  set -a
  source .env
  set +a
  cd apps/api/core
  ../.venv/bin/python -m pytest \
    field_reports/tests/test_a1_b02_version_integrity.py \
    field_reports/tests/test_daily_report_summary_permissions.py \
    field_reports/tests/test_offline_approval_race.py \
    field_reports/tests/test_progress_recalculation.py \
    schedule/tests/test_progress_four_way.py \
    sub_reports/tests/test_sync_operation_idempotency.py \
    sub_reports/tests/test_sync_concurrent_replay.py \
    sub_reports/tests/test_offline_target_isolation.py \
    sub_reports/tests/test_offline_correction_transfer.py
)
pnpm typecheck
pnpm exec playwright test --config apps/web/e2e/playwright.config.ts \
  unit-report-source-truth daily-sections-aggregation sprint6-progress \
  unit-offline-interruption unit-offline-conflict
```

Add focused feature tests alongside these modules during implementation. Run the real A.8.01 browser journey with the same app-specific Playwright configuration. Existing browser baselines can seed client conflict state; require a server-generated conflict and actual transport interruption for acceptance.

## 3. Reproduce acceptance scenarios

1. **US1.1–US1.2, SC-001** — Use standard unit pages to submit one eligible unit and approve another, then approve the daily report as a separate authorized actor. Open project progress on the selected day and drill down to each allowed source row, unit/version, and daily approval. Cross-check the official 72.5% default and 75% approved contract override. Check missing-basis presentation and verify cumulative quantities include valid prior days and exclude later days. Reload and verify persisted results.
2. **US1.3–US1.4, SC-001–002** — Exercise the four boundary instants of the Tehran reporting day and repeat the date selection in Persian and English. Open and cancel a correction, then open and approve a replacement that changes or removes a contribution. Compare original day, next day and version history. Check original logical date, actual late event date/reason, source IDs, selected approved contribution and absence of duplicate or superseded amounts after reload.
3. **US1.5, SC-005** — Test positive roles and denied project members, outside-project and outside-organization actors. Check direct requests for source, progress, ratio edit, and approval plus the browser states. Verify named read-only administration, absence of confidential raw cost or unit detail without permission, and rejection of self-approval.
4. **US2.1, SC-003** — Abort the real v2 request before forwarding. In a distinct run, allow the real server request to commit then discard the response. Reconnect and retry the same operation. Verify user-visible sync state, server target/version IDs and one persisted receipt per operation. Approve the eligible contribution and confirm official totals and drill-down occur once after reload.
5. **US3.1–US3.2, SC-004** — Queue a real offline edit. From a second authenticated session, stale its target revision, then run a separate case with changed source/current version. Reconnect. Confirm actual server conflict, localized cause and allowed actions. Check current server values and official total before recovery, then persist use-server or exercise an allowed transfer. Verify post-reload queue/receipt state and preserved current report values.

## 4. Record evidence

Record deployed or local candidate SHA, date/locale, project and test role scope, logical and actual timestamps, report and source versions, operation and receipt identifiers, expected/actual counts and percentages, and result after reload. Keep database and API evidence, Playwright evidence, focused test results, typecheck and migration results separately labeled. Run migration forward, preservation and rollback checks if project ratio settings add persisted fields. Avoid storing credentials or sensitive cost captures in shared evidence. Report unresolved cases against the three defect IDs before the delivery gate.
