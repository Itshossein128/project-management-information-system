"""Labor productivity = executed quantity / labor hours."""

from __future__ import annotations

from collections import defaultdict

from django.db.models import Q, Sum

from cost_control.models import Budget
from field_reports.models import DailyReportActivity, DailyReportLabor
from field_reports.services.correction_service import official_approved_reports
from field_reports.services.man_hours import compute_report_labor_man_hours

def _effective_work_hours(row) -> float | None:
    if row.report_id is not None:
        actual = compute_report_labor_man_hours(
            row.report, shift_1_count=row.shift_1_count, shift_2_count=row.shift_2_count,
            shift_3_count=row.shift_3_count, total_count=row.total_count, overtime_hours=row.overtime_hours,
        )
        return float(actual) if actual is not None else None
    if row.work_hours is None:
        return None
    return float(row.work_hours) + float(row.overtime_hours or 0)


def _add_hours(total, hours):
    return None if total is None or hours is None else total + hours


def _rounded(hours, digits=2):
    return None if hours is None else round(hours, digits)


def _labor_queryset(project_id, date_from=None, date_to=None):
    qs = DailyReportLabor.objects.filter(is_deleted=False).filter(
        Q(report_id__in=official_approved_reports(project_id).values('pk'))
        | Q(project_id=project_id, report__isnull=True)
    )
    if date_from:
        qs = qs.filter(
            Q(report_date__gte=date_from) | Q(report__report_date__gte=date_from)
        )
    if date_to:
        qs = qs.filter(Q(report_date__lte=date_to) | Q(report__report_date__lte=date_to))
    return qs.select_related('report').prefetch_related('report__worked_shifts')


def _activity_qty_queryset(project_id, date_from=None, date_to=None, activity_id=None):
    qs = DailyReportActivity.objects.filter(
        is_deleted=False,
        report_id__in=official_approved_reports(project_id).values('pk'),
        quantity_measured=True,
        activity_ref__isnull=False,
    )
    if date_from:
        qs = qs.filter(report__report_date__gte=date_from)
    if date_to:
        qs = qs.filter(report__report_date__lte=date_to)
    if activity_id:
        qs = qs.filter(activity_ref_id=activity_id)
    return qs


def _planned_man_days(project_id, activity_id=None):
    """Budget labor amount as proxy; returns None if no budget rows."""
    qs = Budget.objects.filter(project_id=project_id, cost_category='labor', is_deleted=False)
    if activity_id:
        qs = qs.filter(activity_id=activity_id)
    total = qs.aggregate(total=Sum('budget_amount'))['total']
    if total is None:
        return None
    return float(total)


def _allocate_labor_to_activities(project_id, labor_rows, date_from, date_to, activity_id):
    """
    Allocate labor hours / headcount to activities.

    Labor rows are not activity-linked (Shiraz grid). Hours on a daily report are
    split across measured activities on that report by executed-qty share.
    Standalone labor (no report) is split across all activities by total qty share.
    """
    hours_by_report: dict = defaultdict(float)
    headcount_by_report: dict = defaultdict(float)
    orphan_hours = 0.0
    orphan_headcount = 0.0
    for row, hours in labor_rows:
        headcount = float(row.total_count or 0)
        if row.report_id:
            hours_by_report[row.report_id] = _add_hours(hours_by_report[row.report_id], hours)
            headcount_by_report[row.report_id] += headcount
        else:
            orphan_hours = _add_hours(orphan_hours, hours)
            orphan_headcount += headcount

    qty_rows = list(
        _activity_qty_queryset(project_id, date_from, date_to, activity_id).values(
            'report_id',
            'activity_ref_id',
            'activity_ref__activity_code',
            'activity_ref__activity_name',
            'quantity',
        )
    )

    qty_by_report_activity: dict[tuple, float] = defaultdict(float)
    meta_by_activity: dict = {}
    qty_by_report: dict = defaultdict(float)
    total_qty = 0.0

    for row in qty_rows:
        act_id = row['activity_ref_id']
        qty = float(row['quantity'] or 0)
        qty_by_report_activity[(row['report_id'], act_id)] += qty
        qty_by_report[row['report_id']] += qty
        total_qty += qty
        meta_by_activity[act_id] = {
            'activity_code': row['activity_ref__activity_code'],
            'activity_name': row['activity_ref__activity_name'],
        }

    allocated_hours: dict = defaultdict(float)
    allocated_headcount: dict = defaultdict(float)
    executed_by_activity: dict = defaultdict(float)

    for (report_id, act_id), qty in qty_by_report_activity.items():
        executed_by_activity[act_id] += qty
        report_qty = qty_by_report.get(report_id) or 0
        if report_qty <= 0:
            continue
        share = qty / report_qty
        hours = hours_by_report.get(report_id, 0.0)
        if share:
            allocated_hours[act_id] = _add_hours(allocated_hours[act_id], None if hours is None else hours * share)
        allocated_headcount[act_id] += headcount_by_report.get(report_id, 0.0) * share

    if orphan_hours is None or orphan_hours or orphan_headcount:
        if total_qty > 0:
            for act_id, qty in executed_by_activity.items():
                share = qty / total_qty
                if share:
                    allocated_hours[act_id] = _add_hours(
                        allocated_hours[act_id], None if orphan_hours is None else orphan_hours * share,
                    )
                allocated_headcount[act_id] += orphan_headcount * share
        elif len(meta_by_activity) == 1:
            only_id = next(iter(meta_by_activity))
            allocated_hours[only_id] = _add_hours(allocated_hours[only_id], orphan_hours)
            allocated_headcount[only_id] += orphan_headcount

    return allocated_hours, allocated_headcount, executed_by_activity, meta_by_activity


