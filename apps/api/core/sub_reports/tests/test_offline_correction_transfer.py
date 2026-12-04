"""Official correction transfer stays idempotent (feature 037, T056)."""
from uuid import uuid4

import pytest
from rest_framework.test import APIClient

from sub_reports.models import DisciplineSubReport, SubReportStatus

pytestmark = pytest.mark.django_db


@pytest.fixture(autouse=True)
def enable_v2_sync(settings):
    settings.V2_OFFLINE_SYNC_ENABLED = True


def transfer(report, reason='fix the approved day'):
    return {
        'operation_id': str(uuid4()), 'local_report_id': str(uuid4()),
        'scope': {'kind': 'unit', 'unit': 'buildings', 'report_date': str(report.report_date), 'report_id': str(report.id)},
        'action': 'correct_transfer', 'target': {'kind': 'header'}, 'base_revision': None, 'depends_on': [],
        'payload': {'reason': reason},
    }


def test_correction_transfer_replays_without_a_second_version(project, user, other_user):
    client = APIClient()
    client.force_authenticate(user)
    approved = DisciplineSubReport.objects.create(
        project=project, unit='buildings', discipline='civil', report_date='2026-10-25',
        status=SubReportStatus.APPROVED, is_current=True, created_by=user, form_code='APPROVED',
        lineage_id=uuid4(), version_number=1,
    )
    direct = transfer(approved)
    direct['action'] = 'update'
    direct['payload'] = {'form_code': 'PATCHED'}
    blocked = client.post(
        f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/',
        {'contract_version': 2, 'operations': [direct]}, format='json',
    )
    assert blocked.data['results'][0]['error']['code'] == 'conflict_report_approved'
    approved.refresh_from_db()
    assert approved.form_code == 'APPROVED'
    assert approved.is_current is True

    operation = transfer(approved)
    first = client.post(
        f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/',
        {'contract_version': 2, 'operations': [operation]}, format='json',
    )
    assert first.status_code == 200, first.content
    assert first.data['results'][0]['outcome'] == 'success', first.content
    destination = first.data['results'][0]['target']['report_id']
    assert destination != str(approved.id)
    assert first.data['results'][0]['target']['supersedes'] == str(approved.id)
    replay = client.post(
        f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/',
        {'contract_version': 2, 'operations': [operation]}, format='json',
    )
    assert replay.data['results'][0]['target']['report_id'] == destination
    assert DisciplineSubReport.objects.filter(lineage_id=approved.lineage_id).count() == 2

    other = APIClient()
    other.force_authenticate(other_user)
    denied = other.post(
        f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/',
        {'contract_version': 2, 'operations': [transfer(approved, 'denied')]}, format='json',
    )
    assert denied.status_code == 403
    assert DisciplineSubReport.objects.filter(lineage_id=approved.lineage_id).count() == 2


def test_general_notes_retry_and_selected_transfer_are_persisted(project, user):
    client = APIClient()
    client.force_authenticate(user)
    report = DisciplineSubReport.objects.create(
        project=project, unit='buildings', discipline='civil', report_date='2026-10-25',
        status=SubReportStatus.DRAFT, is_current=True, created_by=user, lineage_id=uuid4(),
        sub_discipline='structure',
    )

    def sync(operation):
        response = client.post(
            f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/',
            {'contract_version': 2, 'operations': [operation]}, format='json',
        )
        assert response.status_code == 200
        return response.data['results'][0]

    edit = transfer(report)
    edit['action'] = 'update'
    edit['payload'] = {'notes': 'یادداشت اولیه'}
    original = sync(edit)
    assert original['outcome'] == 'success'
    report.refresh_from_db()
    assert report.general_notes == 'یادداشت اولیه'
    revision = report.sync_revision
    assert sync(edit) == original
    report.refresh_from_db()
    assert report.sync_revision == revision

    report.status = SubReportStatus.APPROVED
    report.save()
    pending = transfer(report)
    pending['action'] = 'update'
    pending['payload'] = {'notes': 'یادداشت اصلاحی'}
    assert sync(pending)['error']['code'] == 'conflict_report_approved'

    correction = transfer(report)
    correction['local_report_id'] = pending['local_report_id']
    correction['payload']['source_operation'] = pending
    result = sync(correction)
    assert result['outcome'] == 'success'
    destination = DisciplineSubReport.objects.get(pk=result['target']['report_id'])
    assert destination.general_notes == 'یادداشت اصلاحی'
    assert destination.sub_discipline == report.sub_discipline
    report.refresh_from_db()
    assert report.general_notes == 'یادداشت اولیه'
    assert sync(correction) == result
    assert DisciplineSubReport.objects.filter(lineage_id=report.lineage_id).count() == 2


