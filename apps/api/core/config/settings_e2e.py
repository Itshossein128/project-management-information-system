"""Browser smoke test settings. Not suitable for a deployed environment."""

from django.core.exceptions import ImproperlyConfigured

from .settings import *  # noqa: F403

_e2e_db = DATABASES['default']  # noqa: F405
if (
    _e2e_db.get('HOST') not in ('127.0.0.1', 'localhost')
    or _e2e_db.get('NAME') not in ('ipcas_e2e', 'ipcas_test')
):
    raise ImproperlyConfigured(
        'Browser smoke settings require an explicitly named, disposable local database.'
    )

# Many browser scenarios reuse a seeded account and reload the app to test
# rendering. Keep auth burst limits intact; only raise authenticated API
# budgets for this isolated, disposable stack.
REST_FRAMEWORK = {  # noqa: F405
    **REST_FRAMEWORK,
    'DEFAULT_THROTTLE_RATES': {
        **REST_FRAMEWORK['DEFAULT_THROTTLE_RATES'],  # noqa: F405
        'user': '6000/min',
        'admin': '12000/min',
        'hr': '9000/min',
    },
}
