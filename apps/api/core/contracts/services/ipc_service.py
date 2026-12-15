"""IPC auto-population and deduction services."""

from __future__ import annotations

import logging
from datetime import date
from decimal import Decimal

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone

from config.exceptions import CodedValidationError
from contracts.models import ContractType, ContractItem, IPC, IPCDeduction, IPCItem, IPCStatus
from cash_flow.models import CashTransaction, CashTransactionType, InflowCategory, OutflowCategory
from schedule.models import ActivityProgress

logger = logging.getLogger(__name__)

MANUAL_DEDUCTION_TYPES = frozenset({'material_price_diff', 'other'})


def ipc_deduction_base(ipc: IPC) -> Decimal:
    """Gross base for deductions: approved amount when set, else working gross."""
    if ipc.approved_amount is not None:
        return Decimal(ipc.approved_amount)
    return Decimal(ipc.gross_amount or 0)


def _invalidate(project_id):
    try:
        from common.cache_utils import invalidate_project_caches
        invalidate_project_caches(project_id)
    except Exception:
        pass


def _publish_ipc_submitted(ipc):
    try:
        from events.publisher import EventPublisher

        EventPublisher().publish(
            'ipc.submitted',
            {
                'ipc_id': str(ipc.id),
                'ipc_number': ipc.ipc_number,
                'contract_id': str(ipc.contract_id),
                'gross_amount': str(ipc.gross_amount or 0),
            },
            project_id=str(ipc.project_id),
        )
    except Exception:  # noqa: BLE001 - event bus optional in dev/tests
        logger.warning('Could not publish ipc.submitted for %s', ipc.id, exc_info=True)


def _ipc_cash_transaction_defaults(ipc, user, payment_date):
    contract = ipc.contract

    CONTRACT_TX_MAP = {
        ContractType.MAIN: (CashTransactionType.IN, InflowCategory.IPC_RECEIPT),
        ContractType.SUBCONTRACT: (CashTransactionType.OUT, OutflowCategory.SUBCONTRACTOR_PAYMENT),
        ContractType.PURCHASE: (CashTransactionType.OUT, OutflowCategory.SUPPLIER_PAYMENT),
        ContractType.EQUIPMENT_RENTAL: (CashTransactionType.OUT, OutflowCategory.EQUIPMENT_RENTAL),
    }

    tx_type, category = CONTRACT_TX_MAP.get(
        contract.contract_type,
        (CashTransactionType.OUT, OutflowCategory.OTHER_EXPENSE)
    )

    return {
        'project_id': ipc.project_id,
        'tx_date': payment_date,
        'tx_type': tx_type,
        'category': category,
        'amount': ipc.net_amount or ipc.gross_amount,
        'description': (
            f'صدور موقت شماره {ipc.ipc_number} — '
            f'قرارداد {contract.contract_number or contract.counterparty}'
        ),
        'contract': contract,
        'counterparty': contract.counterparty,
        'is_forecast': False,
        'actual_date': payment_date,
        'updated_by': user,
        'is_deleted': False,
        'deleted_at': None,
    }


def _upsert_ipc_cash_transaction(ipc, user, payment_date=None):
    payment_date = payment_date or date.today()
    defaults = _ipc_cash_transaction_defaults(ipc, user, payment_date)
    existing = CashTransaction.objects.filter(ipc=ipc, is_deleted=False).first()
    if existing:
        for field, value in defaults.items():
            setattr(existing, field, value)
        existing.save()
    else:
        CashTransaction.objects.create(
            ipc=ipc,
            created_by=user,
            **defaults,
        )
    _invalidate(ipc.project_id)




