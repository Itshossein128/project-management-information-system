"""Shared measurement readiness evaluation and atomic approval gates (Spec 040, CR-040-01).

Single source of truth used by:
- Unit report activity serializers & section endpoints (readiness metadata)
- Unit report final approval (`approve_unit_report`)
- Consolidated daily report activity serializers (readiness metadata)
- Consolidated daily report final approval (`approve_report`)
- Progress recalculation (`recalculate_activity_progress`) unit conversion
"""
from __future__ import annotations

from collections import defaultdict
from decimal import Decimal
from typing import Any

from django.db.models import Q

from schedule.models import ActivityMeasurementVersion, MeasurementMethod
from schedule.services.measurement_service import (
    _snapshot_basis_error,
    effective_total_quantity,
    exceeds_quantity_ceiling,
    get_current_approved_version,
    normalize_method,
)

UNIT_ALIASES: dict[str, str] = {
    'm³': 'm3',
    'm3': 'm3',
    'cu.m': 'm3',
    'cum': 'm3',
    'cubic meter': 'm3',
    'cubic meters': 'm3',
    'متر مکعب': 'm3',
    'مترمکعب': 'm3',
    'l': 'l',
    'liter': 'l',
    'litre': 'l',
    'liters': 'l',
    'لیتر': 'l',
    'm²': 'm2',
    'm2': 'm2',
    'sq.m': 'm2',
    'sqm': 'm2',
    'square meter': 'm2',
    'square meters': 'm2',
    'متر مربع': 'm2',
    'مترمربع': 'm2',
    'm': 'm',
    'meter': 'm',
    'metre': 'm',
    'meters': 'm',
    'متر': 'm',
    'متر طول': 'm',
    'مترطول': 'm',
    'cm': 'cm',
    'سانتی‌متر': 'cm',
    'سانتیمتر': 'cm',
    'mm': 'mm',
    'میلی‌متر': 'mm',
    'میلیمتر': 'mm',
    'km': 'km',
    'کیلومتر': 'km',
    'kg': 'kg',
    'کیلوگرم': 'kg',
    'کیلو': 'kg',
    'g': 'g',
    'گرم': 'g',
    'ton': 'ton',
    'tonne': 'ton',
    't': 'ton',
    'تن': 'ton',
    'ea': 'ea',
    'no': 'ea',
    'no.': 'ea',
    'pcs': 'ea',
    'pc': 'ea',
    'piece': 'ea',
    'pieces': 'ea',
    'unit': 'ea',
    'item': 'ea',
    'point': 'ea',
    'عدد': 'ea',
    'تعداد': 'ea',
    'نقطه': 'ea',
    'شاخه': 'ea',
    'حلقه': 'ea',
}

UNIT_DIMENSIONS: dict[str, tuple[str, Decimal]] = {
    'm3': ('volume', Decimal('1')),
    'l': ('volume', Decimal('0.001')),
    'm2': ('area', Decimal('1')),
    'mm': ('length', Decimal('0.001')),
    'cm': ('length', Decimal('0.01')),
    'm': ('length', Decimal('1')),
    'km': ('length', Decimal('1000')),
    'g': ('mass', Decimal('0.001')),
    'kg': ('mass', Decimal('1')),
    'ton': ('mass', Decimal('1000')),
    'ea': ('count', Decimal('1')),
}

READINESS_LABELS: dict[str, str] = {
    'ready': 'آماده تأیید',
    'pending_measurement_approval': 'در انتظار تأیید روش اندازه‌گیری',
    'unit_mismatch': 'ناسازگاری واحد اندازه‌گیری',
    'invalid_milestone_reference': 'نقطه عطف نامعتبر',
    'exceeds_ceiling': 'عبور از سقف ۱۰۰٪ مصوب',
    'unlinked': 'بدون اتصال به فعالیت WBS',
}


def normalize_unit_token(raw: str | None) -> str:
    if not raw:
        return ''
    cleaned = ' '.join(str(raw).strip().lower().split())
    return UNIT_ALIASES.get(cleaned, cleaned)


