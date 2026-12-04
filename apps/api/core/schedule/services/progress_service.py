"""Project progress aggregation and S-curve data."""

from __future__ import annotations

import json
import logging
from datetime import date, timedelta

import redis
from django.conf import settings

from field_reports.models import DailyReport, ReportStatus
from projects.models import Activity, ActivityStatus
from schedule.models import ActivityMeasurementDefinition, ActivityProgress

logger = logging.getLogger(__name__)

S_CURVE_TTL = 3600

# Module 5: activities more than 5% behind schedule are flagged.
BEHIND_SCHEDULE_THRESHOLD = 0.05


def is_activity_behind(
    planned: float,
    actual: float,
    *,
    threshold: float = BEHIND_SCHEDULE_THRESHOLD,
) -> bool:
    """True when lag (planned − actual) exceeds the Module 5 threshold."""
    return (planned - actual) > threshold


def _redis_client():
    return redis.from_url(settings.CELERY_BROKER_URL, decode_responses=True)


def s_curve_cache_key(project_id, date_from: date, date_to: date, interval: str) -> str:
    return f"s_curve:{project_id}:{date_from.isoformat()}:{date_to.isoformat()}:{interval}"


def invalidate_s_curve_cache(project_id) -> None:
    """Invalidate S-curve Redis keys and Django-cached EVM / unified KPI payloads for a project."""
    try:
        client = _redis_client()
        for pattern in (
            f's_curve:{project_id}:*',
            f'*kpis:{project_id}:*',
            f'project_kpis:{project_id}:*',
            f'*evm_phase:{project_id}:*',
            f'*evm_cbs:{project_id}:*',
        ):
            for key in client.scan_iter(match=pattern):
                client.delete(key)
    except Exception:  # noqa: BLE001 - cache is best-effort
        logger.warning(
            'Failed to invalidate progress caches for project %s',
            project_id,
            exc_info=True,
        )


# Alias used by callers that want the broader name.
invalidate_progress_caches = invalidate_s_curve_cache


def get_project_progress_on_date(project_id, on_date: date) -> float:
    """Weighted average of latest actual progress per activity on or before `on_date`."""
    activities = Activity.objects.filter(
        project_id=project_id,
        is_deleted=False,
        weight__isnull=False,
    )
    # ⚡ Bolt: Evaluate activities once
    activities_list = list(activities)
    total_weight = sum(float(a.weight) for a in activities_list)
    if total_weight == 0:
        return 0.0

    # ⚡ Bolt: Fetch latest actual_progress for all activities in one query
    progresses = (
        ActivityProgress.objects.filter(
            activity__project_id=project_id,
            activity__is_deleted=False,
            activity__weight__isnull=False,
            report_date__lte=on_date,
            actual_progress__isnull=False,
        )
        .order_by('activity_id', '-report_date')
        .distinct('activity_id')
    )
    progress_map = {p.activity_id: float(p.actual_progress) for p in progresses}

    weighted_sum = 0.0
    for activity in activities_list:
        actual = progress_map.get(activity.id, 0.0)
        weighted_sum += float(activity.weight) * actual

    return weighted_sum / total_weight


def get_approved_progress_on_date(project_id, on_date: date) -> tuple[float | None, bool]:
    """Weighted average of latest approved_progress ≤ on_date.

    Returns ``(ratio, has_approved_rows)``. When no approved rows exist,
    ratio is None and has_approved_rows is False (EV unregistered).
    """
    activities = Activity.objects.filter(
        project_id=project_id,
        is_deleted=False,
        weight__isnull=False,
    )
    activities_list = list(activities)
    total_weight = sum(float(a.weight) for a in activities_list)
    if total_weight == 0:
        return None, False

    progresses = (
        ActivityProgress.objects.filter(
            activity__project_id=project_id,
            activity__is_deleted=False,
            activity__weight__isnull=False,
            report_date__lte=on_date,
            approved_progress__isnull=False,
        )
        .order_by('activity_id', '-report_date')
        .distinct('activity_id')
    )
    progress_map = {p.activity_id: float(p.approved_progress) for p in progresses}
    if not progress_map:
        return None, False

    weighted_sum = 0.0
    for activity in activities_list:
        approved = progress_map.get(activity.id, 0.0)
        weighted_sum += float(activity.weight) * approved

    return weighted_sum / total_weight, True


