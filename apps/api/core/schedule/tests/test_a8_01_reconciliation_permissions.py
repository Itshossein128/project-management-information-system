"""Regressions for A.8.01 permissions and role-based access control (FR-006, US1.5)."""

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.urls import reverse
from rest_framework.test import APIClient

from projects.models import Project

@pytest.mark.django_db
class TestA801ReconciliationPermissions:
    def test_role_based_access(self):
        call_command('seed_a8_01_reconciliation_fixture')
        User = get_user_model()
        controller = User.objects.get(username='a8_controller')
        unauth = User.objects.get(username='a8_unauth')
        outside = User.objects.get(username='a8_outside')

        project = Project.objects.get(project_code='SIM-A8-01')
        url = reverse('project-progress-snapshot', kwargs={'project_pk': project.id})

        client = APIClient()

        # Authorized controller can read
        client.force_authenticate(user=controller)
        resp = client.get(url, {'as_of': '2027-05-22', 'reconciliation': 'true'})
        assert resp.status_code == 200

        # Outside project actor is forbidden
        client.force_authenticate(user=outside)
        resp_out = client.get(url, {'as_of': '2027-05-22', 'reconciliation': 'true'})
        assert resp_out.status_code in (403, 404)
