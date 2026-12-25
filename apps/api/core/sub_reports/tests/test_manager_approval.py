"""Project managers may approve their own daily reports within their project."""
from datetime import date

import pytest

from field_reports.models import DailyReport, DailyReportCorrectionRequest, ReportStatus
from master_data.models import (
    MemberStatus, ProjectMember, ProjectMemberPermissionOverride, ProjectMemberRole, Role,
)
from sub_reports.models import (
    DisciplineSubReport, SubReportStatus, UnitReportEventType, UnitReportStatusEvent,
)
from sub_reports.tests.test_unit_report_workflow import submit_report

pytestmark = pytest.mark.django_db


def test_manager_can_prepare_submit_and_approve_unit_report(auth_client, project, user):
    base = f'/api/v1/projects/{project.pk}/units/buildings/daily-reports/'
    created = auth_client.post(base + 'open/', {'report_date': '2026-10-20'}, format='json')
    assert created.status_code == 201
    rid = created.data['id']
    submitted = submit_report(auth_client, base, rid)
    assert submitted.data['capabilities']['can_approve'] is True
    assert auth_client.get(f'{base}{rid}/').data['capabilities']['can_approve'] is True
    result = auth_client.post(f'{base}{rid}/approve/')
    assert result.status_code == 200, result.data
    assert result.data['capabilities']['can_approve'] is False
    report = DisciplineSubReport.objects.get(pk=rid)
    assert report.status == SubReportStatus.APPROVED
    assert report.created_by_id == report.submitted_by_id == report.approved_by_id == user.pk
    assert report.approved_at
    assert UnitReportStatusEvent.objects.filter(
        report_version=report, actor=user, event_type=UnitReportEventType.APPROVED,
    ).count() == 1
    assert auth_client.post(f'{base}{rid}/approve/').status_code == 400


@pytest.mark.parametrize('state', [ReportStatus.SUBMITTED, ReportStatus.UNDER_REVIEW])
def test_manager_can_approve_own_daily_report(auth_client, project, user, state):
    report = DailyReport.objects.create(
        project=project, report_date=date(2026, 10, 20), status=state,
        created_by=user, prepared_by=user, submitted_by=user, updated_by=user,
    )
    response = auth_client.post(f'/api/v1/projects/{project.pk}/daily-reports/{report.pk}/approve/')
    assert response.status_code == 200, response.data
    report.refresh_from_db()
    assert report.status == ReportStatus.APPROVED
    assert report.approved_by_id == user.pk
    assert report.approved_at


@pytest.mark.parametrize('case', ['deny', 'suspended', 'local_role', 'other_project'])
def test_manager_exception_is_bound_to_effective_project_access(
    auth_client, project, user, project_manager_role, case,
):
    from projects.services import create_project_with_creator

    member = ProjectMember.objects.get(project=project, user=user)
    if case == 'deny':
        ProjectMemberPermissionOverride.objects.create(
            member=member, permission_codename='approve_reports', is_granted=False,
        )
    elif case == 'suspended':
        member.status = MemberStatus.SUSPENDED
        member.save(update_fields=['status'])
    else:
        member.member_roles.filter(role=project_manager_role).delete()
        if case == 'other_project':
            create_project_with_creator(
                creator=user, project_code='PM-OTHER', project_name='Other', employer='Test',
                start_date='2026-01-01',
            )
        else:
            local_role = Role.objects.create(project=project, role_name='project_manager')
            ProjectMemberRole.objects.create(member=member, role=local_role)
        for permission in ('view_project', 'view_reports', 'approve_reports'):
            ProjectMemberPermissionOverride.objects.create(
                member=member, permission_codename=permission, is_granted=True,
            )

    unit = DisciplineSubReport.objects.create(
        project=project, report_date=date(2026, 10, 20), unit='buildings', discipline='civil',
        status=SubReportStatus.SUBMITTED, created_by=user, submitted_by=user,
    )
    daily = DailyReport.objects.create(
        project=project, report_date=unit.report_date, status=ReportStatus.SUBMITTED,
        created_by=user, prepared_by=user, submitted_by=user,
    )
    base = f'/api/v1/projects/{project.pk}'
    unit_url = f'{base}/units/buildings/daily-reports/{unit.pk}/'
    if case != 'suspended':
        assert auth_client.get(unit_url).data['capabilities']['can_approve'] is False
    expected = 403 if case in ('deny', 'suspended') else 400
    for url, report in [(unit_url, unit), (f'{base}/daily-reports/{daily.pk}/', daily)]:
        response = auth_client.post(url + 'approve/')
        assert response.status_code == expected, response.data
        report.refresh_from_db()
        assert report.status == 'submitted'
        assert report.approved_by_id is None


def test_manager_cannot_approve_a_correction_they_requested(auth_client, project, user):
    source = DailyReport.objects.create(
        project=project, report_date=date(2026, 10, 20), created_by=user,
        status=ReportStatus.APPROVED, is_current=False,
    )
    result = DailyReport.objects.create(
        project=project, report_date=source.report_date, created_by=user, submitted_by=user,
        status=ReportStatus.SUBMITTED, supersedes=source, version_number=2,
    )
    DailyReportCorrectionRequest.objects.create(
        project=project, source_report=source, result_report=result,
        requested_by=user, created_by=user, reason='Correct original quantity',
    )
    response = auth_client.post(f'/api/v1/projects/{project.pk}/daily-reports/{result.pk}/approve/')
    assert response.status_code == 400
    assert response.data['error']['code'] == 'sod_self_approval_forbidden'
