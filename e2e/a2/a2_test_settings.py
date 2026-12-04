"""Isolated settings for the A.2 real E2E server."""
import os
from config.settings import *  # noqa: F403

expected = os.environ.get('A2_E2E_DB', '')
if not expected.startswith('velora_a2_e2e_') or DATABASES['default']['NAME'] != expected:  # noqa: F405
    raise RuntimeError('A.2 E2E settings require a matching isolated test database')
CACHES = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache', 'LOCATION': 'velora-a2-e2e'}}
SILENCED_SYSTEM_CHECKS = ['django_ratelimit.E003', 'django_ratelimit.W001']
EMAIL_BACKEND = 'django.core.mail.backends.locmem.EmailBackend'
SMS_PROVIDER = 'console'
ALERT_NOTIFY_CHANNELS = 'in_app'
CELERY_BROKER_URL = 'memory://'
CELERY_RESULT_BACKEND = 'cache+memory://'
