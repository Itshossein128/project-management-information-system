WARNINGS:
?: (django_ratelimit.W001) cache backend django.core.cache.backends.redis.RedisCache is not officially supported
Migrations for 'storage':
  apps/api/core/storage/migrations/0003_alter_storedfile_source.py
    - Alter field source on storedfile
---
candidate=52da5249 db=ipcas_a802

2026-11-30 follow-up on isolated PostgreSQL database `a802_candidate`: `manage.py migrate --noinput` applied the committed migrations and both synthetic seeds succeeded. `manage.py makemigrations --check --dry-run` exited 1, reporting the existing `storage.0003_alter_storedfile_source` drift. A.8.02 changes no schema.

---

# Phase 7 convergence verification — 2026-12-07

Checkout `40a463f3` (`develop`) + working tree · PostgreSQL 16 (`:5433`) · Django 4.2.11.

- `apps/api/.venv/bin/python apps/api/core/manage.py migrate --noinput`: **exit 0** (`No migrations to apply.`).
- `apps/api/.venv/bin/python apps/api/core/manage.py makemigrations sub_reports field_reports --check --dry-run`: **exit 0** (`No changes detected in apps 'field_reports', 'sub_reports'`).
- `apps/api/.venv/bin/python apps/api/core/manage.py makemigrations --check --dry-run`: **exit 1** solely due to pre-existing unrelated `storage.0003_alter_storedfile_source` (`Alter field source on storedfile`). A.8.02 introduces zero schema changes.
- `apps/api/.venv/bin/python apps/api/core/manage.py verify_blueprint_schema`: **exit 0** (`Found 40/40 blueprint tables. Extension tables present: 25. All blueprint tables present.`).
