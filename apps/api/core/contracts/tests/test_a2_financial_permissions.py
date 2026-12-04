"""Financial gates on contract and IPC reads."""

from decimal import Decimal

import pytest

from contracts.models import Contract, ContractType, IPC, IPCStatus
from subcontractors.tests.a2_factory import make_user, member_with_role


@pytest.mark.django_db
def test_contract_money_is_null_and_ipc_reads_require_costs(api_client, project, user):
    contract = Contract.objects.create(
        project=project,
        contract_number='MAIN-1',
        contract_type=ContractType.MAIN,
        original_amount=Decimal('12345678901234.91'),
        adjusted_amount=Decimal('12345678901234.91'),
        created_by=user,
        updated_by=user,
    )
    ipc = IPC.objects.create(
        project=project,
        contract=contract,
        ipc_number=1,
        status=IPCStatus.APPROVED,
        gross_amount=Decimal('10'),
        created_by=user,
        updated_by=user,
    )
    reader = make_user('a2-money', '+989120000071')
    member_with_role(project, reader, ['view_contracts', 'view_ipcs'])
    api_client.force_authenticate(user=reader)
    listed = api_client.get(f'/api/v1/projects/{project.id}/contracts/')
    assert listed.status_code == 200
    assert listed.data['results'][0]['original_amount'] is None
    assert listed.data['results'][0]['effective_amount'] is None
    assert api_client.get(f'/api/v1/projects/{project.id}/ipcs/').status_code == 403
    assert api_client.get(f'/api/v1/projects/{project.id}/ipcs/{ipc.id}/').status_code == 403
    assert api_client.get(f'/api/v1/projects/{project.id}/ipcs/{ipc.id}/pdf/').status_code == 403
    assert api_client.get(f'/api/v1/projects/{project.id}/ipcs/receivables-report/').status_code == 403
    assert api_client.get(f'/api/v1/projects/{project.id}/ipcs/{ipc.id}/collections/').status_code == 403
    assert b'12345678901234.91' not in api_client.get(f'/api/v1/projects/{project.id}/contracts/{contract.id}/').content