@transaction.atomic
def create_ipc(project_id, contract, validated_data, user):
    """
    Creates a new draft Interim Payment Certificate (IPC).
    Automatically assigns the next sequential IPC number and triggers
    asynchronous auto-population of line items and deductions.
    """
    ipc = IPC.objects.create(
        project_id=project_id,
        contract=contract,
        ipc_number=next_ipc_number(contract.id),
        period_start=validated_data.get('period_start'),
        period_end=validated_data.get('period_end'),
        prepared_date=validated_data.get('prepared_date') or date.today(),
        notes=validated_data.get('notes', ''),
        created_by=user,
        updated_by=user,
    )
    try:
        from contracts.tasks import populate_ipc_async
        populate_ipc_async.delay(str(ipc.id))
    except Exception:
        auto_populate_ipc(ipc.id)
        apply_deductions(ipc.id)
    ipc.refresh_from_db()
    return ipc



@transaction.atomic
def update_ipc(ipc, validated_data, user):
    """
    Partially updates the header details of a draft IPC.
    Raises a validation error if the IPC is not in DRAFT status.
    """
    from rest_framework.exceptions import ValidationError
    if ipc.status != IPCStatus.DRAFT:
        raise ValidationError({'detail': 'Only draft IPCs can be edited.'})
    for field in ('period_start', 'period_end', 'prepared_date', 'notes'):
        if field in validated_data:
            setattr(ipc, field, validated_data[field])
    ipc.updated_by = user
    ipc.save()
    return ipc


