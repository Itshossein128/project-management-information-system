"""A.2 permission catalog and project boundary."""

import importlib

import pytest
from django.apps import apps as django_apps

from master_data.models import MemberStatus, Permission, ProjectMember, RolePermission
from subcontractors.tests.a2_factory import create_org_units, grant, make_user, member_with_role, subcontractor

migration = importlib.import_module('master_data.migrations.0018_a2_subcontractor_permissions')

BASE = '/api/v1/projects/{project_id}/subcontractors'


@pytest.mark.django_db
def test_catalog_rows_are_idempotent_and_not_auto_granted(project_manager_role):
    before_roles = RolePermission.objects.count()
    migration.add_catalog(django_apps, None)
    migration.add_catalog(django_apps, None)
    migration.keep_catalog(django_apps, None)
    assert Permission.objects.filter(codename='view_subcontractor_evaluations').count() == 1
    assert Permission.objects.filter(codename='export_subcontractors').count() == 1
    assert RolePermission.objects.count() == before_roles
    assert not project_manager_role.role_permissions.filter(
        permission_codename__in=['view_subcontractor_evaluations', 'export_subcontractors']
    ).exists()


@pytest.mark.django_db
def test_read_boundaries(api_client, project, user):
    owner, other = create_org_units(user)
    project.owning_unit = owner
    project.save(update_fields=['owning_unit'])
    row = subcontractor(project, user, 'مرز')
    url = f'{BASE.format(project_id=project.id)}/'
    detail = f'{url}{row.id}/'

    assert api_client.get(url).status_code == 401

    active = make_user('a2-active', '+989120000001')
    member_with_role(project, active, ['view_contracts'])
    api_client.force_authenticate(user=active)
    assert api_client.get(url).status_code == 200
    assert api_client.get(detail).status_code == 200
    assert api_client.get(detail).data['phone'] is None

    inactive = make_user('a2-inactive', '+989120000002')
    member = member_with_role(project, inactive, ['view_contracts'])
    member.status = MemberStatus.INACTIVE
    member.save(update_fields=['status'])
    api_client.force_authenticate(user=inactive)
    assert api_client.get(url).status_code == 403

    denied = make_user('a2-denied', '+989120000003')
    denied_member = member_with_role(project, denied, ['view_contracts'])
    grant(denied_member, 'view_contracts', granted=False)
    api_client.force_authenticate(user=denied)
    assert api_client.get(url).status_code == 403

    stranger = make_user('a2-stranger', '+989120000004')
    api_client.force_authenticate(user=stranger)
    assert api_client.get(url).status_code == 403

    same = make_user('a2-same-admin', '+989120000005', org_unit=owner, admin=True)
    api_client.force_authenticate(user=same)
    allowed = api_client.get(detail)
    assert allowed.status_code == 200
    assert allowed.data['phone'] is None
    assert allowed.data['financial_summary'] is None
    assert api_client.post(url, {'company_name': 'نه'}, format='json').status_code == 403

    other_admin = make_user('a2-other-admin', '+989120000006', org_unit=other, admin=True)
    api_client.force_authenticate(user=other_admin)
    assert api_client.get(url).status_code == 403

    unknown = make_user('a2-unknown-admin', '+989120000007', admin=True)
    api_client.force_authenticate(user=unknown)
    assert api_client.get(detail).status_code == 403


@pytest.mark.django_db
def test_other_project_record_is_hidden(api_client, project, user):
    outsider = make_user('a2-outsider', '+989120000008')
    other = make_user('a2-owner-b', '+989120000009')
    from subcontractors.tests.a2_factory import make_project

    project_b = make_project(other, 'PRJ-B', 'Project B')
    hidden = subcontractor(project_b, other, 'پنهان')
    reader = make_user('a2-reader', '+989120000010')
    member_with_role(project, reader, ['view_contracts'])
    api_client.force_authenticate(user=reader)
    response = api_client.get(f'{BASE.format(project_id=project.id)}/{hidden.id}/')
    assert response.status_code == 404
    assert ProjectMember.objects.filter(project=project, user=reader, status=MemberStatus.ACTIVE).exists()
