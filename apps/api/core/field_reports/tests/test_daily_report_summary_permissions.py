import pytest
from django.contrib.auth.models import Group
from rest_framework import status

from field_reports.models import DailyReport, ReportStatus
from field_reports.services.daily_report_aggregation import ensure_daily_report_summary
from field_reports.tests.daily_report_summary_helpers import (
    SUMMARY_DATE,
    add_activity,
    make_sub_report,
)
from master_data.models import (
    MemberStatus, OrganizationUnit, ProjectMember, ProjectMemberRole, Role, RolePermission,
)
from projects.models import Project
from storage.models import StoredFile, StoredFileSource
from storage.services import user_may_download_stored_file
from sub_reports.models import SubReportStatus


@pytest.fixture
def viewer_member(project, other_user):
    role = Role.objects.create(role_name='summary_viewer_only', description='Summary viewer')
    RolePermission.objects.create(role=role, permission_codename='view_project')
    RolePermission.objects.create(role=role, permission_codename='view_reports')
    member = ProjectMember.objects.create(
        project=project, user=other_user, status=MemberStatus.ACTIVE,
    )
    ProjectMemberRole.objects.create(member=member, role=role)
    return member


@pytest.mark.django_db
@pytest.mark.parametrize('format,signature', [('excel', b'PK'), ('pdf', b'%PDF')])
def test_daily_export_exact_version_and_scope(api_client, project, user, other_user, viewer_member, format, signature):
    history = DailyReport.objects.create(
        project=project, created_by=user, report_date='2026-08-18',
        status=ReportStatus.APPROVED, is_current=False,
    )
    draft = DailyReport.objects.create(
        project=project, created_by=user, report_date=history.report_date,
        lineage_id=history.lineage_id, version_number=2, supersedes=history,
    )
    deleted = DailyReport.all_objects.create(
        project=project, created_by=user, report_date='2026-08-19', is_deleted=True,
    )
    foreign = Project.objects.create(project_code='B03-FOREIGN', project_name='Foreign project')
    foreign_report = DailyReport.objects.create(project=foreign, created_by=user, report_date=history.report_date)

    def url(report, target=project):
        return f'/api/v1/projects/{target.pk}/daily-reports/{report.pk}/{format}/'

    assert api_client.get(url(history)).status_code == 401
    api_client.force_authenticate(user=other_user)
    before = list(DailyReport.all_objects.order_by('pk').values())
    for report in (history, draft):
        response = api_client.get(url(report))
        assert response.status_code == 200
        assert response.content.startswith(signature)
    assert api_client.get(url(deleted)).status_code == 404
    assert api_client.get(url(foreign_report)).status_code == 404
    assert api_client.get(url(foreign_report, foreign)).status_code == 403
    assert list(DailyReport.all_objects.order_by('pk').values()) == before
    RolePermission.objects.filter(
        role_id__in=viewer_member.member_roles.values('role_id'), permission_codename='view_reports',
    ).delete()
    assert api_client.get(url(history)).status_code == 403


@pytest.mark.django_db
@pytest.mark.parametrize('format', ['excel', 'pdf'])
def test_daily_export_observation_requires_verified_scope(api_client, project, user, other_user, format):
    report = DailyReport.objects.create(project=project, created_by=user, report_date='2026-08-18')
    file = StoredFile.objects.create(
        project=project, uploaded_by=user, filename='confidential.png', s3_key='synthetic',
        source=StoredFileSource.REPORTS, confirmed=True,
    )
    file.restricted_allowlist.add(user)
    unit = OrganizationUnit.objects.create(code='B03-DAILY', name='B03 daily organization unit')
    other_unit = OrganizationUnit.objects.create(code='B03-OTHER', name='Other organization unit')
    project.owning_unit = unit
    project.save(update_fields=['owning_unit'])

    url = f'/api/v1/projects/{project.pk}/daily-reports/{report.pk}/{format}/'
    api_client.force_authenticate(user=other_user)
    other_user.groups.add(Group.objects.get_or_create(name='admin')[0])
    assert api_client.get(url).status_code == 403
    other_user.org_unit = other_unit
    other_user.save(update_fields=['org_unit'])
    assert api_client.get(url).status_code == 403
    other_user.org_unit = unit
    other_user.save(update_fields=['org_unit'])
    response = api_client.get(url)
    assert response.status_code == 200
    assert not user_may_download_stored_file(other_user, file)
    other_user.groups.clear()
    other_user.groups.add(Group.objects.get_or_create(name='hr')[0])
    assert api_client.get(url).status_code == 403


