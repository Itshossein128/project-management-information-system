"""Subcontractor risk and financial computation."""

from __future__ import annotations

from decimal import Decimal

from django.db.models import F, Sum

from contracts.models import IPC, IPCDeduction, IPCStatus
from subcontractors.models import Subcontractor, SubcontractorStatus, WarningType
from subcontractors.services.contract_links import contract_state

ZERO = Decimal('0')
SCORE_REASON = 'latest_score_below_6'
WARNING_REASON = 'unresolved_written_or_final_warning'
SUSPENDED_REASON = 'status_suspended'
PROGRESS_REASON = 'progress_behind_schedule'

REASON_MESSAGES = {
    SCORE_REASON: {
        'fa': 'آخرین نمره عملکرد کمتر از 6 است',
        'en': 'Latest performance score is below 6',
    },
    WARNING_REASON: {
        'fa': 'اخطار کتبی یا نهایی حل نشده دارد',
        'en': 'Has an unresolved written or final warning',
    },
    SUSPENDED_REASON: {
        'fa': 'وضعیت پیمانکار تعلیق است',
        'en': 'Subcontractor status is suspended',
    },
    PROGRESS_REASON: {
        'fa': 'پیشرفت بیش از 15٪ از برنامه عقب است',
        'en': 'Progress is more than 15% behind plan',
    },
}


def reason_message(code: str, language: str = 'fa') -> str:
    lang = 'en' if str(language).lower().startswith('en') else 'fa'
    entry = REASON_MESSAGES.get(code, {})
    return entry.get(lang) or entry.get('fa') or code


def localize_risk_reasons(reasons: list[str], language: str = 'fa') -> list[str]:
    return [reason_message(code, language) for code in reasons]


def _decimal(value) -> Decimal:
    if value is None:
        return ZERO
    if isinstance(value, Decimal):
        return value
    return Decimal(str(value))


def latest_score_record(sub: Subcontractor):
    valid = [row for row in sub.scores.all() if not row.is_deleted]
    if not valid:
        return None
    return max(valid, key=lambda row: (row.score_date, row.created_at, row.id))


def _empty_money():
    return {
        'total_billed': ZERO,
        'total_paid': ZERO,
        'outstanding': ZERO,
        'retention_held': ZERO,
        'advance_paid': ZERO,
        'advance_recovered': ZERO,
        'advance_remaining': ZERO,
        'effective_amount': None,
    }


def contract_effective_amount(contract):
    if contract is None:
        return None
    if contract.adjusted_amount is not None:
        return contract.adjusted_amount
    return contract.original_amount


def _advance_amount(contract, effective) -> Decimal:
    if effective is None:
        return ZERO
    pct = contract.advance_payment_pct or ZERO
    return (_decimal(effective) * _decimal(pct)) / Decimal('100')


def financial_summary(sub: Subcontractor) -> dict | None:
    if getattr(sub, '_financial_ready', False):
        return sub._financial_summary_cache
    if contract_state(sub) != 'linked':
        return None
    summaries = batch_financial_summaries([sub])
    return summaries.get(sub.id)


def batch_financial_summaries(subs: list[Subcontractor]) -> dict:
    """One aggregate pass for every linked contract in the result."""
    linked = []
    for sub in subs:
        state = getattr(sub, '_contract_state', None) or contract_state(sub)
        sub._contract_state = state
        if state != 'linked':
            sub._financial_ready = True
            sub._financial_summary_cache = None
            continue
        linked.append(sub)

    contract_ids = {sub.contract_id for sub in linked}
    billed_map = {}
    paid_map = {}
    retention_map = {}
    recovery_map = {}
    if contract_ids:
        ipcs = IPC.objects.filter(
            contract_id__in=contract_ids, project_id=F('contract__project_id'), is_deleted=False,
        )
        for row in (
            ipcs.filter(status__in=[IPCStatus.APPROVED, IPCStatus.PAID])
            .values('contract_id')
            .annotate(total=Sum('gross_amount'))
        ):
            billed_map[row['contract_id']] = _decimal(row['total'])
        for row in (
            ipcs.filter(status=IPCStatus.PAID)
            .values('contract_id')
            .annotate(total=Sum('net_amount'))
        ):
            paid_map[row['contract_id']] = _decimal(row['total'])
        for row in (
            IPCDeduction.objects.filter(
                ipc__in=ipcs,
                deduction_type='retention',
                is_deleted=False,
            )
            .values('ipc__contract_id')
            .annotate(total=Sum('amount'))
        ):
            retention_map[row['ipc__contract_id']] = _decimal(row['total'])
        for row in (
            IPCDeduction.objects.filter(
                ipc__in=ipcs,
                deduction_type='advance_recovery',
                is_deleted=False,
            )
            .values('ipc__contract_id')
            .annotate(total=Sum('amount'))
        ):
            recovery_map[row['ipc__contract_id']] = _decimal(row['total'])

    out = {}
    for sub in linked:
        contract = sub.contract
        effective = contract_effective_amount(contract)
        total_billed = billed_map.get(sub.contract_id, ZERO)
        total_paid = paid_map.get(sub.contract_id, ZERO)
        advance_paid = _advance_amount(contract, effective)
        advance_recovered = recovery_map.get(sub.contract_id, ZERO)
        summary = {
            'total_billed': total_billed,
            'total_paid': total_paid,
            'outstanding': total_billed - total_paid,
            'retention_held': retention_map.get(sub.contract_id, ZERO),
            'advance_paid': advance_paid,
            'advance_recovered': advance_recovered,
            'advance_remaining': max(advance_paid - advance_recovered, ZERO),
            'effective_amount': effective,
        }
        sub._financial_ready = True
        sub._financial_summary_cache = summary
        out[sub.id] = summary
    return out


