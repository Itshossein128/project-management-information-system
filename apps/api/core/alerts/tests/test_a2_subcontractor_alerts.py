"""A.2 alert rows stay inside the owning unit and evaluation permission."""

import pytest

from alerts.models import AlertLog, AlertRule
from subcontractors.tests.a2_factory import create_org_units, make_user, member_with_role


@pytest.mark.django_db
def test_a2_alert_visibility(api_client, project, user):
    owner, other = create_org_units(user)
    project.owning_unit = owner
    project.save(update_fields=['owning_unit'])
    rule_risk = AlertRule.objects.create(project=project, alert_type='subcontractor_at_risk', name='risk')
    rule_score = AlertRule.objects.create(project=project, alert_type='subcontractor_score_low', name='score')
    AlertLog.objects.create(rule=rule_risk, project=project, trigger_reference='risk', message='شرکت محرمانه')
    score = AlertLog.objects.create(rule=rule_score, project=project, trigger_reference='score', message='نمره 4')
    reader = make_user('a2-alert-reader', '+989120000081')
    member_with_role(project, reader, ['view_project', 'view_contracts'])
    api_client.force_authenticate(user=reader)
    listed = api_client.get(f'/api/v1/projects/{project.id}/alerts/')
    assert listed.status_code == 200
    messages = ' '.join(row['message'] for row in listed.data['results'])
    assert 'محرمانه' not in messages
    assert 'نمره 4' not in messages
    counts = api_client.get(f'/api/v1/projects/{project.id}/alerts/active/')
    assert 'subcontractor_score_low' not in counts.data['counts']

    same_unit = make_user('a2-alert-owner', '+989120000083', org_unit=owner, admin=True)
    other_unit = make_user('a2-alert-other', '+989120000082', org_unit=other, admin=True)
    no_unit = make_user('a2-alert-no-unit', '+989120000084', admin=True)
    for account, may_observe in ((same_unit, True), (other_unit, False), (no_unit, False)):
        api_client.force_authenticate(user=account)
        hidden = api_client.get(f'/api/v1/projects/{project.id}/alerts/')
        assert hidden.status_code == 200
        types = {row['alert_type'] for row in hidden.data['results']}
        assert ('subcontractor_at_risk' in types) is may_observe
        assert 'subcontractor_score_low' not in types
        counts = api_client.get(f'/api/v1/projects/{project.id}/alerts/active/')
        assert counts.status_code == 200
        assert counts.data['counts'].get('subcontractor_at_risk', 0) == int(may_observe)
        assert 'subcontractor_score_low' not in counts.data['counts']
        assert api_client.post(f'/api/v1/projects/{project.id}/alerts/{score.id}/acknowledge/').status_code in (403, 404)


@pytest.mark.django_db
def test_a2_alert_dispatch_marker_and_acknowledge_safe_text(api_client, project, user):
    from alerts.services.alert_engine import fire_alert_for_type
    from notifications.models import Notification
    from notifications.services.a2_visibility import SAFE_TEXT

    owner, _other = create_org_units(user)
    project.owning_unit = owner
    project.save(update_fields=['owning_unit'])
    recipient = make_user('a2-alert-recipient', '+989120000085', org_unit=owner)
    member_with_role(
        project,
        recipient,
        ['view_project', 'view_contracts', 'edit_project', 'view_subcontractor_evaluations'],
    )
    score_rule = AlertRule.objects.create(
        project=project,
        alert_type='subcontractor_score_low',
        name='score-low',
        recipient_ids=[str(recipient.id)],
        notify_roles=[],
    )
    risk_rule = AlertRule.objects.create(
        project=project,
        alert_type='subcontractor_at_risk',
        name='at-risk',
        recipient_ids=[str(recipient.id)],
        notify_roles=[],
    )
    score_log = fire_alert_for_type(
        project.id,
        'subcontractor_score_low',
        'sub_score:demo',
        'نمره محرمانه 3',
        link=f'/projects/{project.id}/subcontractors/00000000-0000-0000-0000-000000000001',
    )
    assert score_log is not None
    assert score_log.rule_id == score_rule.id
    note = Notification.objects.filter(user=recipient, project=project).latest('created_at')
    assert 'a2=subcontractor_score_low' in (note.link or '')
    assert note.title == SAFE_TEXT['subcontractor_score_low']['fa'][0]
    assert note.message == SAFE_TEXT['subcontractor_score_low']['fa'][1]

    risk_log = fire_alert_for_type(
        project.id,
        'subcontractor_at_risk',
        'sub_risk:demo',
        'شرکت محرمانه',
        link=f'/projects/{project.id}/subcontractors/00000000-0000-0000-0000-000000000002',
    )
    assert risk_log is not None
    assert risk_log.rule_id == risk_rule.id

    # Acknowledge without evaluation permission must still redact via request context.
    limited = make_user('a2-alert-ack', '+989120000086')
    member_with_role(project, limited, ['view_project', 'view_contracts', 'edit_project'])
    api_client.force_authenticate(user=limited)
    ack = api_client.post(
        f'/api/v1/projects/{project.id}/alerts/{risk_log.id}/acknowledge/',
        HTTP_ACCEPT_LANGUAGE='en',
    )
    assert ack.status_code == 200
    assert ack.data['message'] == SAFE_TEXT['subcontractor_at_risk']['en'][1]
    assert api_client.post(
        f'/api/v1/projects/{project.id}/alerts/{score_log.id}/acknowledge/',
    ).status_code in (403, 404)
