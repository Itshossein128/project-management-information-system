"""Per-unit specialty report & department activity record isolation tests."""

import uuid
from datetime import date

import pytest
from django.contrib.auth import get_user_model
from rest_framework import status
from rest_framework.test import APIClient

from master_data.models import (
    MemberStatus,
    ProjectMember,
    ProjectMemberPermissionOverride,
    ProjectMemberRole,
    Role,
)
from projects.models import Stakeholder, StakeholderStatus

User = get_user_model()


def _client(user):
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _make_unit_member(project, username, mobile, role_name):
    user = User.objects.create_user(
        username=username,
        mobile=mobile,
        full_name=username,
        password='Strong-Unit-Pass-123!',
    )
    member = ProjectMember.objects.create(
        project=project,
        user=user,
        status=MemberStatus.ACTIVE,
    )
    role = Role.objects.get(role_name=role_name, project__isnull=True)
    ProjectMemberRole.objects.create(member=member, role=role)
    return user, member


@pytest.mark.django_db
def test_unit_reporter_is_isolated_to_assigned_unit_for_reports_and_activities(project):
    buildings_user, _ = _make_unit_member(
        project, 'u-buildings', '+989171013571', 'buildings_reporter'
    )
    mechanical_user, _ = _make_unit_member(
        project, 'u-mechanical', '+989177589781', 'mechanical_reporter'
    )
    electrical_user, _ = _make_unit_member(
        project, 'u-electrical', '+989177170232', 'electrical_reporter'
    )

    b_client = _client(buildings_user)
    m_client = _client(mechanical_user)
    e_client = _client(electrical_user)
    report_date = date(2026, 6, 10).isoformat()

    # Buildings reporter can open, view, add section, export, and submit ONLY buildings
    opened = b_client.post(
        f'/api/v1/projects/{project.id}/units/buildings/daily-reports/open/',
        {'report_date': report_date},
        format='json',
    )
    assert opened.status_code in (status.HTTP_200_OK, status.HTTP_201_CREATED)
    b_report_id = opened.data['id']

    assert b_client.get(
        f'/api/v1/projects/{project.id}/units/buildings/daily-reports/current/?date={report_date}'
    ).status_code == status.HTTP_200_OK
    assert b_client.get(
        f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{b_report_id}/excel/'
    ).status_code == status.HTTP_200_OK

    # Buildings reporter CANNOT open/view/export other units
    for forbidden_unit in ('mechanical', 'electrical', 'machinery', 'warehouse', 'security'):
        assert b_client.post(
            f'/api/v1/projects/{project.id}/units/{forbidden_unit}/daily-reports/open/',
            {'report_date': report_date},
            format='json',
        ).status_code == status.HTTP_403_FORBIDDEN
        assert b_client.get(
            f'/api/v1/projects/{project.id}/units/{forbidden_unit}/daily-reports/current/?date={report_date}'
        ).status_code == status.HTTP_403_FORBIDDEN

    # Mechanical & Electrical reporters CANNOT access buildings report
    for other_client in (m_client, e_client):
        assert other_client.get(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{b_report_id}/'
        ).status_code == status.HTTP_403_FORBIDDEN
        assert other_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{b_report_id}/submit/'
        ).status_code == status.HTTP_403_FORBIDDEN
        assert other_client.get(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{b_report_id}/excel/'
        ).status_code == status.HTTP_403_FORBIDDEN

    # Mechanical reporter can open mechanical, Electrical reporter can open electrical
    assert m_client.post(
        f'/api/v1/projects/{project.id}/units/mechanical/daily-reports/open/',
        {'report_date': report_date},
        format='json',
    ).status_code in (status.HTTP_200_OK, status.HTTP_201_CREATED)
    assert e_client.post(
        f'/api/v1/projects/{project.id}/units/electrical/daily-reports/open/',
        {'report_date': report_date},
        format='json',
    ).status_code in (status.HTTP_200_OK, status.HTTP_201_CREATED)

    # Department activity records respect per-unit isolation
    contractor = Stakeholder.objects.create(
        project=project,
        name='Contractor A',
        role='contractor',
        status=StakeholderStatus.ACTIVE,
        created_by=buildings_user,
    )
    created_b_row = b_client.post(
        f'/api/v1/projects/{project.id}/department-activity-records/',
        {
            'department': 'buildings',
            'date': report_date,
            'location': 'Block A',
            'activity_description': 'Brickwork',
            'contractor_ref': str(contractor.id),
            'unit': 'm2',
            'executed_quantity': '12.5',
        },
        format='json',
    )
    assert created_b_row.status_code == status.HTTP_201_CREATED, created_b_row.data

    denied_m_row = b_client.post(
        f'/api/v1/projects/{project.id}/department-activity-records/',
        {
            'department': 'mechanical',
            'date': report_date,
            'location': 'Block A',
            'activity_description': 'Piping',
            'contractor_ref': str(contractor.id),
            'unit': 'm',
            'executed_quantity': '5',
        },
        format='json',
    )
    assert denied_m_row.status_code == status.HTTP_403_FORBIDDEN
    assert m_client.get(
        f'/api/v1/projects/{project.id}/department-activity-records/?department=buildings'
    ).status_code == status.HTTP_403_FORBIDDEN
    assert m_client.get(
        f'/api/v1/projects/{project.id}/department-activity-records/'
    ).data['count'] == 0

    # Unit-only reporter cannot open consolidated daily reports list
    assert b_client.get(
        f'/api/v1/projects/{project.id}/daily-reports/'
    ).status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_explicit_unit_deny_override_blocks_global_report_editor(project):
    editor = User.objects.create_user(
        username='global-editor-denied-mech',
        mobile='+989171019999',
        password='Strong-Unit-Pass-123!',
    )
    member = ProjectMember.objects.create(
        project=project,
        user=editor,
        status=MemberStatus.ACTIVE,
    )
    ProjectMemberPermissionOverride.objects.create(
        member=member, permission_codename='view_reports', is_granted=True
    )
    ProjectMemberPermissionOverride.objects.create(
        member=member, permission_codename='edit_reports', is_granted=True
    )
    ProjectMemberPermissionOverride.objects.create(
        member=member, permission_codename='edit_unit_mechanical', is_granted=False
    )

    client = _client(editor)
    report_date = date(2026, 6, 11).isoformat()
    assert client.post(
        f'/api/v1/projects/{project.id}/units/buildings/daily-reports/open/',
        {'report_date': report_date},
        format='json',
    ).status_code in (status.HTTP_200_OK, status.HTTP_201_CREATED)
    assert client.post(
        f'/api/v1/projects/{project.id}/units/mechanical/daily-reports/open/',
        {'report_date': report_date},
        format='json',
    ).status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_offline_sync_v2_enforces_unit_scoped_edit_permission(project, settings):
    settings.V2_OFFLINE_SYNC_ENABLED = True
    buildings_user, _ = _make_unit_member(
        project, 'u-sync-buildings', '+989171018888', 'buildings_reporter'
    )
    client = _client(buildings_user)
    report_date = date(2026, 6, 12).isoformat()

    opened = client.post(
        f'/api/v1/projects/{project.id}/units/buildings/daily-reports/open/',
        {'report_date': report_date},
        format='json',
    )
    assert opened.status_code in (status.HTTP_200_OK, status.HTTP_201_CREATED)

    # Attempt offline mutation against mechanical unit -> must be rejected
    resp = client.post(
        f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/',
        {
            'contract_version': 2,
            'operations': [
                {
                    'operation_id': str(uuid.uuid4()),
                    'scope': {
                        'kind': 'unit',
                        'unit': 'mechanical',
                        'report_date': report_date,
                        'report_id': None,
                    },
                    'action': 'patch',
                    'target': {'kind': 'header'},
                    'payload': {'general_notes': 'Unauthorized'},
                }
            ],
        },
        format='json',
    )
    assert resp.status_code in (status.HTTP_200_OK, status.HTTP_403_FORBIDDEN)
    if resp.status_code == status.HTTP_200_OK:
        assert resp.data['synced_ids'] == []
        assert resp.data['results'][0]['outcome'] != 'success'