def _activity_on_project(item, project_id) -> bool:
    activity = getattr(item, 'activity', None)
    if activity is None:
        return item.activity_id is None
    return str(activity.project_id) == str(project_id)


def _compute_risk_flag_with_data(sub: Subcontractor, latest_progresses_by_activity: dict, contract_items_by_contract: dict) -> tuple[bool, list[str]]:
    reasons = []
    latest = latest_score_record(sub)
    if latest and latest.overall_score is not None and latest.overall_score < Decimal('6'):
        reasons.append(SCORE_REASON)

    has_critical_warning = any(
        w.warning_type in (WarningType.WRITTEN, WarningType.FINAL, WarningType.CONTRACT_SUSPENSION)
        for w in sub.warnings.all()
        if not w.is_deleted and not w.resolved
    )
    if has_critical_warning:
        reasons.append(WARNING_REASON)

    if sub.status == SubcontractorStatus.SUSPENDED:
        reasons.append(SUSPENDED_REASON)

    if contract_state(sub) == 'linked':
        items = contract_items_by_contract.get(sub.contract_id)
        if items is None:
            items = [
                item for item in sub.contract.items.all()
                if not item.is_deleted and _activity_on_project(item, sub.project_id)
            ]
        else:
            items = [item for item in items if not item.is_deleted and _activity_on_project(item, sub.project_id)]
        activity_ids = [item.activity_id for item in items if item.activity_id is not None]
        for act_id in activity_ids:
            prog = latest_progresses_by_activity.get(act_id)
            if not prog:
                continue
            planned = _decimal(prog.planned_progress)
            actual = _decimal(prog.actual_progress)
            if planned - actual > Decimal('0.15'):
                reasons.append(PROGRESS_REASON)
                break

    return bool(reasons), reasons


def precalculate_risk_flags(subs: list[Subcontractor]) -> dict:
    from contracts.models import ContractItem
    from schedule.models import ActivityProgress

    activity_ids = set()
    contract_ids = {sub.contract_id for sub in subs if sub.contract_id and contract_state(sub) == 'linked'}
    contract_items_by_contract = {}
    if contract_ids:
        items = ContractItem.objects.filter(contract_id__in=contract_ids, is_deleted=False).select_related('activity')
        for item in items:
            contract_items_by_contract.setdefault(item.contract_id, []).append(item)
            if item.activity_id is not None:
                activity_ids.add(item.activity_id)

    latest_progresses_by_activity = {}
    if activity_ids:
        progresses = ActivityProgress.objects.filter(activity_id__in=activity_ids).order_by('activity_id', '-report_date')
        for prog in progresses:
            if prog.activity_id not in latest_progresses_by_activity:
                latest_progresses_by_activity[prog.activity_id] = prog

    return {
        sub.id: _compute_risk_flag_with_data(sub, latest_progresses_by_activity, contract_items_by_contract)
        for sub in subs
    }


def compute_risk_flag(sub: Subcontractor) -> tuple[bool, list[str]]:
    if hasattr(sub, '_risk_cache'):
        return sub._risk_cache
    return precalculate_risk_flags([sub]).get(sub.id, (False, []))


def _ordered_scored(sub: Subcontractor):
    valid = [
        row for row in sub.scores.all()
        if not row.is_deleted and row.overall_score is not None
    ]
    valid.sort(key=lambda row: (row.score_date, row.created_at, row.id), reverse=True)
    return valid


def score_trend(sub: Subcontractor) -> str:
    recent = _ordered_scored(sub)[:3]
    if len(recent) < 2:
        return 'stable'
    newest = recent[0].overall_score
    oldest = recent[-1].overall_score
    if newest > oldest + Decimal('0.2'):
        return 'improving'
    if newest < oldest - Decimal('0.2'):
        return 'declining'
    return 'stable'


def average_overall_score(sub: Subcontractor):
    scores = [row.overall_score for row in sub.scores.all() if not row.is_deleted and row.overall_score is not None]
    if not scores:
        return None
    return sum(scores, ZERO) / Decimal(len(scores))