def expected_unit_candidates(activity, version: ActivityMeasurementVersion) -> tuple[list[str], str]:
    """Return normalized acceptable unit tokens and a display label for the approved basis."""
    snapshot = version.basis_snapshot or {}
    raw_labels: list[str] = []
    if snapshot.get('unit_symbol'):
        raw_labels.append(str(snapshot['unit_symbol']).strip())
    unit_id = snapshot.get('unit_id')
    if unit_id:
        from master_data.models import Unit

        unit_obj = Unit.objects.filter(pk=unit_id).first()
        if unit_obj is not None:
            if unit_obj.unit_symbol:
                raw_labels.append(unit_obj.unit_symbol.strip())
            if unit_obj.unit_name:
                raw_labels.append(unit_obj.unit_name.strip())
    if not raw_labels and getattr(activity, 'unit_id', None):
        unit_obj = activity.unit
        if unit_obj is not None:
            if unit_obj.unit_symbol:
                raw_labels.append(unit_obj.unit_symbol.strip())
            if unit_obj.unit_name:
                raw_labels.append(unit_obj.unit_name.strip())

    seen: list[str] = []
    for label in raw_labels:
        token = normalize_unit_token(label)
        if token and token not in seen:
            seen.append(token)
    display = raw_labels[0] if raw_labels else ''
    return seen, display


def convert_quantity_to_basis_unit(
    quantity: Decimal,
    reported_unit: str | None,
    activity,
    version: ActivityMeasurementVersion,
) -> tuple[Decimal | None, str]:
    """Convert ``quantity`` from ``reported_unit`` to the approved basis unit.

    Returns ``(converted_quantity, expected_display)``; ``converted_quantity`` is
    ``None`` when ``reported_unit`` is specified and incompatible with the
    approved basis unit.
    """
    candidates, expected_display = expected_unit_candidates(activity, version)
    rep = normalize_unit_token(reported_unit)
    if not rep or not candidates:
        return quantity, expected_display
    if rep in candidates:
        return quantity, expected_display
    rep_dim = UNIT_DIMENSIONS.get(rep)
    if rep_dim is not None:
        for exp in candidates:
            exp_dim = UNIT_DIMENSIONS.get(exp)
            if exp_dim is not None and exp_dim[0] == rep_dim[0]:
                return (quantity * rep_dim[1]) / exp_dim[1], expected_display
    return None, expected_display


def _valid_milestone_tokens(version: ActivityMeasurementVersion) -> set[str]:
    milestones = (version.basis_snapshot or {}).get('milestones') or []
    valid: set[str] = set()
    for idx, milestone in enumerate(milestones):
        valid.add(str(idx))
        name = str(milestone.get('name') or '').strip()
        if name:
            valid.add(name)
    return valid


def _prior_approved_quantity_for_daily_report(
    project_id,
    activity,
    version: ActivityMeasurementVersion,
    *,
    exclude_daily_report_id=None,
    exclude_supersedes_id=None,
) -> Decimal:
    from field_reports.models import DailyReportActivity, ReportStatus

    qs = DailyReportActivity.objects.filter(
        report__project_id=project_id,
        report__status=ReportStatus.APPROVED,
        report__is_current=True,
        report__is_deleted=False,
        activity_ref=activity,
        is_deleted=False,
        quantity_measured=True,
    )
    if exclude_daily_report_id is not None:
        qs = qs.exclude(report_id=exclude_daily_report_id)
    if exclude_supersedes_id is not None:
        qs = qs.exclude(report_id=exclude_supersedes_id)

    total = Decimal('0')
    for row in qs.only('quantity', 'unit'):
        if row.quantity is None:
            continue
        converted, _ = convert_quantity_to_basis_unit(Decimal(str(row.quantity)), row.unit, activity, version)
        total += converted if converted is not None else Decimal(str(row.quantity))
    return total