def get_approved_progress_for_activities(
    activity_ids: list,
    on_date: date,
) -> tuple[dict, bool]:
    """Latest approved_progress per activity id ≤ on_date. Returns (map, any_rows)."""
    if not activity_ids:
        return {}, False
    progresses = (
        ActivityProgress.objects.filter(
            activity_id__in=activity_ids,
            report_date__lte=on_date,
            approved_progress__isnull=False,
        )
        .order_by('activity_id', '-report_date')
        .distinct('activity_id')
    )
    progress_map = {p.activity_id: float(p.approved_progress) for p in progresses}
    return progress_map, bool(progress_map)


def get_planned_progress_on_date(project_id, on_date: date) -> float:
    activities = Activity.objects.filter(
        project_id=project_id,
        is_deleted=False,
        weight__isnull=False,
    )
    # ⚡ Bolt: Evaluate activities once
    activities_list = list(activities)
    total_weight = sum(float(a.weight) for a in activities_list)
    if total_weight == 0:
        return 0.0

    # ⚡ Bolt: Fetch latest planned_progress for all activities in one query
    progresses = (
        ActivityProgress.objects.filter(
            activity__project_id=project_id,
            activity__is_deleted=False,
            activity__weight__isnull=False,
            report_date__lte=on_date,
            planned_progress__isnull=False,
        )
        .order_by('activity_id', '-report_date')
        .distinct('activity_id')
    )
    progress_map = {p.activity_id: float(p.planned_progress) for p in progresses}

    weighted_sum = 0.0
    for activity in activities_list:
        planned = progress_map.get(activity.id, 0.0)
        weighted_sum += float(activity.weight) * planned

    return weighted_sum / total_weight


def _aggregate_interval_points(project_id, date_from: date, date_to: date, interval: str):
    if interval == 'weekly':
        points: list[date] = []
        current = date_from
        while current <= date_to:
            week_end = current + timedelta(days=(6 - current.weekday()))
            if week_end > date_to:
                week_end = date_to
            points.append(week_end)
            current = week_end + timedelta(days=1)
        if not points or points[-1] < date_to:
            points.append(date_to)
        return points

    if interval == 'monthly':
        points = []
        current = date_from.replace(day=1)
        while current <= date_to:
            if current.month == 12:
                next_month = current.replace(year=current.year + 1, month=1, day=1)
            else:
                next_month = current.replace(month=current.month + 1, day=1)
            month_end = next_month - timedelta(days=1)
            if month_end > date_to:
                month_end = date_to
            if month_end >= date_from:
                points.append(month_end)
            current = next_month
        if not points or points[-1] < date_to:
            points.append(date_to)
        return points

    points = []
    current = date_from
    while current <= date_to:
        points.append(current)
        current += timedelta(days=1)
    return points


