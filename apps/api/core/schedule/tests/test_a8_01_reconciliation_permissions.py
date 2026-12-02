"""Regressions for A.8.01 permissions and role-based access control (FR-006, US1.5)."""

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.urls import reverse
from rest_framework.test import APIClient

from projects.models import Project

@pytest.mark.django_db
class TestA801ReconciliationPermissions:
    def test_role_based_access(self, project_controls_role, viewer_role):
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

    def test_only_active_project_manager_or_controller_can_set_weights(
        self, project_controls_role, project_manager_role, viewer_role, site_supervisor_role,
    ):
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        url = reverse('project-progress-snapshot', kwargs={'project_pk': project.id})
        actors = get_user_model().objects
        client = APIClient()

        for name in ('a8_submitter', 'a8_unauth', 'a8_outside'):
            client.force_authenticate(user=actors.get(username=name))
            assert client.patch(url, {'time_pct': '50'}, format='json').status_code in (403, 404)

        client.force_authenticate(user=actors.get(username='a8_controller'))
        assert client.patch(url, {'time_pct': '101'}, format='json').status_code == 400
        assert client.patch(url, {'time_pct': '50'}, format='json').status_code == 204
        project.refresh_from_db()
        assert project.progress_time_weight_override == 50
        assert project.progress_cost_weight_override == 50

        client.force_authenticate(user=actors.get(username='a8_approver'))
        assert client.patch(url, {'time_pct': None}, format='json').status_code == 204
        project.refresh_from_db()
        assert project.progress_time_weight_override is None
        assert project.progress_cost_weight_override is None