@transaction.atomic
def auto_populate_ipc(ipc_id):
    """
    Automatically populates the items of an Interim Payment Certificate (IPC) based on
    the schedule of values (SoV) defined in its parent contract.
    It links each IPC item to a contract item, carrying over the cumulative quantities
    from the previous IPC to serve as the baseline for the current period's claim.
    Only allowed while draft — freezes gross after submit.
    """
    ipc = IPC.objects.get(pk=ipc_id)
    if ipc.status != IPCStatus.DRAFT:
        raise CodedValidationError(
            detail='IPC can only be populated while draft.',
            code='ipc_locked_after_submit',
        )
    contract = ipc.contract

    # ⚡ Bolt: Bulk fetch previous approved/paid IPCs and pre-aggregate previous quantities by contract item ID to prevent N+1 queries.
    previous_ipc_ids = list(
        IPC.objects.filter(
            contract=contract,
            ipc_number__lt=ipc.ipc_number,
            status__in=[IPCStatus.APPROVED, IPCStatus.PAID],
            is_deleted=False,
        ).values_list('id', flat=True)
    )

    prev_qty_map = {}
    if previous_ipc_ids:
        prev_totals = (
            IPCItem.objects.filter(
                ipc_id__in=previous_ipc_ids,
                is_deleted=False,
            )
            .values('contract_item_id')
            .annotate(total=Sum('qty_current'))
        )
        prev_qty_map = {row['contract_item_id']: row['total'] for row in prev_totals}

    from schedule.models import TechnicalApprovalLog
    from schedule.services.measurement_service import resolve_approval_log_quantity

    for item in contract.items.filter(is_deleted=False).select_related('unit', 'activity'):
        qty_previous = Decimal(str(prev_qty_map.get(item.id, Decimal('0')) or Decimal('0')))

        qty_current = Decimal('0')
        approval_log = None
        warning_code = ''
        warning_message = ''
        if item.activity_id and ipc.period_start and ipc.period_end:
            # CR-040-01 (R1 + R2): IPC monetization strictly requires an explicit, auditable
            # supervisor TechnicalApprovalLog with a verifiable quantity basis (never guessing
            # from a later changed ceiling, never auto-stamped, and never double-billing
            # previously finalized IPC quantities).
            latest_log = (
                TechnicalApprovalLog.objects.select_related('progress', 'measurement_version', 'progress__measurement_version')
                .filter(
                    activity_id=item.activity_id,
                    approved_by__isnull=False,
                    progress__activity_id=item.activity_id,
                    progress__report_date__gte=ipc.period_start,
                    progress__report_date__lte=ipc.period_end,
                )
                .exclude(basis='photo')
                .order_by('-progress__report_date', '-approved_at', '-id')
                .first()
            )
            earliest_before_log = (
                TechnicalApprovalLog.objects.select_related('progress', 'measurement_version', 'progress__measurement_version')
                .filter(
                    activity_id=item.activity_id,
                    approved_by__isnull=False,
                    progress__activity_id=item.activity_id,
                    progress__report_date__lt=ipc.period_start,
                )
                .exclude(basis='photo')
                .order_by('-progress__report_date', '-approved_at', '-id')
                .first()
            )

            claims_in_period = ActivityProgress.objects.filter(
                activity_id=item.activity_id,
                report_date__gte=ipc.period_start,
                report_date__lte=ipc.period_end,
            )
            if claims_in_period.exists() and (
                latest_log is None
                or latest_log.approved_progress is None
                or float(latest_log.approved_progress) == 0
            ):
                logger.warning(
                    'پیشرفت این فعالیت فاقد تأیید فنی مهندس ناظر است (activity: %s, contract_item: %s)',
                    item.activity_id, item.id,
                )

            if latest_log is not None and latest_log.approved_progress is not None:
                approved_cum_end, err_end = resolve_approval_log_quantity(latest_log)
                if approved_cum_end is None:
                    qty_current = Decimal('0')
                    warning_code = err_end or 'approval_basis_unverified'
                    warning_message = 'مبنای مقدار تأیید فنی ناظر قابل احراز نیست؛ نیازمند بررسی ممیزی است'
                    logger.warning(
                        'مبنای مقدار تأیید فنی ناظر قابل احراز نیست (activity: %s, log: %s)',
                        item.activity_id, latest_log.id,
                    )
                else:
                    approved_cum_before = Decimal('0')
                    before_unverified = False
                    if earliest_before_log is not None and earliest_before_log.approved_progress is not None:
                        resolved_before, err_before = resolve_approval_log_quantity(earliest_before_log)
                        if resolved_before is None:
                            before_unverified = True
                            warning_code = err_before or 'approval_basis_unverified'
                            warning_message = 'مبنای مقدار تأیید فنی دورهٔ قبل قابل احراز نیست؛ نیازمند بررسی ممیزی است'
                        else:
                            approved_cum_before = resolved_before

                    if before_unverified:
                        qty_current = Decimal('0')
                    else:
                        approval_log = latest_log
                        # Deduct already-billed finalized quantities and prior approved quantities ONCE.
                        already_accounted = max(qty_previous, approved_cum_before)
                        qty_current = max(approved_cum_end - already_accounted, Decimal('0'))
            else:
                qty_current = Decimal('0')
                if claims_in_period.exists():
                    warning_code = 'unapproved_progress'
                    warning_message = 'پیشرفت این فعالیت فاقد تأیید فنی مهندس ناظر است'

        unit_price = item.unit_price or Decimal('0')
        qty_cum = qty_previous + qty_current
        audit_user = ipc.updated_by or ipc.created_by
        defaults = {
            'description': item.description,
            'unit': (item.unit.unit_symbol or item.unit.unit_name) if item.unit_id else '',
            'unit_price': unit_price,
            'qty_previous': qty_previous,
            'qty_current': round(qty_current, 4),
            'qty_cumulative': qty_cum,
            'amount_current': unit_price * qty_current,
            'amount_cumulative': unit_price * qty_cum,
            'approved_progress_pct': (
                Decimal(str(float(approval_log.approved_progress) * 100))
                if approval_log is not None and approval_log.approved_progress is not None else None
            ),
            'technical_approval_at': approval_log.approved_at if approval_log is not None else None,
            'technical_approval_log': approval_log,
            'audit_warning_code': warning_code,
            'audit_warning_message': warning_message,
        }
        if audit_user:
            defaults['created_by'] = audit_user
            defaults['updated_by'] = audit_user
        IPCItem.objects.update_or_create(
            ipc=ipc,
            contract_item=item,
            defaults=defaults,
        )

    gross = IPCItem.objects.filter(ipc=ipc, is_deleted=False).aggregate(
        total=Sum('amount_current')
    )['total'] or Decimal('0')
    ipc.gross_amount = gross
    ipc.save(update_fields=['gross_amount', 'updated_at'])