def get_s_curve_data(
    project_id,
    date_from: date,
    date_to: date,
    interval: str = 'daily',
    *,
    force_refresh: bool = False,
) -> tuple[list[dict], str | None]:
    """
    Returns daily (or aggregated) planned/actual progress for charting.
    Optional warning when daily interval spans more than 365 days.
    """
    warning = None
    if interval == 'daily' and (date_to - date_from).days > 365:
        warning = (
            'بازه تاریخ بیش از یک سال است. برای عملکرد بهتر از بازه هفتگی یا ماهانه استفاده کنید.'
        )
        logger.warning(
            'S-curve daily interval spans %s days for project %s; suggest weekly/monthly',
            (date_to - date_from).days,
            project_id,
        )

    cache_key = s_curve_cache_key(project_id, date_from, date_to, interval)
    if not force_refresh:
        try:
            client = _redis_client()
            cached = client.get(cache_key)
            if cached:
                return json.loads(cached), warning
        except Exception:  # noqa: BLE001
            logger.debug('S-curve cache read failed', exc_info=True)

    result = []

    # ⚡ Bolt: Fetch all activities and relevant progress in a single sweep to avoid N+1 queries
    activities = Activity.objects.filter(
        project_id=project_id,
        is_deleted=False,
        weight__isnull=False,
    )
    activities_list = list(activities)
    total_weight = sum(float(a.weight) for a in activities_list)
    activity_ids = [a.id for a in activities_list]

    all_progress = list(
        ActivityProgress.objects.filter(
            activity_id__in=activity_ids,
            report_date__lte=date_to,
        ).order_by('report_date', 'activity_id')
    )

    latest_planned: dict = {}
    latest_actual: dict = {}
    progress_idx = 0

    for point_date in _aggregate_interval_points(project_id, date_from, date_to, interval):
        while progress_idx < len(all_progress) and all_progress[progress_idx].report_date <= point_date:
            row = all_progress[progress_idx]
            if row.planned_progress is not None:
                latest_planned[row.activity_id] = float(row.planned_progress)
            if row.actual_progress is not None:
                latest_actual[row.activity_id] = float(row.actual_progress)
            progress_idx += 1

        if total_weight == 0:
            planned = 0.0
            actual = 0.0
        else:
            planned = sum(float(a.weight) * latest_planned.get(a.id, 0.0) for a in activities_list) / total_weight
            actual = sum(float(a.weight) * latest_actual.get(a.id, 0.0) for a in activities_list) / total_weight

        result.append({
            'date': point_date.strftime('%Y-%m-%d'),
            'planned_progress': round(planned * 100, 2),
            'actual_progress': round(actual * 100, 2),
            'variance': round((actual - planned) * 100, 2),
        })

    try:
        client = _redis_client()
        client.setex(cache_key, S_CURVE_TTL, json.dumps(result))
    except Exception:  # noqa: BLE001
        logger.debug('S-curve cache write failed', exc_info=True)

    return result, warning


def get_progress_snapshot(project_id, as_of: date) -> dict:
    planned = get_planned_progress_on_date(project_id, as_of)
    actual = get_project_progress_on_date(project_id, as_of)
    spi = round(actual / planned, 3) if planned else None

    activities = Activity.objects.filter(project_id=project_id, is_deleted=False)
    # ⚡ Bolt: Evaluate activities once
    activities_list = list(activities)
    weighted = [a for a in activities_list if a.weight is not None]

    # ⚡ Bolt: Fetch latest progress for all activities in one query
    progresses = (
        ActivityProgress.objects.filter(
            activity__project_id=project_id,
            activity__is_deleted=False,
            report_date__lte=as_of,
        )
        .order_by('activity_id', '-report_date')
        .distinct('activity_id')
    )
    progress_map = {p.activity_id: p for p in progresses}

    behind = 0
    for activity in weighted:
        latest = progress_map.get(activity.id)
        if not latest:
            continue
        planned_a = float(latest.planned_progress or 0)
        actual_a = float(latest.actual_progress or 0)
        if is_activity_behind(planned_a, actual_a):
            behind += 1

    last_report = (
        DailyReport.objects.filter(
            project_id=project_id,
            status=ReportStatus.APPROVED,
            is_deleted=False,
        )
        .order_by('-report_date')
        .first()
    )

    # ⚡ Bolt: Calculate counts from the already evaluated list
    return {
        'as_of_date': as_of.strftime('%Y-%m-%d'),
        'planned_progress_pct': round(planned * 100, 2),
        'actual_progress_pct': round(actual * 100, 2),
        'schedule_variance_pct': round((actual - planned) * 100, 2),
        'spi': spi,
        'activities_total': len(activities_list),
        'activities_completed': sum(1 for a in activities_list if a.status == ActivityStatus.COMPLETED),
        'activities_in_progress': sum(1 for a in activities_list if a.status == ActivityStatus.IN_PROGRESS),
        'activities_not_started': sum(1 for a in activities_list if a.status == ActivityStatus.NOT_STARTED),
        'activities_behind_schedule': behind,
        'last_approved_report_date': (
            last_report.report_date.strftime('%Y-%m-%d') if last_report else None
        ),
    }


