"""Role-specific subcontractor responses and exact project-scoped amounts."""

import json
from datetime import date
from decimal import Decimal
from io import BytesIO

import pytest
from openpyxl import load_workbook

from contracts.models import IPC, IPCDeduction, IPCStatus
from subcontractors.models import SubcontractorPerformanceScore
from subcontractors.services.risk_service import SCORE_REASON, reason_message
from subcontractors.tests.a2_factory import contract, grant, make_project, make_user, member_with_role, subcontractor


@pytest.mark.django_db
def test_projection_and_financial_aggregates_follow_the_current_project_and_role(api_client, user):
    a = make_project(user, 'A2-PROJECTION-A', 'Projection A')
    b = make_project(user, 'A2-PROJECTION-B', 'Projection B')
    linked = contract(a, user, 'A2-PROJECTION', amount='1234567890123456.91')
    row = subcontractor(a, user, 'East', contract_row=linked, responsible='Private contact', phone='09120001234')
    SubcontractorPerformanceScore.objects.create(
        subcontractor=row, score_date=date(2024, 1, 1), progress_score=4, hse_score=4,
        evaluator=user, created_by=user, updated_by=user,
    )
    for project, number, billed, retained in ((a, 1, '1234567890123456.91', '7'), (b, 2, '90', '80')):
        ipc = IPC.objects.create(
            project=project, contract=linked, ipc_number=number, status=IPCStatus.APPROVED,
            gross_amount=Decimal(billed), created_by=user, updated_by=user,
        )
        IPCDeduction.objects.create(
            ipc=ipc, deduction_type='retention', amount=Decimal(retained), created_by=user, updated_by=user,
        )

    reader = make_user('a2-projection-reader', '+989120000093')
    member = member_with_role(a, reader, ['view_contracts', 'edit_contracts', 'export_subcontractors'])
    grant(member, 'view_sensitive_contacts', 'view_costs', 'view_subcontractor_evaluations')
    api_client.force_authenticate(reader)
    root = f'/api/v1/projects/{a.pk}/subcontractors/'
    record = f'{root}{row.pk}/'
    exact = linked.original_amount

    full = api_client.get(record)
    assert full.status_code == 200
    data = json.loads(full.content, parse_float=Decimal)
    assert Decimal(data['contract_summary']['effective_amount']) == exact
    assert Decimal(data['financial_summary']['outstanding']) == exact
    assert Decimal(data['financial_summary']['retention_held']) == Decimal('7')
    assert reason_message(SCORE_REASON, 'fa') in data['risk_reasons']
    sheet = load_workbook(BytesIO(api_client.get(record + 'export.xlsx', HTTP_ACCEPT_LANGUAGE='en').content), read_only=True)
    try:
        headers, cells = list(sheet.active.values)
        assert Decimal(cells[headers.index('Outstanding')]) == exact
        assert cells[headers.index('Retention held')] == 7
    finally:
        sheet.close()

    grant(member, 'view_sensitive_contacts', 'view_costs', 'view_subcontractor_evaluations', granted=False)
    basic = api_client.get(root).data['results'][0]
    detail = api_client.get(record).data
    changed = api_client.patch(record, {'discipline': 'Civil'}, format='json')
    assert changed.status_code == 200
    for result in (basic, detail, changed.data):
        assert result['risk_flag'] is True
        assert reason_message(SCORE_REASON, 'fa') not in result['risk_reasons']
        assert SCORE_REASON not in result['risk_reasons']
        for field in ('phone', 'responsible_person', 'financial_summary', 'latest_score'):
            assert result[field] is None
    assert detail['financial_status'] is None
    assert detail['contract_summary']['effective_amount'] is None
    assert detail['performance_history'] == []
    assert api_client.get(record + 'scores/').status_code == 403


@pytest.mark.django_db
def test_risk_summary_and_score_write_projection(api_client, user):
    project = make_project(user, 'A2-RISK-SUM', 'Risk summary')
    row = subcontractor(project, user, 'Risked')
    SubcontractorPerformanceScore.objects.create(
        subcontractor=row, score_date=date(2024, 2, 1), progress_score=3, hse_score=3,
        evaluator=user, created_by=user, updated_by=user,
    )
    editor = make_user('a2-score-editor', '+989120000094')
    member_with_role(project, editor, ['view_contracts', 'edit_contracts'])
    viewer = make_user('a2-risk-viewer', '+989120000095')
    member = member_with_role(project, viewer, ['view_contracts'])
    grant(member, 'view_subcontractor_evaluations')

    api_client.force_authenticate(user=viewer)
    summary = api_client.get(f'/api/v1/projects/{project.pk}/subcontractors/risk-summary/')
    assert summary.status_code == 200
    assert any(item['id'] == str(row.id) for item in summary.data['results'])
    assert reason_message(SCORE_REASON, 'fa') in summary.data['results'][0]['risk_reasons']
    english = api_client.get(
        f'/api/v1/projects/{project.pk}/subcontractors/risk-summary/',
        HTTP_ACCEPT_LANGUAGE='en',
    )
    assert reason_message(SCORE_REASON, 'en') in english.data['results'][0]['risk_reasons']

    api_client.force_authenticate(user=editor)
    created = api_client.post(
        f'/api/v1/projects/{project.pk}/subcontractors/{row.pk}/scores/',
        {
            'score_date': '2024-03-01',
            'progress_score': 8,
            'hse_score': 8,
        },
        format='json',
    )
    assert created.status_code == 201
    assert set(created.data.keys()) == {'id'}
    patched = api_client.patch(
        f'/api/v1/projects/{project.pk}/subcontractors/{row.pk}/scores/{created.data["id"]}/',
        {'notes': 'ok'},
        format='json',
    )
    assert patched.status_code == 200
    assert set(patched.data.keys()) == {'id'}