@transaction.atomic
def apply_deductions(ipc_id):
    """
    Recalculates and applies standard automatic deductions (such as retention, tax, and
    advance payment recovery) to an IPC based on its contract's terms and the current
    gross amount claimed.
    It preserves manually entered deductions (e.g., material price differences) and
    updates the IPC's final net amount.
    """
    ipc = IPC.objects.get(pk=ipc_id)
    contract = ipc.contract
    gross = float(ipc_deduction_base(ipc))

    auto_types = ('retention', 'tax', 'insurance', 'advance_recovery')
    IPCDeduction.objects.filter(ipc=ipc, deduction_type__in=auto_types, is_deleted=False).update(
        is_deleted=True, deleted_at=timezone.now()
    )

    deductions = []

    if contract.retention_pct and float(contract.retention_pct) > 0:
        deductions.append(IPCDeduction(
            ipc=ipc,
            deduction_type='retention',
            amount=Decimal(str(gross * float(contract.retention_pct) / 100)),
            description=f'سپرده حسن انجام کار {contract.retention_pct}٪',
        ))

    if contract.tax_pct and float(contract.tax_pct) > 0:
        deductions.append(IPCDeduction(
            ipc=ipc,
            deduction_type='tax',
            amount=Decimal(str(gross * float(contract.tax_pct) / 100)),
            description=f'مالیات {contract.tax_pct}٪',
        ))

    if contract.insurance_pct and float(contract.insurance_pct) > 0:
        deductions.append(IPCDeduction(
            ipc=ipc,
            deduction_type='insurance',
            amount=Decimal(str(gross * float(contract.insurance_pct) / 100)),
            description=f'بیمه {contract.insurance_pct}٪',
        ))

    if contract.advance_payment_pct and float(contract.advance_payment_pct) > 0:
        advance_total = float(contract.effective_amount) * float(contract.advance_payment_pct) / 100
        already_recovered = IPCDeduction.objects.filter(
            ipc__contract=contract,
            ipc__status__in=[IPCStatus.APPROVED, IPCStatus.PAID],
            deduction_type='advance_recovery',
            ipc__is_deleted=False,
            is_deleted=False,
        ).exclude(ipc_id=ipc.id).aggregate(total=Sum('amount'))['total'] or Decimal('0')
        remaining = advance_total - float(already_recovered)
        if remaining > 0:
            recovery = min(gross * float(contract.advance_payment_pct) / 100, remaining)
            deductions.append(IPCDeduction(
                ipc=ipc,
                deduction_type='advance_recovery',
                amount=Decimal(str(recovery)),
                description='استهلاک پیش‌پرداخت',
            ))

    audit_user = ipc.updated_by or ipc.created_by
    for d in deductions:
        if audit_user:
            d.created_by = audit_user
            d.updated_by = audit_user

    IPCDeduction.objects.bulk_create(deductions)

    total_deductions = sum(float(d.amount) for d in deductions)
    manual = IPCDeduction.objects.filter(
        ipc=ipc, is_deleted=False, deduction_type='material_price_diff'
    ).aggregate(total=Sum('amount'))['total'] or Decimal('0')
    other_manual = IPCDeduction.objects.filter(
        ipc=ipc, is_deleted=False, deduction_type='other'
    ).aggregate(total=Sum('amount'))['total'] or Decimal('0')

    ipc.net_amount = Decimal(str(gross)) - Decimal(str(total_deductions)) - manual - other_manual
    ipc.save(update_fields=['net_amount', 'updated_at'])


def next_ipc_number(contract_id) -> int:
    """
    Determines the next sequential IPC number for a given contract.
    Returns 1 if no previous IPCs exist.
    """
    last = IPC.objects.filter(contract_id=contract_id, is_deleted=False).order_by('-ipc_number').first()
    return (last.ipc_number + 1) if last else 1


