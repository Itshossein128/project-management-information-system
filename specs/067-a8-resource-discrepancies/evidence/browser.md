# Category D — Real-stack bilingual browser verification

Run on 2026-12-10 on the isolated A.8.03 candidate against local Django on port 8000, Vite on port 5173, PostgreSQL on port 5433, and Redis. The acceptance fixture creates a synthetic project in the disposable database, with separate editor, approver, same-organization observer, and foreign-organization observer contexts.

Set up the database connection in the API and Playwright terminals using the environment block from [schema verification](migration.md), up to the `cd` line. The database already contained the E2E seed users.

```bash
export A803_E2E_EXISTING_STACK=1 PYTHONDONTWRITEBYTECODE=1
export AUDIT_LOG_ASYNC=false CELERY_TASK_ALWAYS_EAGER=true V2_OFFLINE_SYNC_ENABLED=true
```

API terminal

```bash
cd apps/api/core
../.venv/bin/python manage.py runserver 127.0.0.1:8000 --noreload
```

Web terminal

```bash
pnpm --filter web dev --host 127.0.0.1 --port 5173 --strictPort
```

Playwright terminal

```bash
env -u HTTP_PROXY -u HTTPS_PROXY -u http_proxy -u https_proxy -u ALL_PROXY -u all_proxy -u NODE_USE_ENV_PROXY \
  pnpm --filter web exec playwright test --config=e2e/playwright.config.ts --reporter=list \
  --output=/tmp/velora-a803-ship.NnItMM/browser-final a8-03-resource-discrepancies.spec.ts
```

Exit 0. Both Chromium scenarios passed in one run.

```text
US1–US4 accepted in fa (45.9s)
US1–US4 accepted in en (46.6s)
2 passed (1.6m)
```

- **SC-001** — Replaying a committed online machinery create through offline sync returns the original row and client IDs. One row survives reload. Shared machinery is counted once and its provenance opens by keyboard.
- **SC-002** — Verified receipts are separate from consumption, return, waste, and unresolved receipts. A changed warehouse quantity and a missing document each remove the receipt from the verified table and change the grouped receipt and net totals before and after explicit refresh. Discrepancy labels and controls are checked in the selected locale.
- **SC-003** — Measured activity and machinery zero survive reload. An unrecorded material quantity survives editing. A multishift report with unassigned attendance, a recorded duration, and a missing duration shows unknown shift person-hours in Persian and English.
- **SC-004** — Changed and deleted activity contributions are rebuilt. Approved warehouse drift preserves the saved comparison. Correction cancellation restores the predecessor and publication applies the replacement once.
- **SC-005** — Same-organization observation is read-only. Outside actors and cross-organization observers are denied. A missing date read does not create a summary.

The isolated frontend needed local copies of the installed dependencies for Vite to serve its client entry. After Vite finished dependency optimization, both locales passed in the same run.