def labor_productivity_report(
    project_id,
    *,
    date_from=None,
    date_to=None,
    activity_id=None,
    group_by='activity',
):
    labor_rows = [
        (row, _effective_work_hours(row)) for row in _labor_queryset(project_id, date_from, date_to)
    ]
    total_labor_hours = 0.0
    for _, hours in labor_rows:
        total_labor_hours = _add_hours(total_labor_hours, hours)

    if group_by in ('job_title', 'discipline'):
        groups = defaultdict(lambda: {'labor_hours': 0.0, 'person_shifts': 0})
        for row, hours in labor_rows:
            key = row.job_title if group_by == 'job_title' else row.labor_category
            group = groups[key]
            group['labor_hours'] = _add_hours(group['labor_hours'], hours)
            group['person_shifts'] += row.total_count or 0
        rows = []
        for key, group in sorted(groups.items()):
            hours, count = group['labor_hours'], group['person_shifts']
            rows.append({
                group_by: key,
                'labor_hours': _rounded(hours),
                'person_shifts': count,
                'headcount_days': count,  # Legacy field name for existing clients.
                'hours_per_headcount': round(hours / count, 4) if hours is not None and count else None,
                'productivity_index': None,
            })
        return {
            'group_by': group_by,
            'counting_basis': 'row_headcount_sum',
            'total_labor_hours': _rounded(total_labor_hours),
            'rows': rows,
        }

    allocated_hours, allocated_headcount, executed_by_activity, meta_by_activity = (
        _allocate_labor_to_activities(project_id, labor_rows, date_from, date_to, activity_id)
    )

    rows = []
    for act_id, executed in executed_by_activity.items():
        if activity_id and str(act_id) != str(activity_id):
            continue
        hours = allocated_hours.get(act_id, 0.0)
        productivity = round(executed / hours, 4) if hours is not None and hours > 0 and executed > 0 else None
        meta = meta_by_activity.get(act_id, {})
        rows.append(
            {
                'activity_id': str(act_id),
                'activity_code': meta.get('activity_code'),
                'activity_name': meta.get('activity_name'),
                'executed_qty': executed,
                'labor_hours': _rounded(hours),
                'productivity_index': productivity,
                'planned_budget_labor': _planned_man_days(project_id, act_id),
                'person_shifts': round(allocated_headcount.get(act_id, 0.0), 2),
                'actual_man_days': round(allocated_headcount.get(act_id, 0.0), 2),  # Legacy alias.
            }
        )
    rows.sort(key=lambda r: (r['activity_code'] or '', r['activity_name'] or ''))

    project_executed = float(sum(executed_by_activity.values()))
    return {
        'group_by': 'activity',
        'counting_basis': 'row_headcount_sum',
        'total_labor_hours': _rounded(total_labor_hours),
        'total_executed_qty': project_executed,
        'project_productivity_index': round(project_executed / total_labor_hours, 4)
        if total_labor_hours is not None and total_labor_hours > 0 and project_executed > 0
        else None,
        'rows': rows,
    }