def _prior_approved_quantity_for_unit_report(
    project_id,
    activity,
    version: ActivityMeasurementVersion,
    *,
    exclude_sub_report_id=None,
    exclude_lineage_id=None,
) -> Decimal:
    """Sum prior approved quantities across approved DailyReports and non-aggregated approved unit reports."""
    from field_reports.models import DailyReportActivity, ReportStatus
    from sub_reports.models import DisciplineSubReportActivity, SubReportStatus

    dr_qs = DailyReportActivity.objects.filter(
        report__project_id=project_id,
        report__status=ReportStatus.APPROVED,
        report__is_current=True,
        report__is_deleted=False,
        activity_ref=activity,
        is_deleted=False,
        quantity_measured=True,
    )
    if exclude_sub_report_id is not None:
        dr_qs = dr_qs.exclude(source_sub_report_id=exclude_sub_report_id)

    total = Decimal('0')
    covered_sub_report_ids: set = set()
    for row in dr_qs.only('quantity', 'unit', 'source_sub_report_id'):
        if row.source_sub_report_id is not None:
            covered_sub_report_ids.add(row.source_sub_report_id)
        if row.quantity is None:
            continue
        converted, _ = convert_quantity_to_basis_unit(Decimal(str(row.quantity)), row.unit, activity, version)
        total += converted if converted is not None else Decimal(str(row.quantity))

    sr_qs = DisciplineSubReportActivity.objects.filter(
        sub_report__project_id=project_id,
        sub_report__status=SubReportStatus.APPROVED,
        sub_report__is_current=True,
        sub_report__is_deleted=False,
        activity_ref=activity,
        is_deleted=False,
    )
    if exclude_sub_report_id is not None:
        sr_qs = sr_qs.exclude(sub_report_id=exclude_sub_report_id)
    if exclude_lineage_id is not None:
        sr_qs = sr_qs.exclude(sub_report__lineage_id=exclude_lineage_id)
    if covered_sub_report_ids:
        sr_qs = sr_qs.exclude(sub_report_id__in=covered_sub_report_ids)

    for row in sr_qs.only('quantity', 'unit'):
        if row.quantity is None:
            continue
        converted, _ = convert_quantity_to_basis_unit(Decimal(str(row.quantity)), row.unit, activity, version)
        total += converted if converted is not None else Decimal(str(row.quantity))
    return total


def _blocker_payload(
    *,
    row,
    activity,
    code: str,
    message: str,
    next_action: str,
    correction_path: str,
    owner: str,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        'row_id': str(getattr(row, 'id', '') or ''),
        'row_number': getattr(row, 'row_number', None),
        'activity_id': str(activity.id) if activity is not None else None,
        'activity_code': getattr(activity, 'activity_code', '') if activity is not None else '',
        'activity_name': getattr(activity, 'activity_name', '') if activity is not None else '',
        'code': code,
        'message': message,
        'next_action': next_action,
        'correction_path': correction_path,
        'owner': owner,
        'entered_quantity': float(row.quantity) if getattr(row, 'quantity', None) is not None else None,
        'entered_unit': getattr(row, 'unit', '') or '',
    }
    if extra:
        payload.update(extra)
    return payload


