"""Regression tests for same-name activities and report links."""

import pytest

from field_reports.models import DailyReport, DailyReportActivity
from projects.models import Activity
from sub_reports.models import DisciplineSubReport, DisciplineSubReportActivity
from wbs.services import create_wbs_node

pytestmark = pytest.mark.django_db


@pytest.mark.parametrize('kind', ['unit', 'daily'])
def test_report_reference_prevents_delete_even_before_progress(
    kind, auth_client, project, activity, user,
):
    fields = dict(project=project, report_date='2026-12-31', created_by=user)
    row = dict(activity_ref=activity, activity_description=activity.activity_name, shift='shift_1')
    if kind == 'unit':
        report = DisciplineSubReport.objects.create(**fields, unit='electrical')
        link = DisciplineSubReportActivity.objects.create(sub_report=report, row_number=1, **row)
    else:
        report = DailyReport.objects.create(**fields)
        link = DailyReportActivity.objects.create(report=report, **row)

    url = f'/api/v1/projects/{project.pk}/activities/{activity.pk}/'
    assert auth_client.delete(url).status_code == 409
    assert auth_client.get(f'{url}measurement/').status_code == 200
    link.refresh_from_db()
    assert link.activity_ref_id == activity.pk
    link.is_deleted = True
    link.save()
    assert auth_client.delete(url).status_code == 204


def test_duplicate_name_guard_create_move_rename_restore(auth_client, project, activity, wbs):
    url = f'/api/v1/projects/{project.pk}/activities/'
    payload = dict(activity_code='A2', activity_name='  ACTIVITY 1 ', wbs_id=str(wbs.pk))
    assert auth_client.post(url, payload, format='json').status_code == 409
    other, _ = create_wbs_node(project_id=project.pk, wbs_code='2', wbs_name='Other')
    payload['wbs_id'] = str(other.pk)
    created = auth_client.post(url, payload, format='json')
    assert created.status_code == 201
    detail = f"{url}{created.data['activity_id']}/"
    assert auth_client.patch(detail, {'wbs_id': str(wbs.pk)}, format='json').status_code == 409
    assert auth_client.patch(detail, {'wbs_id': str(wbs.pk), 'activity_name': 'B'}, format='json').status_code == 200
    assert auth_client.patch(detail, {'activity_name': activity.activity_name}, format='json').status_code == 409
    assert auth_client.delete(detail).status_code == 204
    assert auth_client.patch(f'{url}{activity.pk}/', {'activity_name': 'B'}, format='json').status_code == 200
    assert auth_client.post(f'{detail}restore/').status_code == 409
    assert not Activity.objects.filter(activity_code='A2', project=project).exists()


def test_legacy_same_name_does_not_block_unrelated_edits(auth_client, activity, project, wbs, user):
    Activity.objects.create(project=project, wbs=wbs, created_by=user, activity_code='A2',
                            activity_name=activity.activity_name)
    url = f'/api/v1/projects/{project.pk}/activities/{activity.pk}/'
    response = auth_client.patch(url, {'description': 'note', 'activity_name': activity.activity_name}, format='json')
    assert response.status_code == 200


def test_report_option_does_not_guess_between_legacy_duplicates(auth_client, project, wbs, activity, user):
    Activity.objects.create(project=project, wbs=wbs, created_by=user, activity_code='A2',
                            activity_name=activity.activity_name)
    report = DisciplineSubReport.objects.create(
        project=project, report_date='2026-12-31', created_by=user, unit='electrical',
    )
    url = f'/api/v1/projects/{project.pk}/units/electrical/daily-reports/{report.pk}/activity-options/'
    response = auth_client.post(url, {'wbs_id': str(wbs.pk), 'activity_name': activity.activity_name}, format='json')
    assert response.status_code == 409, response.data
    assert Activity.objects.filter(project=project).count() == 2