def _default_period(as_of: date) -> tuple[date, date]:
    """Current ISO week (Monday–Sunday) containing ``as_of``."""
    start = as_of - timedelta(days=as_of.weekday())
    return start, start + timedelta(days=6)


def get_activity_progress_breakdown(
    project_id,
    as_of: date,
    *,
    wbs_id=None,
    status=None,
    is_behind=None,
    period_start: date | None = None,
    period_end: date | None = None,
):
    """Per-activity four-way progress: period, cumulative (actual), planned, approved.

    ``period_progress_pct`` is the change in cumulative recorded progress inside
    [period_start, period_end] (defaults to the week containing ``as_of``).
    """
    if period_start is None and period_end is None:
        period_start, period_end = _default_period(as_of)
    elif period_start is None:
        period_start = period_end
    elif period_end is None:
        period_end = period_start

    qs = Activity.objects.filter(
        project_id=project_id,
        is_deleted=False,
        weight__isnull=False,
    ).select_related('wbs', 'unit')
    if wbs_id:
        qs = qs.filter(wbs_id=wbs_id)
    if status:
        qs = qs.filter(status=status)

    # ⚡ Bolt: Evaluate activities once
    activities_list = list(qs)
    activity_ids = [a.id for a in activities_list]

    # ⚡ Bolt: Fetch latest progress for only the relevant activities in one query
    progresses = (
        ActivityProgress.objects.filter(
            activity_id__in=activity_ids,
            report_date__lte=as_of,
        )
        .order_by('activity_id', '-report_date')
        .distinct('activity_id')
    )
    progress_map = {p.activity_id: p for p in progresses}

    # Window + approved values computed in one chronological pass.
    horizon = max(as_of, period_end)
    cumulative_before: dict = {}
    cumulative_end: dict = {}
    cum_qty_before: dict = {}
    cum_qty_end: dict = {}
    approved_map: dict = {}
    for row in ActivityProgress.objects.filter(
        activity_id__in=activity_ids,
        report_date__lte=horizon,
    ).order_by('report_date').values(
        'activity_id', 'report_date', 'actual_progress', 'approved_progress', 'cumulative_quantity',
    ):
        aid = row['activity_id']
        if row['actual_progress'] is not None:
            if row['report_date'] < period_start:
                cumulative_before[aid] = float(row['actual_progress'])
            if row['report_date'] <= period_end:
                cumulative_end[aid] = float(row['actual_progress'])
        if row['cumulative_quantity'] is not None:
            if row['report_date'] < period_start:
                cum_qty_before[aid] = float(row['cumulative_quantity'])
            if row['report_date'] <= period_end:
                cum_qty_end[aid] = float(row['cumulative_quantity'])
        if row['approved_progress'] is not None and row['report_date'] <= as_of:
            approved_map[aid] = float(row['approved_progress'])

    definitions = {
        d.activity_id: d
        for d in ActivityMeasurementDefinition.objects.filter(activity_id__in=activity_ids)
    }

    rows = []
    for activity in activities_list:
        latest = progress_map.get(activity.id)

        planned = float(latest.planned_progress or 0) if latest else 0.0
        actual = float(latest.actual_progress or 0) if latest else 0.0
        variance = actual - planned
        behind = is_activity_behind(planned, actual)
        if is_behind is not None and behind != is_behind:
            continue
        period = (
            cumulative_end[activity.id] - cumulative_before.get(activity.id, 0.0)
            if activity.id in cumulative_end
            else 0.0
        )
        if activity.id in cum_qty_end:
            period_quantity = round(cum_qty_end[activity.id] - cum_qty_before.get(activity.id, 0.0), 4)
        elif activity.total_quantity and period > 0:
            period_quantity = round(period * float(activity.total_quantity), 4)
        else:
            period_quantity = None

        definition = definitions.get(activity.id)
        from schedule.services.measurement_service import normalize_method
        method_name = normalize_method(definition.method) if definition else None
        approved = approved_map.get(activity.id, 0.0)
        rows.append({
            'activity_id': str(activity.id),
            'wbs_id': str(activity.wbs_id) if activity.wbs_id else None,
            'wbs_code': activity.wbs.wbs_code if activity.wbs_id else '',
            'activity_code': activity.activity_code,
            'activity_name': activity.activity_name,
            'wbs_name': activity.wbs.wbs_name if activity.wbs_id else '',
            'weight': float(activity.weight) if activity.weight is not None else None,
            'planned_progress_pct': round(planned * 100, 2),
            'actual_progress_pct': round(actual * 100, 2),
            'cumulative_progress_pct': round(actual * 100, 2),
            'period_progress_pct': round(period * 100, 2),
            'period_quantity': period_quantity,
            'approved_progress_pct': round(approved * 100, 2),
            'period_start': period_start.strftime('%Y-%m-%d'),
            'period_end': period_end.strftime('%Y-%m-%d'),
            'measurement_method': method_name,
            'measurement_version_id': (
                str(definition.current_version_id)
                if definition and definition.current_version_id
                else None
            ),
            'measurement_status': definition.status if definition else 'not_defined',
            'variance_pct': round(variance * 100, 2),
            'total_quantity': float(activity.total_quantity) if activity.total_quantity else None,
            'cumulative_quantity': (
                float(latest.cumulative_quantity) if latest and latest.cumulative_quantity is not None else None
            ),
            'unit': activity.unit.unit_symbol or activity.unit.unit_name if activity.unit_id else '',
            'status': activity.status,
            'is_behind': behind,
            'last_update_date': latest.report_date.strftime('%Y-%m-%d') if latest else None,
        })
    return rows


