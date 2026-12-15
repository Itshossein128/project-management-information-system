from datetime import date
from decimal import Decimal

import pytest

from contracts.models import ContractType, IPC, IPCDeduction, IPCStatus
from contracts.services.ipc_service import apply_deductions, auto_populate_ipc, next_ipc_number
from schedule.models import ActivityProgress, TechnicalApprovalLog


def test_next_ipc_number_starts_at_one(db, contract):
    assert next_ipc_number(contract.id) == 1


def test_next_ipc_number_increments(db, contract, project, user):
    IPC.objects.create(
        project=project,
        contract=contract,
        ipc_number=3,
        created_by=user,
        updated_by=user,
    )
    assert next_ipc_number(contract.id) == 4


def test_auto_populate_from_activity_progress(db, ipc, contract_item, activity, user):
    p1 = ActivityProgress.objects.create(
        activity=activity,
        report_date=date(2024, 2, 28),
        actual_progress=0.1,
        approved_progress=0.1,
    )
    TechnicalApprovalLog.objects.create(
        activity=activity,
        progress=p1,
        approved_by=user,
        approved_progress=0.1,
        basis_total_quantity=Decimal('100'),
        approved_quantity=Decimal('10'),
        basis='survey_log',
    )
    p2 = ActivityProgress.objects.create(
        activity=activity,
        report_date=date(2024, 3, 15),
        actual_progress=0.25,
        approved_progress=0.25,
    )
    TechnicalApprovalLog.objects.create(
        activity=activity,
        progress=p2,
        approved_by=user,
        approved_progress=0.25,
        basis_total_quantity=Decimal('100'),
        approved_quantity=Decimal('25'),
        basis='survey_log',
    )

    auto_populate_ipc(ipc.id)
    ipc.refresh_from_db()

    item = ipc.items.get()
    assert float(item.qty_current) == pytest.approx(15.0, rel=1e-3)
    assert float(ipc.gross_amount) == pytest.approx(150000.0, rel=1e-3)


def test_auto_populate_unapproved_progress_yields_zero(db, ipc, contract_item, activity):
    """US2: Claimed progress without supervisor technical approval must yield 0 qty and 0 amount."""
    ActivityProgress.objects.create(
        activity=activity,
        report_date=date(2024, 3, 15),
        actual_progress=0.5,
        approved_progress=None,
    )

    auto_populate_ipc(ipc.id)
    ipc.refresh_from_db()

    item = ipc.items.get()
    assert float(item.qty_current) == 0.0
    assert float(item.amount_current) == 0.0
    assert float(ipc.gross_amount) == 0.0


def test_auto_populate_rejects_auto_stamped_approved_progress_without_log(
    db, ipc, contract_item, activity, user,
):
    """CR-040-01: Auto-stamped approved_progress without TechnicalApprovalLog yields 0."""
    from django.utils import timezone

    ActivityProgress.objects.create(
        activity=activity,
        report_date=date(2024, 3, 15),
        actual_progress=0.5,
        approved_progress=0.5,
        technical_approved_at=timezone.now(),
        technical_approved_by=user,
    )

    auto_populate_ipc(ipc.id)
    ipc.refresh_from_db()

    item = ipc.items.get()
    assert float(item.qty_current) == 0.0
    assert float(item.amount_current) == 0.0
    assert item.audit_warning_code == 'unapproved_progress'
    assert item.technical_approval_log_id is None


def test_auto_populate_uses_strictly_approved_progress_not_claimed(db, ipc, contract_item, activity, user):
    """US2: Claimed cumulative 50% but approved 40% must bill strictly 40%."""
    prog = ActivityProgress.objects.create(
        activity=activity,
        report_date=date(2024, 3, 15),
        actual_progress=0.5,
        approved_progress=0.4,
    )
    TechnicalApprovalLog.objects.create(
        activity=activity,
        progress=prog,
        approved_by=user,
        approved_progress=0.4,
        basis_total_quantity=Decimal('100'),
        approved_quantity=Decimal('40'),
        basis='engineering_documents',
    )

    auto_populate_ipc(ipc.id)
    ipc.refresh_from_db()

    item = ipc.items.get()
    # 40% of 100 m³ = 40.0
    assert float(item.qty_current) == pytest.approx(40.0, rel=1e-3)
    assert float(item.amount_current) == pytest.approx(400000.0, rel=1e-3)
    assert float(ipc.gross_amount) == pytest.approx(400000.0, rel=1e-3)


