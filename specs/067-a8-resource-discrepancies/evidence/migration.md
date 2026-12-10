# Category A — Schema and migration verification

Run on 2026-12-10 from the isolated A.8.03 checkout against the disposable PostgreSQL browser database. The two review fixes add no migrations.

```bash
set -a
source .env
set +a
export DATABASE_URL="$(apps/api/.venv/bin/python - <<'PY'
import os
from urllib.parse import urlsplit, urlunsplit

parts = urlsplit(os.environ['DATABASE_URL'])
print(urlunsplit(parts._replace(path='/test_velora_a803_browser_20261209')))
PY
)"
cd apps/api/core
../.venv/bin/python manage.py makemigrations --check --dry-run field_reports sub_reports
../.venv/bin/python manage.py migrate --noinput
../.venv/bin/python manage.py migrate --check
../.venv/bin/python manage.py verify_blueprint_schema
```

All four commands exited 0. The reporting apps had no model drift or pending migrations. Blueprint verification found 40 of 40 tables and 25 extension tables. Django emitted the existing Redis backend compatibility warning for `django_ratelimit`.

The repository-wide `manage.py makemigrations --check --dry-run` exited 1 because it proposes `storage/0003_alter_storedfile_source.py` for pre-existing help-text drift. The storage model and migrations are outside A.8.03.

The existing-row preservation and reverse/forward migration test passed with the same candidate in the [backend matrix](backend.md).
