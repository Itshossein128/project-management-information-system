WARNINGS:
?: (django_ratelimit.W001) cache backend django.core.cache.backends.redis.RedisCache is not officially supported
Migrations for 'storage':
  apps/api/core/storage/migrations/0003_alter_storedfile_source.py
    - Alter field source on storedfile
---
candidate=52da5249 db=ipcas_a802

2026-11-30 follow-up on isolated PostgreSQL database `a802_candidate`: `manage.py migrate --noinput` applied the committed migrations and both synthetic seeds succeeded. `manage.py makemigrations --check --dry-run` exited 1, reporting the existing `storage.0003_alter_storedfile_source` drift. A.8.02 changes no schema.