@pytest.mark.parametrize("unverified_period", ["current", "previous"])
def test_auto_populate_flags_unverified_quantity_basis(db, ipc, contract_item, activity, user, unverified_period):
    for period, report_date, progress_pct in (
        ("previous", date(2024, 2, 28), Decimal("0.10")),
        ("current", date(2024, 3, 15), Decimal("0.40")),
    ):
        progress = ActivityProgress.objects.create(
            activity=activity,
            report_date=report_date,
            actual_progress=progress_pct,
            approved_progress=progress_pct,
        )
        basis = None if period == unverified_period else Decimal("100")
        TechnicalApprovalLog.objects.create(
            activity=activity,
            progress=progress,
            approved_by=user,
            approved_progress=progress_pct,
            basis_total_quantity=basis,
        )

    auto_populate_ipc(ipc.id)

    item = ipc.items.get(contract_item=contract_item)
    assert item.qty_current == Decimal("0")
    assert item.amount_current == Decimal("0")
    assert item.technical_approval_log_id is None
    assert item.audit_warning_code == "approval_basis_unverified"


def test_apply_deductions_retention_and_tax(db, ipc, contract):
    contract.advance_payment_pct = Decimal('0')
    contract.save(update_fields=['advance_payment_pct'])
    ipc.gross_amount = Decimal('1000000')
    ipc.save(update_fields=['gross_amount'])

    apply_deductions(ipc.id)
    ipc.refresh_from_db()

    deductions = {d.deduction_type: float(d.amount) for d in ipc.deductions.filter(is_deleted=False)}
    assert deductions['retention'] == pytest.approx(100000.0)
    assert deductions['tax'] == pytest.approx(90000.0)
    assert deductions['insurance'] == pytest.approx(10000.0)
    assert float(ipc.net_amount) == pytest.approx(800000.0, rel=1e-3)


def test_apply_deductions_preserves_manual(db, ipc, user):
    ipc.gross_amount = Decimal('500000')
    ipc.save(update_fields=['gross_amount'])
    IPCDeduction.objects.create(
        ipc=ipc,
        deduction_type='material_price_diff',
        amount=Decimal('25000'),
        description='Steel price diff',
        created_by=user,
        updated_by=user,
    )

    apply_deductions(ipc.id)
    ipc.refresh_from_db()

    manual = ipc.deductions.filter(deduction_type='material_price_diff', is_deleted=False).get()
    assert float(manual.amount) == 25000.0


def test_advance_recovery_capped(db, project, user, contract_item):
    contract = contract_item.contract
    contract.contract_type = ContractType.SUBCONTRACT
    contract.advance_payment_pct = Decimal('20')
    contract.original_amount = Decimal('1000000')
    contract.adjusted_amount = Decimal('1000000')
    contract.save()

    paid_ipc = IPC.objects.create(
        project=project,
        contract=contract,
        ipc_number=1,
        status=IPCStatus.PAID,
        gross_amount=Decimal('500000'),
        created_by=user,
        updated_by=user,
    )
    IPCDeduction.objects.create(
        ipc=paid_ipc,
        deduction_type='advance_recovery',
        amount=Decimal('100000'),
        created_by=user,
        updated_by=user,
    )

    ipc2 = IPC.objects.create(
        project=project,
        contract=contract,
        ipc_number=2,
        status=IPCStatus.DRAFT,
        gross_amount=Decimal('500000'),
        created_by=user,
        updated_by=user,
    )
    apply_deductions(ipc2.id)
    recovery = ipc2.deductions.filter(deduction_type='advance_recovery', is_deleted=False).first()
    assert recovery is not None
    assert float(recovery.amount) == pytest.approx(100000.0)