def _evaluate_report_rows(
    rows: list,
    *,
    project_id,
    scope: str,
    report_obj=None,
) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    """Evaluate measurement readiness and approval blockers for all rows in a report."""
    row_results: dict[str, dict[str, Any]] = {}
    all_blockers: list[dict[str, Any]] = []

    # Cache per-activity lookup for the report evaluation pass
    version_cache: dict[str, ActivityMeasurementVersion | None] = {}
    prior_cache: dict[str, Decimal] = {}
    report_running_qty: dict[str, Decimal] = defaultdict(lambda: Decimal('0'))
    rows_by_activity: dict[str, list] = defaultdict(list)

    # First pass: evaluate non-ceiling checks and collect per-activity totals
    preliminary_converted: dict[str, Decimal] = {}
    preliminary_blockers: dict[str, list[dict[str, Any]]] = defaultdict(list)
    preliminary_status: dict[str, str] = {}

    for row in rows:
        row_key = str(getattr(row, 'id', id(row)))
        activity = getattr(row, 'activity_ref', None)
        if activity is None:
            row_results[row_key] = {
                'measurement_readiness_status': 'unlinked',
                'measurement_readiness_label': READINESS_LABELS['unlinked'],
                'next_action': '',
                'next_action_code': None,
                'next_action_owner': None,
                'approval_blockers': [],
            }
            continue

        aid = str(activity.id)
        if aid not in version_cache:
            version_cache[aid] = get_current_approved_version(activity)
        version = version_cache[aid]

        if version is None:
            blocker = _blocker_payload(
                row=row,
                activity=activity,
                code='measurement_not_approved',
                message='روش اندازه‌گیری این فعالیت هنوز تأیید نشده است.',
                next_action='تعیین و تأیید روش اندازه‌گیری فعالیت توسط دفتر فنی',
                correction_path='measurement_approval',
                owner='technical_office',
            )
            preliminary_blockers[row_key].append(blocker)
            preliminary_status[row_key] = 'pending_measurement_approval'
            continue

        basis_err = _snapshot_basis_error(version.basis_snapshot)
        if basis_err:
            blocker = _blocker_payload(
                row=row,
                activity=activity,
                code='incomplete_measurement_basis',
                message=basis_err,
                next_action='تکمیل و تأیید مجدد مبنای اندازه‌گیری فعالیت توسط دفتر فنی',
                correction_path='measurement_approval',
                owner='technical_office',
            )
            preliminary_blockers[row_key].append(blocker)
            preliminary_status[row_key] = 'pending_measurement_approval'
            continue

        method = normalize_method(version.method)
        if method == MeasurementMethod.QUANTITY_BASED:
            raw_qty = getattr(row, 'quantity', None)
            qty_decimal = Decimal(str(raw_qty)) if raw_qty is not None else Decimal('0')
            converted, expected_display = convert_quantity_to_basis_unit(
                qty_decimal, getattr(row, 'unit', None), activity, version,
            )
            if converted is None:
                blocker = _blocker_payload(
                    row=row,
                    activity=activity,
                    code='measurement_unit_mismatch',
                    message=(
                        f'واحد واردشده («{getattr(row, "unit", "")}») با واحد مصوب روش اندازه‌گیری '
                        f'(«{expected_display}») سازگار نیست.'
                    ),
                    next_action=f'اصلاح واحد ردیف مطابق واحد مصوب («{expected_display}») از مسیر رد و ویرایش گزارش',
                    correction_path='reject_and_edit_row',
                    owner='site_engineer',
                    extra={'expected_unit': expected_display},
                )
                preliminary_blockers[row_key].append(blocker)
                preliminary_status[row_key] = 'unit_mismatch'
                continue

            preliminary_converted[row_key] = converted
            report_running_qty[aid] += converted
            rows_by_activity[aid].append((row_key, row, activity, version))
            preliminary_status[row_key] = 'ready'
        elif method == MeasurementMethod.WEIGHTED_MILESTONES:
            achieved = getattr(row, 'achieved_milestones', None) or []
            valid_tokens = _valid_milestone_tokens(version)
            invalid_items = [str(item) for item in achieved if str(item) not in valid_tokens]
            if invalid_items:
                blocker = _blocker_payload(
                    row=row,
                    activity=activity,
                    code='invalid_milestone_reference',
                    message=f'نقطه عطف انتخاب‌شده ({", ".join(invalid_items)}) در روش اندازه‌گیری مصوب تعریف نشده است.',
                    next_action='اصلاح نقاط عطف ردیف مطابق روش اندازه‌گیری مصوب',
                    correction_path='reject_and_edit_row',
                    owner='site_engineer',
                    extra={'invalid_milestones': invalid_items},
                )
                preliminary_blockers[row_key].append(blocker)
                preliminary_status[row_key] = 'invalid_milestone_reference'
            else:
                preliminary_status[row_key] = 'ready'
        else:
            preliminary_status[row_key] = 'ready'

    # Second pass: check 100% ceiling for quantity-based activities
    for aid, entries in rows_by_activity.items():
        _, _, activity, version = entries[0]
        total_ceiling = effective_total_quantity(activity, version)
        if total_ceiling is None or total_ceiling <= 0:
            for row_key, row, act, _ in entries:
                blocker = _blocker_payload(
                    row=row,
                    activity=act,
                    code='incomplete_measurement_basis',
                    message='مقدار کل مصوب برای این فعالیت تعریف نشده است.',
                    next_action='تکمیل مقدار کل در روش اندازه‌گیری فعالیت توسط دفتر فنی',
                    correction_path='measurement_approval',
                    owner='technical_office',
                )
                preliminary_blockers[row_key].append(blocker)
                preliminary_status[row_key] = 'pending_measurement_approval'
            continue

        if aid not in prior_cache:
            if scope == 'daily_report':
                prior_cache[aid] = _prior_approved_quantity_for_daily_report(
                    project_id,
                    activity,
                    version,
                    exclude_daily_report_id=getattr(report_obj, 'id', None),
                    exclude_supersedes_id=getattr(report_obj, 'supersedes_id', None),
                )
            else:
                prior_cache[aid] = _prior_approved_quantity_for_unit_report(
                    project_id,
                    activity,
                    version,
                    exclude_sub_report_id=getattr(report_obj, 'id', None),
                    exclude_lineage_id=getattr(report_obj, 'lineage_id', None),
                )

        prior_qty = prior_cache[aid]
        current_qty = report_running_qty[aid]
        if current_qty > 0 and exceeds_quantity_ceiling(prior_qty + current_qty, total_ceiling):
            for row_key, row, act, _ in entries:
                if preliminary_converted.get(row_key, Decimal('0')) <= 0:
                    continue
                blocker = _blocker_payload(
                    row=row,
                    activity=act,
                    code='progress_exceeds_100',
                    message='مجموع پیشرفت نمی‌تواند از ۱۰۰٪ بیشتر شود؛ لطفاً مقادیر اصلاح شوند',
                    next_action=(
                        'رد گزارش برای اصلاح مقدار ردیف یا ثبت و تأیید تغییر مقدار کل (ActivityQuantityChange)'
                    ),
                    correction_path='reject_and_edit_or_quantity_change',
                    owner='site_engineer',
                    extra={
                        'approved_total_quantity': float(total_ceiling),
                        'prior_approved_quantity': float(prior_qty),
                        'proposed_cumulative_quantity': float(prior_qty + current_qty),
                    },
                )
                preliminary_blockers[row_key].append(blocker)
                preliminary_status[row_key] = 'exceeds_ceiling'

    # Assemble per-row metadata and report-level blocker list
    next_action_code_map = {
        'measurement_not_approved': 'technical_office_approve_measurement',
        'incomplete_measurement_basis': 'technical_office_approve_measurement',
        'measurement_unit_mismatch': 'fix_row_unit',
        'invalid_milestone_reference': 'fix_row_milestones',
        'progress_exceeds_100': 'fix_row_quantity_or_request_quantity_change',
    }

    for row in rows:
        row_key = str(getattr(row, 'id', id(row)))
        if row_key in row_results:
            continue
        blockers = preliminary_blockers.get(row_key, [])
        status_key = preliminary_status.get(row_key, 'ready')
        if blockers:
            primary = blockers[0]
            row_results[row_key] = {
                'measurement_readiness_status': status_key,
                'measurement_readiness_label': READINESS_LABELS.get(status_key, status_key),
                'next_action': primary['next_action'],
                'next_action_code': next_action_code_map.get(primary['code']),
                'next_action_owner': primary['owner'],
                'approval_blockers': blockers,
            }
            all_blockers.extend(blockers)
        else:
            row_results[row_key] = {
                'measurement_readiness_status': 'ready',
                'measurement_readiness_label': READINESS_LABELS['ready'],
                'next_action': '',
                'next_action_code': None,
                'next_action_owner': None,
                'approval_blockers': [],
            }

    return row_results, all_blockers