def next_change_number(contract_id) -> int:
    """
    Determines the next sequential change order number for a given contract.
    Returns 1 if no previous change orders exist.
    """
    from contracts.models import ChangeOrder

    last = ChangeOrder.objects.filter(contract_id=contract_id, is_deleted=False).order_by('-change_number').first()
    return (last.change_number + 1) if last else 1


@transaction.atomic
def submit_ipc(ipc, user):
    """
    Submits a draft IPC for approval.
    Freezes submitted_amount from gross_amount, transitions to SUBMITTED, publishes event.
    """
    if ipc.status != IPCStatus.DRAFT:
        raise CodedValidationError(
            detail='Only draft IPCs can be submitted.',
            code='ipc_not_submittable',
        )
    gross = Decimal(ipc.gross_amount or 0)
    if gross <= 0:
        raise CodedValidationError(
            detail='IPC gross amount must be greater than zero to submit.',
            code='ipc_gross_required',
        )
    ipc.status = IPCStatus.SUBMITTED
    ipc.submitted_date = date.today()
    ipc.submitted_amount = gross
    ipc.approved_amount = None
    ipc.approval_variance_note = ''
    ipc.rejection_reason = ''
    ipc.updated_by = user
    ipc.save()
    _publish_ipc_submitted(ipc)
    return ipc


@transaction.atomic
def approve_ipc(ipc, user, *, approved_amount=None, approval_variance_note='', planned_payment_date=None):
    """
    Approves a submitted IPC with distinct approved_amount (≤ submitted_amount).
    Recalculates deductions/net against approved amount. Does not record collections.
    """
    from datetime import timedelta

    from permissions.sod import assert_not_self_final_approve

    assert_not_self_final_approve(
        ipc.created_by_id,
        user,
        project=ipc.project,
        record_id=str(ipc.id),
        record_type='ipc',
    )

    if ipc.status not in (IPCStatus.SUBMITTED, IPCStatus.UNDER_REVIEW):
        raise CodedValidationError(
            detail='Only submitted IPCs can be approved.',
            code='ipc_not_approvable',
        )
    submitted = Decimal(ipc.submitted_amount if ipc.submitted_amount is not None else ipc.gross_amount or 0)
    if approved_amount is None:
        approved = submitted
    else:
        approved = Decimal(str(approved_amount))
    if approved < 0:
        raise CodedValidationError(
            detail='Approved amount cannot be negative.',
            code='approved_amount_invalid',
        )
    if approved > submitted:
        raise CodedValidationError(
            detail='Approved amount cannot exceed submitted amount.',
            code='approved_exceeds_submitted',
        )
    note = (approval_variance_note or '').strip()
    if approved < submitted and not note:
        raise CodedValidationError(
            detail='approval_variance_note is required when approved amount is less than submitted.',
            code='approval_variance_note_required',
        )

    ipc.status = IPCStatus.APPROVED
    ipc.approval_date = date.today()
    ipc.submitted_amount = submitted
    ipc.approved_amount = approved
    ipc.approval_variance_note = note
    if planned_payment_date is not None:
        ipc.planned_payment_date = planned_payment_date
    elif not ipc.planned_payment_date:
        ipc.planned_payment_date = date.today() + timedelta(days=30)
    ipc.updated_by = user
    ipc.save()
    apply_deductions(ipc.id)
    ipc.refresh_from_db()
    return ipc


@transaction.atomic
def pay_ipc(ipc, user, payment_date):
    """
    Marks an approved IPC as paid and records the actual payment date.
    Triggers the creation or update of a corresponding CashTransaction.
    """
    # Reload under the same lock used by collection writes. A caller may hold an
    # outdated approved instance, and payment must not bypass current approval.
    ipc = IPC.objects.select_for_update().get(pk=ipc.pk)
    if ipc.status not in (IPCStatus.APPROVED, IPCStatus.PAID):
        raise CodedValidationError(
            detail='Only approved IPCs can be paid.',
            code='ipc_not_payable',
        )
    # PAID permits the existing repeat-payment/update behavior without creating
    # another cash transaction; it cannot advance an unapproved IPC.
    ipc.status = IPCStatus.PAID
    ipc.actual_payment_date = payment_date
    ipc.updated_by = user
    ipc.save()
    _upsert_ipc_cash_transaction(ipc, user, payment_date)
    return ipc


