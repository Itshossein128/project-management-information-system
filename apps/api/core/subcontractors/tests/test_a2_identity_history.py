"""Identity stays independent of the subcontractor record."""

from datetime import date
from decimal import Decimal

import pytest

from subcontractors.models import SubcontractorPerformanceScore, SubcontractorWarning, WarningType
from subcontractors.tests.a2_factory import make_project, make_user, member_with_role, stakeholder, subcontractor

BASE = '/api/v1/projects/{project_id}/subcontractors'


@pytest.mark.django_db
def test_homonym_records_and_history_survive_profile_edits(api_client, user):
    project_a = make_project(user, 'A2-ID-A', 'Identity A')
    owner_b = make_user('a2-id-b', '+989120000021')
    project_b = make_project(owner_b, 'A2-ID-B', 'Identity B')
    editor = make_user('a2-id-editor', '+989120000022')
    member_with_role(project_a, editor, ['view_contracts', 'edit_contracts', 'view_subcontractor_evaluations'])
    stakeholder(project_a, user, 'سازه شرق')
    stakeholder(project_b, owner_b, 'سازه شرق')
    record = subcontractor(project_a, user, 'سازه شرق')
    twin = subcontractor(project_b, owner_b, 'سازه شرق')
    score = SubcontractorPerformanceScore.objects.create(
        subcontractor=record,
        score_date=date(2024, 5, 1),
        progress_score=Decimal('8'),
        hse_score=Decimal('8'),
        evaluator=user,
        created_by=user,
        updated_by=user,
    )
    warning = SubcontractorWarning.objects.create(
        subcontractor=record,
        warning_date=date(2024, 5, 2),
        warning_type=WarningType.WRITTEN,
        reason='هشدار باز',
        issued_by=user,
        created_by=user,
        updated_by=user,
    )
    low = SubcontractorPerformanceScore.objects.create(
        subcontractor=record,
        score_date=date(2024, 6, 1),
        progress_score=Decimal('4'),
        hse_score=Decimal('4'),
        evaluator=user,
        created_by=user,
        updated_by=user,
    )
    high = SubcontractorPerformanceScore.objects.create(
        subcontractor=record,
        score_date=date(2024, 6, 1),
        progress_score=Decimal('9'),
        hse_score=Decimal('9'),
        evaluator=user,
        created_by=user,
        updated_by=user,
    )
    assert low.created_at <= high.created_at

    api_client.force_authenticate(user=editor)
    created = api_client.post(
        f'{BASE.format(project_id=project_a.id)}/',
        {'company_name': 'بدون ذی‌نفع', 'discipline': 'سازه'},
        format='json',
    )
    assert created.status_code == 201
    assert 'stakeholder' not in created.data

    patched = api_client.patch(
        f'{BASE.format(project_id=project_a.id)}/{record.id}/',
        {'discipline': 'معماری'},
        format='json',
    )
    assert patched.status_code == 200
    record.refresh_from_db()
    score.refresh_from_db()
    warning.refresh_from_db()
    assert record.discipline == 'معماری'
    assert score.overall_score is not None
    assert warning.resolved is False
    assert str(twin.project_id) != str(record.project_id)
    assert patched.data['latest_score'] == str(high.overall_score) or patched.data['latest_score'] == high.overall_score
    assert 'نمره' not in ''.join(patched.data['risk_reasons'])