@pytest.mark.django_db
def test_view_reports_without_edit_can_get_by_date_existing_but_cannot_post(
    api_client, project, user, other_user, viewer_member,
):
    sr = make_sub_report(project, user, status=SubReportStatus.SUBMITTED)
    add_activity(sr)
    ensure_daily_report_summary(project.id, SUMMARY_DATE, user=user)

    api_client.force_authenticate(user=other_user)
    by_date = f'/api/v1/projects/{project.id}/daily-reports/by-date/'

    # GET existing returns 200
    assert api_client.get(by_date, {'date': SUMMARY_DATE.isoformat()}).status_code == status.HTTP_200_OK

    # POST returns 403 Forbidden because user lacks edit_reports
    post_res = api_client.post(by_date, {'date': SUMMARY_DATE.isoformat()}, format='json')
    assert post_res.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_view_reports_without_edit_gets_404_on_missing_date_and_cannot_post(
    api_client, project, other_user, viewer_member,
):
    api_client.force_authenticate(user=other_user)
    by_date = f'/api/v1/projects/{project.id}/daily-reports/by-date/'
    initial_count = DailyReport.objects.filter(project=project).count()

    res = api_client.get(by_date, {'date': '2026-08-01'})
    assert res.status_code == status.HTTP_404_NOT_FOUND
    assert DailyReport.objects.filter(project=project).count() == initial_count

    head_res = api_client.head(f'{by_date}?date=2026-08-01')
    assert head_res.status_code == status.HTTP_404_NOT_FOUND
    assert DailyReport.objects.filter(project=project).count() == initial_count

    # POST returns 403 and creates no records.
    post_res = api_client.post(by_date, {'date': '2026-08-01'}, format='json')
    assert post_res.status_code == status.HTTP_403_FORBIDDEN
    assert DailyReport.objects.filter(project=project).count() == initial_count


@pytest.mark.django_db
def test_editor_can_post_by_date_and_ensures_single_summary(
    auth_client, project, user,
):
    by_date = f'/api/v1/projects/{project.id}/daily-reports/by-date/'
    post_res_1 = auth_client.post(by_date, {'date': '2026-08-15'}, format='json')
    assert post_res_1.status_code in (status.HTTP_200_OK, status.HTTP_201_CREATED)

    # Calling post again for the same date returns the same report, exactly 1 row
    post_res_2 = auth_client.post(by_date, {'date': '2026-08-15'}, format='json')
    assert post_res_2.status_code in (status.HTTP_200_OK, status.HTTP_201_CREATED)
    assert DailyReport.objects.filter(project=project, report_date='2026-08-15', is_deleted=False).count() == 1


@pytest.mark.django_db
def test_viewer_cannot_cancel_correction_request(
    api_client, project, user, other_user, viewer_member,
):
    source = DailyReport.objects.create(
        project=project,
        report_date='2026-08-20',
        status=ReportStatus.APPROVED,
        is_current=True,
        created_by=user,
        updated_by=user,
    )
    api_client.force_authenticate(user=user)
    opened = api_client.post(
        f'/api/v1/projects/{project.id}/daily-reports/{source.id}/correction-requests/',
        {'reason': 'اصلاح برای آزمایش مجوز لغو'},
        format='json',
    )
    assert opened.status_code == status.HTTP_201_CREATED

    api_client.force_authenticate(user=other_user)
    denied = api_client.post(
        f'/api/v1/projects/{project.id}/correction-requests/{opened.data["id"]}/cancel/',
        format='json',
    )
    assert denied.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_cancel_correction_rejects_foreign_project_scope(
    api_client, project, user, db,
):
    from projects.models import Project

    other = Project.objects.create(
        project_code='PRJ-LIFECYCLE-OTHER',
        project_name='Other lifecycle project',
        employer='Employer Co',
    )
    source = DailyReport.objects.create(
        project=project,
        report_date='2026-08-21',
        status=ReportStatus.APPROVED,
        is_current=True,
        created_by=user,
        updated_by=user,
    )
    api_client.force_authenticate(user=user)
    opened = api_client.post(
        f'/api/v1/projects/{project.id}/daily-reports/{source.id}/correction-requests/',
        {'reason': 'اصلاح برای آزمایش دامنه پروژه'},
        format='json',
    )
    assert opened.status_code == status.HTTP_201_CREATED

    missing = api_client.post(
        f'/api/v1/projects/{other.id}/correction-requests/{opened.data["id"]}/cancel/',
        format='json',
    )
    assert missing.status_code == status.HTTP_403_FORBIDDEN