def test_correction_transfer_preserves_zero_and_unknown(project, user):
    client = APIClient()
    client.force_authenticate(user)
    report = DisciplineSubReport.objects.create(
        project=project, unit='buildings', discipline='civil', report_date='2026-10-25',
        status=SubReportStatus.APPROVED, is_current=True, created_by=user, lineage_id=uuid4(),
    )
    report.general_activities.create(activity_description='Unknown quantity', quantity=None)
    pending = transfer(report)
    pending['action'] = 'create'
    pending['target'] = {'kind': 'general_activity', 'client_id': str(uuid4())}
    pending['payload'] = {'activity_description': 'Measured zero', 'quantity': 0, 'unit': 'm3'}

    def sync(operation):
        response = client.post(
            f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/',
            {'contract_version': 2, 'operations': [operation]}, format='json',
        )
        assert response.status_code == 200
        return response.data['results'][0]

    assert sync(pending)['error']['code'] == 'conflict_report_approved'
    correction = transfer(report)
    correction['local_report_id'] = pending['local_report_id']
    correction['payload']['source_operation'] = pending
    result = sync(correction)
    assert result['outcome'] == 'success'
    destination = DisciplineSubReport.objects.get(pk=result['target']['report_id'])
    assert dict(destination.general_activities.values_list('activity_description', 'quantity')) == {
        'Unknown quantity': None, 'Measured zero': 0,
    }
    assert report.general_activities.count() == 1
    assert sync(correction) == result


def test_separately_selected_conflicts_share_one_draft_and_preserve_online_edits(project, user):
    client = APIClient()
    client.force_authenticate(user)
    report = DisciplineSubReport.objects.create(
        project=project, unit='buildings', discipline='civil', report_date='2026-10-25',
        status=SubReportStatus.APPROVED, is_current=True, created_by=user, lineage_id=uuid4(),
        general_notes='Approved notes',
    )
    row = report.general_activities.create(activity_description='Approved activity', quantity=1)

    def sync(operation):
        response = client.post(
            f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/',
            {'contract_version': 2, 'operations': [operation]}, format='json',
        )
        assert response.status_code == 200
        return response.data['results'][0]

    def blocked(action, target, payload, revision=None):
        operation = transfer(report)
        operation.update(action=action, target=target, payload=payload, base_revision=revision)
        result = sync(operation)
        assert result['error']['code'] == 'conflict_report_approved'
        assert result['target']['report_status'] == 'approved'
        if target['kind'] == 'header':
            assert result['target']['values']['notes'] == 'Approved notes'
        return operation

    def choose(operation):
        correction = transfer(report)
        correction['local_report_id'] = operation['local_report_id']
        correction['payload']['source_operation'] = operation
        return sync(correction)

    header = blocked('update', {'kind': 'header'}, {'notes': 'Recovered notes'})
    new_row = blocked(
        'create', {'kind': 'general_activity', 'client_id': str(uuid4())},
        {'activity_description': 'Recovered new activity', 'quantity': 0, 'unit': 'm3'},
    )
    target = {'kind': 'general_activity', 'server_id': str(row.pk)}
    old_row = blocked('update', target, {'quantity': '2.0'}, str(row.sync_revision))
    another_edit = blocked('update', target, {'quantity': '3.0'}, str(row.sync_revision))

    first = choose(header)
    assert first['outcome'] == 'success'
    assert 'transfer_context' not in first
    destination = DisciplineSubReport.objects.get(pk=first['target']['report_id'])
    for operation in (new_row, old_row, new_row):
        result = choose(operation)
        assert result['outcome'] == 'success'
        assert result['target']['report_id'] == str(destination.pk)
    assert destination.general_notes == 'Recovered notes'
    assert dict(destination.general_activities.values_list('activity_description', 'quantity')) == {
        'Approved activity': 2, 'Recovered new activity': 0,
    }

    clone = destination.general_activities.get(activity_description='Approved activity')
    clone.quantity = 9
    clone.save(update_fields=['quantity'])
    result = choose(another_edit)
    assert result['error']['code'] == 'stale_target_revision'
    clone.refresh_from_db()
    assert clone.quantity == 9
    row.refresh_from_db()
    assert row.quantity == 1
    assert DisciplineSubReport.objects.filter(lineage_id=report.lineage_id).count() == 2