@pytest.mark.django_db
def test_execution_unit_reporters_get_edit_capabilities_and_full_buildings_parity(project):
    from projects.models import Activity, ExecutionLocation, ExecutionLocationType, WBS

    root_wbs = WBS.add_root(project=project, wbs_code='1', wbs_name='فاز ۱')
    admin_user, _ = _make_unit_member(
        project, 'u-parity-bld', '+989171019001', 'buildings_reporter'
    )
    elec_user, _ = _make_unit_member(
        project, 'u-parity-elec', '+989171019002', 'electrical_reporter'
    )
    mech_user, _ = _make_unit_member(
        project, 'u-parity-mech', '+989171019003', 'mechanical_reporter'
    )
    act = Activity.objects.create(
        project=project,
        wbs=root_wbs,
        activity_code='ACT-PAR-1',
        activity_name='اجرای لوله و کابل',
        status='in_progress',
        created_by=admin_user,
    )
    loc = ExecutionLocation.objects.create(
        project=project,
        code='BLK-1',
        name='بلوک ۱',
        location_type=ExecutionLocationType.BLOCK,
        created_by=admin_user,
    )
    report_date = date(2026, 6, 15).isoformat()

    for unit_slug, user_obj in (
        ('buildings', admin_user),
        ('electrical', elec_user),
        ('mechanical', mech_user),
    ):
        client = _client(user_obj)
        opened = client.post(
            f'/api/v1/projects/{project.id}/units/{unit_slug}/daily-reports/open/',
            {'report_date': report_date},
            format='json',
        )
        assert opened.status_code in (status.HTTP_200_OK, status.HTTP_201_CREATED), opened.data
        assert opened.data['capabilities']['can_edit'] is True
        assert opened.data['capabilities']['can_submit'] is True
        assert opened.data['capabilities']['can_delete'] is True
        assert opened.data['capabilities']['can_view_history'] is True
        assert opened.data['capabilities']['can_approve'] is False
        report_id = opened.data['id']

        # Create activity row with execution_location_ref + location_detail (and no approved measurement)
        created_act = client.post(
            f'/api/v1/projects/{project.id}/units/{unit_slug}/daily-reports/{report_id}/activities/',
            {
                'shift': 'shift_1',
                'activity_ref': str(act.id),
                'activity_description': f'فعالیت {unit_slug}',
                'execution_location_ref': str(loc.id),
                'location_detail': 'طبقه ۲ واحد ۳',
                'quantity': '5',
                'unit': 'm',
            },
            format='json',
        )
        assert created_act.status_code == status.HTTP_201_CREATED, created_act.data
        assert created_act.data[0]['execution_location_ref'] == str(loc.id)
        assert created_act.data[0]['location_detail'] == 'طبقه ۲ واحد ۳'
        assert created_act.data[0]['measurement_readiness_status'] == 'pending_measurement_approval'

        # Update header notes
        patched = client.patch(
            f'/api/v1/projects/{project.id}/units/{unit_slug}/daily-reports/{report_id}/',
            {'notes': f'یادداشت {unit_slug}'},
            format='json',
        )
        assert patched.status_code == status.HTTP_200_OK, patched.data
        assert patched.data['notes'] == f'یادداشت {unit_slug}'

        # Submit report
        submitted = client.post(
            f'/api/v1/projects/{project.id}/units/{unit_slug}/daily-reports/{report_id}/submit/',
            {},
            format='json',
        )
        assert submitted.status_code == status.HTTP_200_OK, submitted.data
        assert submitted.data['status'] == 'submitted'


