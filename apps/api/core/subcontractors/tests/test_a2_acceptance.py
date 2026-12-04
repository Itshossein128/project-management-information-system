"""API acceptance checks for A.2 across project and financial boundaries."""

from decimal import Decimal
from io import BytesIO

import pytest
from openpyxl import load_workbook

from contracts.models import IPC, IPCDeduction, IPCStatus
from subcontractors.tests.a2_factory import contract, grant, make_project, make_user, member_with_role


def workbook_rows(response):
    assert response.status_code == 200
    assert response['Cache-Control'] == 'private, no-store'
    book = load_workbook(BytesIO(response.content), read_only=True)
    try:
        return list(book.active.values)
    finally:
        book.close()


@pytest.mark.django_db
def test_two_project_workflow_and_both_exports(api_client, user):
    a = make_project(user, 'A2-ACCEPT-A', 'Project A')
    b = make_project(user, 'A2-ACCEPT-B', 'Project B')
    writer = make_user('a2-accept-writer', '+989120000091')
    member_with_role(a, writer, ['view_contracts', 'edit_contracts', 'export_subcontractors'])
    first = contract(a, user, 'A1')
    second = contract(a, user, 'A2')
    foreign = contract(b, user, 'B1')
    base = f'/api/v1/projects/{a.pk}/subcontractors/'
    api_client.force_authenticate(writer)

    denied = api_client.post(base, {'company_name': 'Rejected', 'contract': str(foreign.pk)}, format='json')
    assert denied.status_code == 400
    assert api_client.get(base).data['count'] == 0
    created = api_client.post(base, {'company_name': 'East', 'contract': str(first.pk)}, format='json')
    assert created.status_code == 201
    record = f"{base}{created.data['id']}/"
    changed = api_client.patch(record, {'contract': str(second.pk)}, format='json')
    assert changed.status_code == 200
    assert changed.data['contract'] == str(second.pk)
    assert api_client.patch(record, {'company_name': 'Rejected', 'contract': str(foreign.pk)}, format='json').status_code == 400
    detail = api_client.get(record).data
    assert detail['company_name'] == 'East'
    assert detail['contract'] == str(second.pk)
    assert api_client.get(f'/api/v1/projects/{b.pk}/subcontractors/').status_code == 403
    listed = api_client.get(base, {'q': 'Ea'})
    assert listed.data['count'] == 1
    assert listed.data['results'][0]['id'] == detail['id']
    expected = [
        ('ID', 'Company', 'Discipline', 'Status', 'Risk'),
        (detail['id'], 'East', None, 'Active', 'Not at risk'),
    ]
    assert workbook_rows(api_client.get(base + 'export.xlsx', {'q': 'Ea'}, HTTP_ACCEPT_LANGUAGE='en')) == expected
    assert workbook_rows(api_client.get(record + 'export.xlsx', HTTP_ACCEPT_LANGUAGE='en')) == expected


@pytest.mark.django_db
def test_financial_reads_and_mutations_recheck_effective_cost_permission(api_client, user):
    project = make_project(user, 'A2-ACCEPT-FIN', 'Financial acceptance')
    agreement = contract(project, user, 'FIN-1', amount='731234.50')
    draft = IPC.objects.create(
        project=project, contract=agreement, ipc_number=1, status=IPCStatus.DRAFT,
        gross_amount=Decimal('301234.50'), submitted_amount=Decimal('201234.50'),
        created_by=user, updated_by=user,
    )
    IPCDeduction.objects.create(
        ipc=draft, deduction_type='other', amount=Decimal('1250'),
        created_by=user, updated_by=user,
    )
    editor = make_user('a2-accept-finance', '+989120000092')
    member = member_with_role(project, editor, ['view_contracts', 'edit_contracts', 'view_ipcs', 'edit_ipcs'])
    root = f'/api/v1/projects/{project.pk}/'
    contract_detail = f'{root}contracts/{agreement.pk}/'
    ipc_detail = f'{root}ipcs/{draft.pk}/'
    receivables = root + 'ipcs/receivables-report/'
    api_client.force_authenticate(editor)

    filtered_report = f'{receivables}?contract_id={agreement.pk}'
    reads = [root + 'ipcs/', ipc_detail, ipc_detail + 'pdf/', ipc_detail + 'collections/', receivables, filtered_report]
    for path in reads:
        denied = api_client.get(path)
        assert denied.status_code == 403, path
        assert 'Content-Disposition' not in denied

    changed = api_client.patch(contract_detail, {'counterparty': 'Updated counterparty'}, format='json')
    assert changed.status_code == 200
    assert changed.data['counterparty'] == 'Updated counterparty'
    assert changed.data['original_amount'] is None
    item = api_client.post(
        contract_detail + 'items/',
        {'items': [{'boq_code': 'A2-1', 'description': 'Item', 'unit_price': '301', 'quantity': '2'}]},
        format='json',
    )
    assert item.status_code == 200
    assert item.data[0]['unit_price'] is None
    assert item.data[0]['total_amount'] is None

    changed = api_client.patch(ipc_detail, {'notes': 'Updated notes'}, format='json')
    assert changed.status_code == 200
    assert changed.data['notes'] == 'Updated notes'
    for key in ('gross_amount', 'submitted_amount', 'deductions_total', 'net_amount_computed'):
        assert changed.data[key] is None, key
    assert changed.data['deductions'][0]['amount'] is None
    assert changed.data['deductions'][0]['amount_display'] is None

    grant(member, 'view_costs')
    for path in reads:
        assert api_client.get(path).status_code == 200, path
    pdf = api_client.get(ipc_detail + 'pdf/')
    assert pdf.content.startswith(b'%PDF')
    detail = api_client.get(ipc_detail).data
    assert Decimal(detail['gross_amount']) == draft.gross_amount
    assert detail['deductions'][0]['amount_display'] == '1,250'
    assert Decimal(api_client.get(contract_detail).data['original_amount']) == agreement.original_amount

    grant(member, 'view_costs', granted=False)
    assert api_client.get(ipc_detail).status_code == 403
    assert api_client.get(contract_detail).data['original_amount'] is None
