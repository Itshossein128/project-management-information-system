"""Workbook bytes for the list and the dossier."""

from datetime import date
from decimal import Decimal
from io import BytesIO

import pytest
from openpyxl import load_workbook

from subcontractors.models import SubcontractorPerformanceScore
from subcontractors.tests.a2_factory import contract, grant, make_project, make_user, member_with_role, subcontractor

BASE = '/api/v1/projects/{project_id}/subcontractors'


@pytest.mark.django_db
def test_xlsx_columns_follow_permissions_and_keep_exact_money(api_client, user):
    project = make_project(user, 'A2-XLSX', 'Workbook')
    linked = contract(project, user, 'C-A1', amount='12345678901234.91')
    row = subcontractor(project, user, 'سازه شرق', contract_row=linked, phone='=0912', responsible='ندا')
    SubcontractorPerformanceScore.objects.create(
        subcontractor=row,
        score_date=date(2024, 6, 1),
        progress_score=Decimal('4'),
        hse_score=Decimal('4'),
        evaluator=user,
        created_by=user,
        updated_by=user,
    )
    SubcontractorPerformanceScore.objects.create(
        subcontractor=row,
        score_date=date(2024, 6, 1),
        progress_score=Decimal('9'),
        hse_score=Decimal('9'),
        evaluator=user,
        created_by=user,
        updated_by=user,
    )
    full = make_user('a2-xlsx-full', '+989120000051')
    member = member_with_role(
        project,
        full,
        ['view_contracts', 'view_costs', 'view_sensitive_contacts', 'view_subcontractor_evaluations'],
    )
    grant(member, 'export_subcontractors')
    basic = make_user('a2-xlsx-basic', '+989120000052')
    basic_member = member_with_role(project, basic, ['view_contracts'])
    grant(basic_member, 'export_subcontractors')
    denied = make_user('a2-xlsx-denied', '+989120000053')
    member_with_role(project, denied, ['view_contracts'])

    api_client.force_authenticate(user=denied)
    assert api_client.get(f'{BASE.format(project_id=project.id)}/export.xlsx').status_code == 403

    api_client.force_authenticate(user=full)
    response = api_client.get(
        f'{BASE.format(project_id=project.id)}/{row.id}/export.xlsx',
        HTTP_ACCEPT_LANGUAGE='en',
    )
    assert response.status_code == 200
    assert response['Content-Type'].startswith('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
    assert response['Cache-Control'] == 'private, no-store'
    assert 'subcontractor-' in response['Content-Disposition']
    book = load_workbook(BytesIO(response.content))
    sheet = book.active
    headers = [cell.value for cell in sheet[1]]
    assert headers[:5] == ['ID', 'Company', 'Discipline', 'Status', 'Risk']
    assert 'Phone' in headers
    assert 'Latest score' in headers
    values = {headers[index]: sheet.cell(2, index + 1).value for index in range(len(headers))}
    assert values['ID'] == str(row.id)
    assert values['Phone'] == '=0912'
    assert sheet.cell(2, headers.index('Phone') + 1).data_type == 's'
    assert '12345678901234.91' in str(values['Effective contract amount'])
    assert Decimal(str(values['Latest score'])) >= Decimal('6')

    api_client.force_authenticate(user=basic)
    basic_file = api_client.get(f'{BASE.format(project_id=project.id)}/export.xlsx', HTTP_ACCEPT_LANGUAGE='en')
    basic_sheet = load_workbook(BytesIO(basic_file.content)).active
    basic_headers = [cell.value for cell in basic_sheet[1]]
    assert basic_headers == ['ID', 'Company', 'Discipline', 'Status', 'Risk']

    empty = api_client.get(
        f'{BASE.format(project_id=project.id)}/export.xlsx',
        {'q': 'هیچ'},
        HTTP_ACCEPT_LANGUAGE='fa',
    )
    empty_sheet = load_workbook(BytesIO(empty.content)).active
    assert empty_sheet.max_row == 1
    assert [cell.value for cell in empty_sheet[1]][0] == 'شناسه'


@pytest.mark.django_db
def test_xlsx_auth_parity_adjusted_zero_and_unavailable_money(api_client, user):
    project = make_project(user, 'A2-XLSX-2', 'Workbook 2')
    zeroed = contract(project, user, 'C-ZERO', amount='500.00')
    zeroed.adjusted_amount = Decimal('0')
    zeroed.save(update_fields=['adjusted_amount'])
    missing = contract(project, user, 'C-MISS', amount='800.00')
    missing.adjusted_amount = None
    missing.save(update_fields=['adjusted_amount'])
    deleted = contract(project, user, 'C-DEL', amount='900.00', deleted=True)
    row_zero = subcontractor(project, user, 'Zero Adj', contract_row=zeroed)
    row_miss = subcontractor(project, user, 'Miss Adj', contract_row=missing)
    row_stale = subcontractor(project, user, 'Stale Link', contract_row=deleted)

    full = make_user('a2-xlsx-parity', '+989120000054')
    member = member_with_role(
        project,
        full,
        ['view_contracts', 'view_costs', 'view_sensitive_contacts', 'view_subcontractor_evaluations'],
    )
    grant(member, 'export_subcontractors')
    url = f'{BASE.format(project_id=project.id)}'

    assert api_client.get(f'{url}/export.xlsx').status_code in (401, 403)
    api_client.force_authenticate(user=full)
    assert api_client.get(f'{url}/00000000-0000-0000-0000-000000000099/export.xlsx').status_code == 404

    listed = api_client.get(f'{url}/')
    assert listed.status_code == 200
    list_ids = [row['id'] for row in listed.data['results']]
    list_book = load_workbook(BytesIO(api_client.get(f'{url}/export.xlsx', HTTP_ACCEPT_LANGUAGE='en').content))
    list_sheet = list_book.active
    assert list_sheet.title == 'Subcontractors'
    headers = [cell.value for cell in list_sheet[1]]
    assert headers == ['ID', 'Company', 'Discipline', 'Status', 'Risk', 'Latest score', 'Outstanding']
    file_ids = [list_sheet.cell(row=index, column=1).value for index in range(2, list_sheet.max_row + 1)]
    assert file_ids == list_ids
    assert list_sheet.max_row - 1 == listed.data['count']

    zero_file = load_workbook(BytesIO(api_client.get(f'{url}/{row_zero.id}/export.xlsx', HTTP_ACCEPT_LANGUAGE='en').content)).active
    zero_headers = [cell.value for cell in zero_file[1]]
    zero_values = {zero_headers[i]: zero_file.cell(2, i + 1).value for i in range(len(zero_headers))}
    assert zero_values['Effective contract amount'] == 0

    miss_file = load_workbook(BytesIO(api_client.get(f'{url}/{row_miss.id}/export.xlsx', HTTP_ACCEPT_LANGUAGE='en').content)).active
    miss_headers = [cell.value for cell in miss_file[1]]
    miss_values = {miss_headers[i]: miss_file.cell(2, i + 1).value for i in range(len(miss_headers))}
    assert miss_values['Effective contract amount'] in (800, 800.0, '800.00')

    stale_file = load_workbook(BytesIO(api_client.get(f'{url}/{row_stale.id}/export.xlsx', HTTP_ACCEPT_LANGUAGE='en').content)).active
    stale_headers = [cell.value for cell in stale_file[1]]
    stale_values = {stale_headers[i]: stale_file.cell(2, i + 1).value for i in range(len(stale_headers))}
    assert stale_values.get('Effective contract amount') in (None, '')
    assert stale_values.get('Outstanding') in (None, '')
    assert stale_values.get('Retention held') in (None, '')