@pytest.mark.django_db
def test_viewer_and_non_member_cannot_open_correction_request(
    api_client, project, user, other_user, viewer_member,
):
    source = DailyReport.objects.create(
        project=project,
        report_date='2026-08-22',
        status=ReportStatus.APPROVED,
        is_current=True,
        created_by=user,
        updated_by=user,
    )
    from field_reports.models import DailyReportCorrectionRequest
    initial_corr_count = DailyReportCorrectionRequest.objects.filter(project=project).count()

    # 1. Viewer attempt
    api_client.force_authenticate(user=other_user)
    viewer_res = api_client.post(
        f'/api/v1/projects/{project.id}/daily-reports/{source.id}/correction-requests/',
        {'reason': 'تلاش ناظر برای باز کردن اصلاح'},
        format='json',
    )
    assert viewer_res.status_code == status.HTTP_403_FORBIDDEN

    # 2. Non-member attempt
    from django.contrib.auth import get_user_model
    User = get_user_model()
    unaffiliated = User.objects.create_user(
        username='unaffiliated_user',
        mobile='+989129999999',
        password='testpass123',
        is_active=True,
    )
    api_client.force_authenticate(user=unaffiliated)
    non_member_res = api_client.post(
        f'/api/v1/projects/{project.id}/daily-reports/{source.id}/correction-requests/',
        {'reason': 'تلاش کاربر غیرعضو برای باز کردن اصلاح'},
        format='json',
    )
    assert non_member_res.status_code == status.HTTP_403_FORBIDDEN

    # Verify zero mutations
    assert DailyReportCorrectionRequest.objects.filter(project=project).count() == initial_corr_count
    source.refresh_from_db()
    assert source.is_current is True


@pytest.mark.django_db
def test_dual_project_member_idor_isolation_for_initiation_and_cancellation(
    api_client, project, user, db,
):
    """Even a user with edit_reports on both projects cannot access resources across project URLs."""
    from projects.models import Project
    from master_data.models import ProjectMember, ProjectMemberRole, Role, RolePermission, MemberStatus
    from field_reports.models import DailyReportCorrectionRequest, CorrectionRequestStatus

    project_b = Project.objects.create(
        project_code='PRJ-IDOR-B',
        project_name='Project B for IDOR Test',
        employer='Employer B',
    )
    # Grant user edit_reports in both projects
    role_editor = Role.objects.create(role_name='editor_role_idor', description='Editor')
    RolePermission.objects.create(role=role_editor, permission_codename='view_project')
    RolePermission.objects.create(role=role_editor, permission_codename='view_reports')
    RolePermission.objects.create(role=role_editor, permission_codename='edit_reports')

    member_b = ProjectMember.objects.create(
        project=project_b, user=user, status=MemberStatus.ACTIVE,
    )
    ProjectMemberRole.objects.create(member=member_b, role=role_editor)

    # Approved report in Project B
    report_b = DailyReport.objects.create(
        project=project_b,
        report_date='2026-08-23',
        status=ReportStatus.APPROVED,
        is_current=True,
        created_by=user,
        updated_by=user,
    )

    api_client.force_authenticate(user=user)

    # 1. IDOR initiation: Try opening correction for report_b using project A URL
    idor_open = api_client.post(
        f'/api/v1/projects/{project.id}/daily-reports/{report_b.id}/correction-requests/',
        {'reason': 'تلاش باز کردن اصلاح با شناسه گزارش پروژه دیگر'},
        format='json',
    )
    assert idor_open.status_code == status.HTTP_404_NOT_FOUND
    assert DailyReportCorrectionRequest.objects.filter(source_report=report_b).count() == 0

    # Open legitimate correction in Project B
    legit_open = api_client.post(
        f'/api/v1/projects/{project_b.id}/daily-reports/{report_b.id}/correction-requests/',
        {'reason': 'درخواست اصلاح معتبر در پروژه ب'},
        format='json',
    )
    assert legit_open.status_code == status.HTTP_201_CREATED
    corr_b_id = legit_open.data['id']

    # 2. IDOR cancellation: Try cancelling Project B correction using Project A URL (canonical)
    idor_cancel = api_client.post(
        f'/api/v1/projects/{project.id}/correction-requests/{corr_b_id}/cancel/',
        format='json',
    )
    assert idor_cancel.status_code in (status.HTTP_404_NOT_FOUND, status.HTTP_403_FORBIDDEN)

    # 3. IDOR cancellation: Try cancelling Project B correction using Project A URL (alias)
    idor_cancel_alias = api_client.post(
        f'/api/v1/projects/{project.id}/daily-reports/correction-requests/{corr_b_id}/cancel/',
        format='json',
    )
    assert idor_cancel_alias.status_code in (status.HTTP_404_NOT_FOUND, status.HTTP_403_FORBIDDEN)

    # Verify zero mutations on Project B correction and report
    corr_b = DailyReportCorrectionRequest.objects.get(pk=corr_b_id)
    assert corr_b.status == CorrectionRequestStatus.SUBMITTED
    report_b.refresh_from_db()
    assert report_b.is_current is False
    result_b = DailyReport.objects.get(pk=legit_open.data['result_report_id'])
    assert result_b.is_current is True
    assert not result_b.is_deleted