def get_progress_history(project_id):
    """Progress at each approved report date — single chronological sweep (not O(n) recompute)."""
    reports = list(
        DailyReport.objects.filter(
            project_id=project_id,
            status=ReportStatus.APPROVED,
            is_deleted=False,
        )
        .select_related('approved_by')
        .order_by('report_date')
    )
    if not reports:
        return []

    activities_list = list(
        Activity.objects.filter(
            project_id=project_id,
            is_deleted=False,
            weight__isnull=False,
        )
    )
    total_weight = sum(float(a.weight) for a in activities_list)
    activity_ids = [a.id for a in activities_list]

    all_progress = list(
        ActivityProgress.objects.filter(activity_id__in=activity_ids).order_by(
            'report_date',
            'activity_id',
        )
    )

    latest_planned: dict = {}
    latest_actual: dict = {}
    progress_idx = 0
    history = []

    for report in reports:
        on_date = report.report_date
        while progress_idx < len(all_progress) and all_progress[progress_idx].report_date <= on_date:
            row = all_progress[progress_idx]
            if row.planned_progress is not None:
                latest_planned[row.activity_id] = float(row.planned_progress)
            if row.actual_progress is not None:
                latest_actual[row.activity_id] = float(row.actual_progress)
            progress_idx += 1

        if total_weight == 0:
            planned = 0.0
            actual = 0.0
        else:
            planned = (
                sum(float(a.weight) * latest_planned.get(a.id, 0.0) for a in activities_list)
                / total_weight
            )
            actual = (
                sum(float(a.weight) * latest_actual.get(a.id, 0.0) for a in activities_list)
                / total_weight
            )

        history.append({
            'date': on_date.strftime('%Y-%m-%d'),
            'planned_pct': round(planned * 100, 2),
            'actual_pct': round(actual * 100, 2),
            'variance_pct': round((actual - planned) * 100, 2),
            'approved_by_name': (
                report.approved_by.get_full_name() or report.approved_by.username
                if report.approved_by
                else ''
            ),
            'report_id': str(report.id),
        })
    return history