@pytest.mark.django_db
def test_unit_reporter_is_blocked_from_planning_commercial_and_settings_but_reads_form_lookups(project):
    elec_user, _ = _make_unit_member(
        project, 'u-lp-elec', '+989171019099', 'electrical_reporter'
    )
    client = _client(elec_user)

    # Planning & Commercial APIs must return 403 Forbidden
    assert client.get(f'/api/v1/projects/{project.id}/wbs/').status_code == status.HTTP_403_FORBIDDEN
    assert client.get(f'/api/v1/projects/{project.id}/gantt/').status_code == status.HTTP_403_FORBIDDEN
    assert client.get(f'/api/v1/projects/{project.id}/schedule-status/').status_code == status.HTTP_403_FORBIDDEN
    assert client.get(f'/api/v1/projects/{project.id}/decisions/').status_code == status.HTTP_403_FORBIDDEN
    assert client.get(f'/api/v1/projects/{project.id}/contracts/').status_code == status.HTTP_403_FORBIDDEN
    assert client.get(f'/api/v1/projects/{project.id}/requisitions/').status_code == status.HTTP_403_FORBIDDEN
    assert client.patch(f'/api/v1/projects/{project.id}/', {'project_name': 'Hacked'}, format='json').status_code == status.HTTP_403_FORBIDDEN

    # Read-only form dropdown lookups needed for daily unit report entry still return 200
    assert client.get(f'/api/v1/projects/{project.id}/wbs/flat/').status_code == status.HTTP_200_OK
    assert client.get(f'/api/v1/projects/{project.id}/activities/').status_code == status.HTTP_200_OK
    assert client.get(f'/api/v1/projects/{project.id}/execution-locations/?active_only=true').status_code == status.HTTP_200_OK
    assert client.get(f'/api/v1/projects/{project.id}/reporting-configuration/?date=2026-06-15').status_code == status.HTTP_200_OK
