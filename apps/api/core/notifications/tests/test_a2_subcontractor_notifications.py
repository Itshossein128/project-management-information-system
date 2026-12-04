"""A.2 notification visibility follows current access, not the stored text."""

import pytest

from notifications.models import Notification
from subcontractors.tests.a2_factory import grant, make_project, make_user, member_with_role


@pytest.mark.django_db
def test_revoking_access_hides_a2_notifications_from_count_and_bulk_read(api_client, user):
    project = make_project(user, 'A2-NOTE', 'Notes')
    reader = make_user('a2-note', '+989120000061')
    member = member_with_role(
        project,
        reader,
        ['view_contracts', 'view_subcontractor_evaluations'],
    )
    score = Notification.objects.create(
        user=reader,
        project=project,
        title='نمره محرمانه ۱۲',
        message='شرکت نمونه نمره 4',
        link=f'/projects/{project.id}/subcontractors/11111111-1111-1111-1111-111111111111?a2=subcontractor_score_low',
    )
    legacy_score = Notification.objects.create(
        user=reader,
        project=project,
        title='نام قابل تغییر قانون قبلی',
        message='نمره عملکرد پیمانکار نمونه (4.00) کمتر از 6.0 است',
        link=f'/projects/{project.id}/alerts',
    )
    risk = Notification.objects.create(
        user=reader,
        project=project,
        title='ریسک محرمانه',
        message='شرکت نمونه در ریسک',
        link=f'/projects/{project.id}/subcontractors/22222222-2222-2222-2222-222222222222',
    )
    other = Notification.objects.create(user=reader, project=project, title='گزارش', message='عادی', link='/reports/1')
    api_client.force_authenticate(user=reader)
    listed = api_client.get('/api/v1/notifications/')
    assert listed.status_code == 200
    ids = {row['id'] for row in listed.data['results']}
    assert {str(score.id), str(legacy_score.id), str(risk.id), str(other.id)} == ids
    assert listed.data['count'] == 4
    assert all('نمونه' not in row['message'] for row in listed.data['results'] if row['id'] != str(other.id))
    assert api_client.get('/api/v1/notifications/unread-count/').data['unread'] == 4
    for row in (score, legacy_score, risk):
        detail = api_client.get(f'/api/v1/notifications/{row.id}/')
        assert detail.status_code == 200
        assert 'نمونه' not in detail.data['message']

    grant(member, 'view_subcontractor_evaluations', granted=False)
    after_eval = api_client.get('/api/v1/notifications/')
    visible = {row['id'] for row in after_eval.data['results']}
    assert visible == {str(risk.id), str(other.id)}
    assert after_eval.data['count'] == 2
    assert api_client.get('/api/v1/notifications/unread-count/').data['unread'] == 2
    for row in (score, legacy_score):
        assert api_client.get(f'/api/v1/notifications/{row.id}/').status_code == 404
        assert api_client.post(f'/api/v1/notifications/{row.id}/mark-read/').status_code == 404
        row.refresh_from_db()
        assert row.is_read is False

    member.status = 'inactive'
    member.save(update_fields=['status'])
    hidden = api_client.get('/api/v1/notifications/')
    assert {row['id'] for row in hidden.data['results']} == {str(other.id)}
    assert hidden.data['count'] == 1
    assert api_client.get('/api/v1/notifications/unread-count/').data['unread'] == 1
    assert api_client.get(f'/api/v1/notifications/{risk.id}/').status_code == 404
    assert api_client.post(f'/api/v1/notifications/{risk.id}/mark-read/').status_code == 404
    updated = api_client.post('/api/v1/notifications/mark-all-read/')
    assert updated.data['updated'] == 1
    risk.refresh_from_db()
    assert risk.is_read is False