def evaluate_single_row_readiness(row, *, report=None, scope: str = 'unit_report') -> dict[str, Any]:
    """Evaluate readiness metadata for one activity row (unit report or daily report)."""
    if report is None:
        report = getattr(row, 'sub_report', None) if scope == 'unit_report' else getattr(row, 'report', None)
    project_id = getattr(report, 'project_id', None) or getattr(getattr(row, 'activity_ref', None), 'project_id', None)
    if report is not None and scope == 'unit_report':
        rows = list(
            report.activities.filter(is_deleted=False)
            .select_related('activity_ref__unit')
            .order_by('row_number', 'id')
        )
        if not any(r.pk == row.pk for r in rows):
            rows.append(row)
    elif report is not None and scope == 'daily_report':
        rows = list(
            report.activities.filter(is_deleted=False)
            .select_related('activity_ref__unit')
            .order_by('id')
        )
        if not any(r.pk == row.pk for r in rows):
            rows.append(row)
    else:
        rows = [row]

    row_results, _ = _evaluate_report_rows(rows, project_id=project_id, scope=scope, report_obj=report)
    return row_results.get(
        str(getattr(row, 'id', id(row))),
        {
            'measurement_readiness_status': 'unlinked',
            'measurement_readiness_label': READINESS_LABELS['unlinked'],
            'next_action': '',
            'next_action_code': None,
            'next_action_owner': None,
            'approval_blockers': [],
        },
    )


def evaluate_unit_report_measurement_readiness(report) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    rows = list(
        report.activities.filter(is_deleted=False)
        .select_related('activity_ref__unit')
        .order_by('row_number', 'id')
    )
    return _evaluate_report_rows(rows, project_id=report.project_id, scope='unit_report', report_obj=report)


def evaluate_daily_report_measurement_readiness(report) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    rows = list(
        report.activities.filter(is_deleted=False)
        .select_related('activity_ref__unit')
        .order_by('id')
    )
    return _evaluate_report_rows(rows, project_id=report.project_id, scope='daily_report', report_obj=report)


def build_approval_rejection_detail(blockers: list[dict[str, Any]]) -> tuple[str, dict[str, Any]]:
    """Build stable machine code + structured error payload for approval rejection."""
    primary = blockers[0]
    code = primary['code']
    message = primary['message']
    return code, {
        'detail': message,
        'code': code,
        'blocking_rows': blockers,
    }
