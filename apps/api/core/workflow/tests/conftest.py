import pytest

from contracts.models import Contract, ContractType
from cost_control.models import (
    BudgetChangeRequest,
    BudgetChangeRequestStatus,
    BudgetVersion,
    BudgetVersionKind,
    BudgetVersionStatus,
)


@pytest.fixture
def budget_change_request(project, user) -> BudgetChangeRequest:
    version = BudgetVersion.objects.filter(project=project, is_deleted=False).first()
    if version is None:
        version = BudgetVersion.objects.create(
            project=project,
            kind=BudgetVersionKind.APPROVED,
            status=BudgetVersionStatus.APPROVED,
            version_number=1,
            currency='IRR',
            is_control=True,
            created_by=user,
            updated_by=user,
        )
    return BudgetChangeRequest.objects.create(
        project=project,
        base_version=version,
        reason='test',
        amount_delta=0,
        project_impact='none',
        status=BudgetChangeRequestStatus.DRAFT,
        requested_by=user,
        created_by=user,
        updated_by=user,
    )


@pytest.fixture
def contract(db, project, user):
    return Contract.objects.create(
        project=project,
        contract_number='WF-C-001',
        contract_type=ContractType.MAIN,
        counterparty='Employer Co',
        original_amount='1000000000',
        adjusted_amount='1000000000',
        retention_pct='0',
        tax_pct='0',
        insurance_pct='0',
        advance_payment_pct='0',
        created_by=user,
        updated_by=user,
    )
