# Quickstart & Acceptance Validation Guide: A.3 — Project Stakeholder Register

**Feature**: `070-a3-stakeholder-register` | **Date**: 2026-12-31

---

## 1. Prerequisites (Local Docker-less Dev Environment)

Verify PostgreSQL (port `5433`) and Redis (port `6379`) are running:

```bash
ss -tlnp | grep -E "5433|6379"
# If stopped:
# sudo pg_ctlcluster 16 main start
# sudo redis-server /etc/redis/redis.conf --daemonize yes
```

Apply migrations and run dry-run role audit:

```bash
cd apps/api/core
set -a && source ../../../.env && set +a
../.venv/bin/python manage.py migrate
../.venv/bin/python manage.py audit_stakeholder_roles
```

---

## 2. Backend Automated Verification (`pytest`)

Run the baseline 38 stakeholder tests plus the new A.3 register, defect-regression, and XLSX export suites:

```bash
cd apps/api/core
set -a && source ../../../.env && set +a
../.venv/bin/python -m pytest -q --tb=short \
  projects/tests/test_central_data_stakeholders.py \
  projects/tests/test_contractor_stakeholder_filter.py \
  projects/tests/test_project_contractor_ref.py \
  projects/tests/test_stakeholder_contacts_acl.py \
  projects/tests/test_stakeholder_identity_dedup.py \
  projects/tests/test_communication_plan.py \
  projects/tests/test_a3_stakeholder_register.py \
  projects/tests/test_a3_stakeholder_export.py \
  audit/tests.py
```

Run affected-domain regression tests:

```bash
../.venv/bin/python -m pytest -q --tb=short \
  inventory/test_department_activity_contractor_ref.py \
  inventory/test_department_activity_contractor_import.py \
  subcontractors/tests/test_a2_permissions.py \
  subcontractors/tests/test_a2_xlsx.py \
  permissions/tests/test_nested_export_redaction.py
```

---

## 3. Frontend Typecheck & Production Builds

```bash
pnpm typecheck
pnpm --filter web build
pnpm --filter docs build
```

---

## 4. End-to-End Browser & Live XLSX Verification (`Playwright`)

Ensure migrations are applied and run the full stakeholder Playwright suites against live Django API + Vite dev server:

```bash
pnpm --filter web test:e2e -- \
  e2e/tests/a3-02-stakeholder-dedup.spec.ts \
  e2e/tests/a3-stakeholder-register.spec.ts
```

This verifies:
- `T01`–`T25` acceptance matrix and `SC-01`–`SC-21` D06 scenarios on synthetic two-project data (`Project A` with `A1`–`A6` and `Project B` with `B1`).
- Persian desktop (`fa`), English desktop (`en`), Persian mobile (`390×844`), English mobile (`390×844`), and keyboard-only workflows (Escape cancel + focus return on duplicate warning, Tab/Enter on forms & dialogs).
- Real browser-downloaded `.xlsx` files inspected programmatically (`openpyxl(..., data_only=False)` + raw ZIP XML scan) confirming 11 vs. 13 columns, exact UUID parity across pages, zero national IDs, zero formulas, RTL/LTR formatting, empty-result export, and revoked-permission `403` handling.

---

## 5. Verification Boundary Notes

- Local verification uses native PostgreSQL 16 (`:5433`) and Redis (`:6379`) with `AUDIT_LOG_ASYNC=false` and `CELERY_TASK_ALWAYS_EAGER=true`.
- Docker-only async services (RabbitMQ, MinIO, Celery worker) are not required by Feature A.3; synchronous audit persistence (`AuditLog`) is directly verified in PostgreSQL.
- Formal customer acceptance sign-off remains a separate human approval step by the Project Manager.