@transaction.atomic
def reject_ipc(ipc, user, reason):
    """
    Rejects an IPC, reverting its status back to DRAFT.
    Clears submitted/approved snapshots so amounts can be edited again.
    """
    ipc.status = IPCStatus.DRAFT
    ipc.rejection_reason = reason
    ipc.submitted_amount = None
    ipc.approved_amount = None
    ipc.approval_variance_note = ''
    ipc.submitted_date = None
    ipc.approval_date = None
    ipc.updated_by = user
    ipc.save()
    return ipc


@transaction.atomic
def update_ipc_item(ipc, item, qty_current, user):
    """
    Updates the current period quantity for a specific IPC line item.
    Recalculates the item's cumulative quantities, amounts, and triggers
    a full recalculation of the IPC's gross amount and deductions.
    """
    if ipc.status != IPCStatus.DRAFT:
        raise CodedValidationError(
            detail='IPC line items can only be edited while draft.',
            code='ipc_locked_after_submit',
        )
    qty_current = Decimal(str(qty_current))
    item.qty_current = qty_current
    item.qty_cumulative = Decimal(str(item.qty_previous or 0)) + qty_current
    unit_price = Decimal(str(item.unit_price or 0))
    item.amount_current = unit_price * qty_current
    item.amount_cumulative = unit_price * item.qty_cumulative
    item.updated_by = user
    item.save()
    gross = IPCItem.objects.filter(ipc=ipc, is_deleted=False).aggregate(
        total=Sum('amount_current')
    )['total'] or 0
    ipc.gross_amount = gross
    ipc.save(update_fields=['gross_amount', 'updated_at'])
    apply_deductions(ipc.id)
    ipc.refresh_from_db()
    return ipc


@transaction.atomic
def add_manual_deduction(ipc, deduction_type, amount, description, user):
    """
    Adds a manual deduction (e.g., material price difference) to a draft IPC.
    Validates the deduction type and triggers a recalculation of the IPC's net amount.
    """
    if ipc.status != IPCStatus.DRAFT:
        raise ValueError('Deductions can only be edited on draft IPCs.')
    if deduction_type not in MANUAL_DEDUCTION_TYPES:
        raise ValueError('Only material_price_diff and other deductions can be added manually.')
    IPCDeduction.objects.create(
        ipc=ipc,
        deduction_type=deduction_type,
        amount=amount,
        description=description,
        created_by=user,
        updated_by=user,
    )
    apply_deductions(ipc.id)
    ipc.refresh_from_db()
    return ipc


@transaction.atomic
def update_manual_deduction(ipc, deduction, amount, description, user):
    """
    Updates an existing manual deduction on a draft IPC.
    Triggers a recalculation of the IPC's net amount.
    """
    if ipc.status != IPCStatus.DRAFT:
        raise ValueError('Deductions can only be edited on draft IPCs.')
    if amount is not None:
        deduction.amount = amount
    if description is not None:
        deduction.description = description
    deduction.updated_by = user
    deduction.save()
    apply_deductions(ipc.id)
    ipc.refresh_from_db()
    return ipc


@transaction.atomic
def delete_manual_deduction(ipc, deduction, user):
    """
    Soft-deletes a manual deduction from a draft IPC.
    Triggers a recalculation of the IPC's net amount.
    """
    if ipc.status != IPCStatus.DRAFT:
        raise ValueError('Deductions can only be edited on draft IPCs.')
    deduction.soft_delete(user=user)
    apply_deductions(ipc.id)
    ipc.refresh_from_db()
    return ipc