# -----------------------------------------------------------------------------
# A.8.01 Reconciled Progress Calculation (FR-004, FR-005, US1.2)
# -----------------------------------------------------------------------------
def calculate_reconciled_progress(project_id, report_date: date) -> dict[str, Any]:
    """
    Derive official project physical progress and lineage for a Tehran reporting day.
    """
    from decimal import Decimal
    from cost_control.models import Budget, BudgetLineLevel, BudgetVersion, BudgetVersionStatus
    from field_reports.services.reconciliation_selector import (
        get_official_daily_activities,
        get_activity_sources_and_lineage,
    )
    from projects.models import Activity, Project
    from schedule.models import BaselineActivity, BaselineSchedule
    from schedule.services.measurement_service import effective_total_quantity

    project = Project.objects.filter(pk=project_id).first()
    if not project:
        return {'status': 'unavailable', 'reason': 'project_not_found'}

    # 1. Effective weight ratios (default 40% time, 60% cost)
    time_pct = project.progress_time_weight_override
    cost_pct = project.progress_cost_weight_override
    is_override = False
    if time_pct is not None and cost_pct is not None:
        time_pct = Decimal(str(time_pct))
        cost_pct = Decimal(str(cost_pct))
        is_override = True
    else:
        time_pct = Decimal('40.00')
        cost_pct = Decimal('60.00')

    # 2. Approved locked baseline schedule
    baseline = (
        BaselineSchedule.objects.filter(
            project_id=project_id,
            is_deleted=False,
            is_locked=True,
            approved_at__isnull=False,
        )
        .order_by('-approved_at')
        .first()
    )
    if not baseline:
        return {
            'status': 'incomplete_basis',
            'reason': 'missing_approved_baseline_schedule',
            'approved_physical_progress_pct': None,
            'report_date': report_date.isoformat(),
        }

    # 3. Approved control budget version and lines
    budget_version = (
        BudgetVersion.objects.filter(
            project_id=project_id,
            is_deleted=False,
            is_control=True,
            status=BudgetVersionStatus.APPROVED,
        )
        .order_by('-version_number')
        .first()
    )
    if not budget_version:
        return {
            'status': 'incomplete_basis',
            'reason': 'missing_approved_control_budget',
            'approved_physical_progress_pct': None,
            'report_date': report_date.isoformat(),
        }

    # Fetch baseline activities and planned duration
    baseline_acts = {
        ba.activity_id: ba
        for ba in BaselineActivity.objects.filter(baseline=baseline).select_related('activity')
    }

    # Fetch budget amounts per activity (exclude summaries, activity-level only)
    budget_lines = Budget.objects.filter(
        version=budget_version,
        is_deleted=False,
        level=BudgetLineLevel.ACTIVITY,
        activity__isnull=False,
    )
    budget_map: dict[Any, Decimal] = {}
    for line in budget_lines:
        budget_map[line.activity_id] = budget_map.get(line.activity_id, Decimal('0')) + Decimal(str(line.budget_amount))

    # Relevant activities are those present in the locked baseline
    activities_in_scope = list(
        Activity.objects.filter(pk__in=baseline_acts.keys(), is_deleted=False)
    )
    if not activities_in_scope:
        return {
            'status': 'incomplete_basis',
            'reason': 'no_activities_in_baseline',
            'approved_physical_progress_pct': None,
            'report_date': report_date.isoformat(),
        }

    # Denominators
    total_planned_duration = Decimal('0')
    total_planned_cost = Decimal('0')

    for act in activities_in_scope:
        ba = baseline_acts.get(act.id)
        duration = Decimal(str(ba.planned_duration if ba and ba.planned_duration is not None else 0))
        cost = budget_map.get(act.id, Decimal('0'))
        total_planned_duration += duration
        total_planned_cost += cost

    if total_planned_duration <= 0 or total_planned_cost <= 0:
        return {
            'status': 'incomplete_basis',
            'reason': 'invalid_zero_or_negative_denominators',
            'approved_physical_progress_pct': None,
            'report_date': report_date.isoformat(),
        }

    # 4. Fetch official daily activities on or before report_date
    daily_activities = get_official_daily_activities(project_id, report_date)
    daily_act_ids = [da.id for da in daily_activities]
    sources_map = get_activity_sources_and_lineage(daily_act_ids)

    # Sum approved quantities per activity
    approved_qty_by_activity: dict[Any, Decimal] = {}
    sources_by_activity: dict[Any, list[dict[str, Any]]] = {}

    for da in daily_activities:
        act_id = da.activity_ref_id
        approved_qty_by_activity[act_id] = approved_qty_by_activity.get(act_id, Decimal('0')) + Decimal(str(da.quantity))
        lineage = sources_map.get(str(da.id), [])
        if lineage:
            if act_id not in sources_by_activity:
                sources_by_activity[act_id] = []
            for src in lineage:
                sources_by_activity[act_id].append({
                    'daily_report_id': str(da.report_id),
                    'daily_report_version': da.report.version_number,
                    'daily_activity_id': str(da.id),
                    'source_row_id': src['source_row_id'],
                    'source_report_id': src['source_report_id'],
                    'source_report_version': src['source_report_version'],
                    'unit': src['source_unit'],
                    'contribution_value': src['contribution_value'],
                    'status': src['status'],
                    'report_date': da.report.report_date.isoformat(),
                })

    # 5. Calculate completion % and combined weights per activity
    official_progress_total = Decimal('0')
    activity_details = []

    for act in activities_in_scope:
        ba = baseline_acts.get(act.id)
        duration = Decimal(str(ba.planned_duration if ba and ba.planned_duration is not None else 0))
        cost = budget_map.get(act.id, Decimal('0'))

        time_share = duration / total_planned_duration
        cost_share = cost / total_planned_cost

        # Combined weight = (time_coeff * time_share) + (cost_coeff * cost_share)
        weight = ((time_pct / Decimal('100.0')) * time_share) + ((cost_pct / Decimal('100.0')) * cost_share)

        # Approved total quantity from measurement definition
        approved_cum_qty = approved_qty_by_activity.get(act.id, Decimal('0'))
        total_qty = effective_total_quantity(act)
        if approved_cum_qty and (total_qty is None or total_qty <= 0):
            return {
                'status': 'incomplete_basis',
                'reason': 'missing_approved_activity_quantity',
                'approved_physical_progress_pct': None,
                'report_date': report_date.isoformat(),
            }

        if total_qty is not None and total_qty > 0:
            completion_pct = (approved_cum_qty / total_qty) * Decimal('100.0')
        else:
            completion_pct = Decimal('0.0')

        weighted_progress = weight * completion_pct
        official_progress_total += weighted_progress

        activity_details.append({
            'activity_id': str(act.id),
            'activity_code': act.activity_code,
            'activity_name': act.activity_name,
            'planned_duration': int(duration),
            'planned_cost': cost,
            'time_share': time_share,
            'cost_share': cost_share,
            'weight': weight,
            'approved_cumulative_quantity': approved_cum_qty,
            'total_approved_quantity': total_qty,
            'completion_pct': completion_pct,
            'sources': sources_by_activity.get(act.id, []),
        })

    return {
        'status': 'available',
        'report_date': report_date.isoformat(),
        'timezone': 'Asia/Tehran',
        'calendar': 'Solar Hijri',
        'approved_physical_progress_pct': official_progress_total.quantize(Decimal('0.01')),
        'effective_weights': {
            'time_pct': time_pct,
            'cost_pct': cost_pct,
            'is_override': is_override,
        },
        'basis': {
            'baseline_schedule_id': str(baseline.id),
            'baseline_schedule_version': baseline.version_name,
            'budget_version_id': str(budget_version.id),
            'budget_version_name': budget_version.name,
        },
        'activities': activity_details,
    }
