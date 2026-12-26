"""Single-tenant initial admin setup, registration posture, and project creation gating."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.db import close_old_connections
from rest_framework import status
from rest_framework.test import APIClient

from authentication.services import SYSTEM_AUTH_GROUPS
from master_data.models import Role

User = get_user_model()


def _setup_payload(mobile='+989120001001', **extra):
    payload = {
        'phone_number': mobile,
        'first_name': 'Initial',
        'last_name': 'Admin',
        'password': 'Strong-Setup-Pass-987!',
        'password_confirm': 'Strong-Setup-Pass-987!',
    }
    payload.update(extra)
    return payload


@pytest.mark.django_db
def test_empty_instance_requires_initial_setup_and_blocks_public_register(api_client, settings):
    settings.ALLOW_PUBLIC_REGISTRATION = False
    settings.INITIAL_SETUP_TOKEN = ''

    status_resp = api_client.get('/api/auth/setup/status/')
    assert status_resp.status_code == status.HTTP_200_OK
    assert status_resp.data == {
        'needs_setup': True,
        'requires_setup_token': False,
        'allow_public_registration': False,
    }

    reg_resp = api_client.post('/api/auth/register/', _setup_payload(), format='json')
    assert reg_resp.status_code == status.HTTP_409_CONFLICT
    assert reg_resp.data['error']['code'] == 'initial_setup_required'
    assert not User.objects.exists()


@pytest.mark.django_db
def test_initial_setup_creates_org_admin_and_locks_permanently(api_client, settings):
    settings.ALLOW_PUBLIC_REGISTRATION = False
    settings.INITIAL_SETUP_TOKEN = ''

    created = api_client.post('/api/auth/setup/', _setup_payload(), format='json')
    assert created.status_code == status.HTTP_201_CREATED
    assert 'access' in created.data
    assert 'refresh' in created.data
    assert created.data['user']['is_superuser'] is True
    assert 'admin' in created.data['user']['roles']

    admin = User.objects.get(mobile='+989120001001')
    assert admin.is_superuser is True
    assert admin.is_staff is True
    assert admin.is_active is True
    assert admin.status == 'active'
    for group_name in SYSTEM_AUTH_GROUPS:
        assert Group.objects.filter(name=group_name).exists()

    status_after = api_client.get('/api/auth/setup/status/')
    assert status_after.status_code == status.HTTP_200_OK
    assert status_after.data['needs_setup'] is False

    second = api_client.post(
        '/api/auth/setup/',
        _setup_payload(mobile='+989120001002'),
        format='json',
    )
    assert second.status_code == status.HTTP_409_CONFLICT
    assert second.data['error']['code'] == 'setup_already_completed'
    assert User.objects.count() == 1


@pytest.mark.django_db
def test_initial_setup_enforces_optional_setup_token(api_client, settings):
    settings.INITIAL_SETUP_TOKEN = 'one-time-bootstrap-secret'

    status_resp = api_client.get('/api/auth/setup/status/')
    assert status_resp.status_code == status.HTTP_200_OK
    assert status_resp.data['requires_setup_token'] is True

    missing_token = api_client.post('/api/auth/setup/', _setup_payload(), format='json')
    assert missing_token.status_code == status.HTTP_403_FORBIDDEN
    assert missing_token.data['error']['code'] == 'invalid_setup_token'

    wrong_token = api_client.post(
        '/api/auth/setup/',
        _setup_payload(setup_token='wrong-token'),
        format='json',
    )
    assert wrong_token.status_code == status.HTTP_403_FORBIDDEN
    assert wrong_token.data['error']['code'] == 'invalid_setup_token'
    assert not User.objects.exists()

    ok = api_client.post(
        '/api/auth/setup/',
        _setup_payload(setup_token='one-time-bootstrap-secret'),
        format='json',
    )
    assert ok.status_code == status.HTTP_201_CREATED
    assert User.objects.count() == 1


@pytest.mark.django_db
def test_public_registration_respects_allow_public_registration_setting(api_client, user, settings):
    settings.ALLOW_PUBLIC_REGISTRATION = False
    denied = api_client.post(
        '/api/auth/register/',
        _setup_payload(mobile='+989120001010'),
        format='json',
    )
    assert denied.status_code == status.HTTP_403_FORBIDDEN
    assert denied.data['error']['code'] == 'registration_disabled'

    settings.ALLOW_PUBLIC_REGISTRATION = True
    allowed = api_client.post(
        '/api/auth/register/',
        _setup_payload(mobile='+989120001011'),
        format='json',
    )
    assert allowed.status_code == status.HTTP_201_CREATED
    assert allowed.data['user']['roles'] == ['visitor']
    assert allowed.data['user']['is_superuser'] is False


@pytest.mark.django_db
def test_first_admin_can_create_project_add_second_user_and_approve_without_deadlock(
    api_client, project_manager_role, settings
):
    settings.ALLOW_PUBLIC_REGISTRATION = False
    settings.INITIAL_SETUP_TOKEN = ''

    setup_resp = api_client.post('/api/auth/setup/', _setup_payload(mobile='+989120001020'), format='json')
    assert setup_resp.status_code == status.HTTP_201_CREATED
    admin_user = User.objects.get(mobile='+989120001020')

    admin_client = APIClient()
    admin_client.force_authenticate(user=admin_user)

    # Admin creates a project
    created_project = admin_client.post(
        '/api/v1/projects/',
        {
            'project_code': 'BOOT-001',
            'project_name': 'Bootstrap Project',
            'employer': 'Client Co',
            'start_date': '2026-01-01',
            'scope_description': 'Initial scope',
            'contract_amount': '1000000.00',
        },
        format='json',
    )
    assert created_project.status_code == status.HTTP_201_CREATED
    assert created_project.data['has_independent_approver'] is False
    project_id = created_project.data['project_id']

    # Admin creates a second organizational user (no 403 deadlock!)
    second_user_resp = admin_client.post(
        '/api/auth/users/',
        _setup_payload(mobile='+989120001021', first_name='Second', last_name='Approver'),
        format='json',
    )
    assert second_user_resp.status_code == status.HTTP_201_CREATED
    second_user_id = second_user_resp.data['id']
    second_user = User.objects.get(pk=second_user_id)

    # Second user (visitor) cannot create projects on their own
    second_client = APIClient()
    second_client.force_authenticate(user=second_user)
    visitor_create = second_client.post(
        '/api/v1/projects/',
        {
            'project_code': 'VIS-001',
            'project_name': 'Blocked',
            'employer': 'Client',
            'start_date': '2026-01-01',
        },
        format='json',
    )
    assert visitor_create.status_code == status.HTTP_403_FORBIDDEN

    # Admin adds second user to the project with approver role
    pm_role = Role.objects.get(role_name='project_manager')
    added = admin_client.post(
        f'/api/v1/projects/{project_id}/members/',
        {'user_id': second_user_id, 'role_ids': [str(pm_role.id)]},
        format='json',
    )
    assert added.status_code == status.HTTP_201_CREATED

    # Now project reports an independent approver, submits, and second user approves
    detail = admin_client.get(f'/api/v1/projects/{project_id}/')
    assert detail.data['has_independent_approver'] is True

    submitted = admin_client.post(f'/api/v1/projects/{project_id}/submit/')
    assert submitted.status_code == status.HTTP_200_OK
    assert submitted.data['status'] == 'pending_approval'

    approved = second_client.post(f'/api/v1/projects/{project_id}/approve/')
    assert approved.status_code == status.HTTP_200_OK
    assert approved.data['status'] == 'active'


@pytest.mark.django_db(transaction=True)
def test_concurrent_initial_setup_only_allows_one_winner(settings):
    settings.INITIAL_SETUP_TOKEN = ''
    User.objects.all().delete()
    barrier = Barrier(2)

    def attempt(index):
        close_old_connections()
        try:
            client = APIClient()
            barrier.wait(timeout=10)
            resp = client.post(
                '/api/auth/setup/',
                _setup_payload(mobile=f'+98912000109{index}'),
                format='json',
            )
            return resp.status_code
        finally:
            close_old_connections()

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = sorted(executor.map(attempt, range(2)))

    assert results == [status.HTTP_201_CREATED, status.HTTP_409_CONFLICT]
    assert User.objects.count() == 1
