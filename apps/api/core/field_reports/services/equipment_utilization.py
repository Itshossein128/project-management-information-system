"""Equipment utilization calculations."""

from __future__ import annotations

from collections import defaultdict
from datetime import datetime, timedelta

from field_reports.models import DailyReportEquipment, EquipmentLog
from field_reports.services.correction_service import official_approved_reports


def _span_hours(log_date, work_start, work_end) -> float:
    start = datetime.combine(log_date, work_start)
    end = datetime.combine(log_date, work_end)
    if end < start:
        end += timedelta(days=1)
    return (end - start).total_seconds() / 3600


def _recorded_hours(entry, log_date) -> tuple[float | None, float | None]:
    productive = None if entry.productive_hours is None else float(entry.productive_hours)
    idle = None if entry.idle_hours is None else float(entry.idle_hours)
    if any(value is None for value in (entry.work_start, entry.work_end, entry.repair_hours)):
        return productive, idle

    span = _span_hours(log_date, entry.work_start, entry.work_end)
    available = max(0.0, span - float(entry.repair_hours)) if span > 0 else 0.0
    if productive is None:
        productive = available
    if idle is None:
        idle = max(0.0, available - productive) if span > 0 else 0.0
    return productive, idle


def _utilization_rate(productive: float | None, idle: float | None) -> float | None:
    if productive is None or idle is None:
        return None
    total = productive + idle
    if total <= 0:
        return None
    return round(productive / total * 100, 2)


def _cost_rollup(productive: float | None, hourly_rate, fuel_cost) -> float | None:
    rate = float(hourly_rate or 0)
    fuel = float(fuel_cost or 0)
    return None if productive is None else round(productive * rate + fuel, 2)


def _round_hours(hours):
    return None if hours is None else round(hours, 2)


def _sum_hours(values):
    total = 0.0
    for value in values:
        if value is None:
            return None
        total += value
    return total


def _row_from_log(
    *,
    log_date,
    equipment_name,
    equipment_code,
    status,
    productive,
    idle,
    hourly_rate,
    fuel_cost,
):
    return {
        'date': log_date.isoformat() if hasattr(log_date, 'isoformat') else str(log_date),
        'equipment_name': equipment_name,
        'equipment_code': equipment_code or '',
        'status': status,
        'productive_hours': _round_hours(productive),
        'idle_hours': _round_hours(idle),
        'utilization_rate': _utilization_rate(productive, idle),
        'total_cost': _cost_rollup(productive, hourly_rate, fuel_cost),
    }


def _collect_standalone_logs(project_id, date_from=None, date_to=None):
    qs = EquipmentLog.objects.filter(project_id=project_id, is_deleted=False).select_related('equipment')
    if date_from:
        qs = qs.filter(log_date__gte=date_from)
    if date_to:
        qs = qs.filter(log_date__lte=date_to)
    rows = []
    for log in qs:
        productive, idle = _recorded_hours(log, log.log_date)
        code = log.equipment.equipment_code if log.equipment_id else log.equipment_ref
        rows.append(
            _row_from_log(
                log_date=log.log_date,
                equipment_name=log.equipment_name,
                equipment_code=code,
                status=log.status,
                productive=productive,
                idle=idle,
                hourly_rate=log.hourly_rate,
                fuel_cost=log.fuel_cost,
            )
        )
    return rows


def _collect_daily_report_equipment(project_id, date_from=None, date_to=None):
    qs = DailyReportEquipment.objects.filter(
        is_deleted=False,
        report_id__in=official_approved_reports(project_id).values('pk'),
    ).select_related('report', 'equipment')
    if date_from:
        qs = qs.filter(report__report_date__gte=date_from)
    if date_to:
        qs = qs.filter(report__report_date__lte=date_to)

    rows = []
    for entry in qs:
        log_date = entry.report.report_date
        productive, idle = _recorded_hours(entry, log_date)
        code = entry.equipment.equipment_code if entry.equipment_id else entry.equipment_ref
        rows.append(
            _row_from_log(
                log_date=log_date,
                equipment_name=entry.equipment_name,
                equipment_code=code,
                status=entry.status,
                productive=productive,
                idle=idle,
                hourly_rate=entry.hourly_rate,
                fuel_cost=entry.fuel_cost,
            )
        )
    return rows


def _dedupe_key(row: dict) -> tuple:
    """Prefer equipment_code when present; fall back to name for unregistered units."""
    code = (row.get('equipment_code') or '').strip().lower()
    name = (row.get('equipment_name') or '').strip().lower()
    return (row['date'], code or name)


def equipment_utilization_list(project_id, *, date_from=None, date_to=None, equipment_name=None):
    # Prefer dedicated equipment-log rows over daily-report entries for the same day+unit.
    standalone = _collect_standalone_logs(project_id, date_from, date_to)
    seen = {_dedupe_key(r) for r in standalone}
    daily = [
        r
        for r in _collect_daily_report_equipment(project_id, date_from, date_to)
        if _dedupe_key(r) not in seen
    ]
    rows = standalone + daily
    if equipment_name:
        rows = [r for r in rows if equipment_name.lower() in r['equipment_name'].lower()]

    grouped: dict[tuple[str, str], dict] = {}
    for row in rows:
        key = (row['equipment_name'], row['equipment_code'])
        if key not in grouped:
            grouped[key] = {
                'equipment_name': row['equipment_name'],
                'equipment_code': row['equipment_code'],
                'productive_hours': 0.0,
                'idle_hours': 0.0,
                'total_cost': 0.0,
                'log_count': 0,
                'active_count': 0,
                'standby_count': 0,
                'broken_count': 0,
            }
        g = grouped[key]
        for metric in ('productive_hours', 'idle_hours', 'total_cost'):
            g[metric] = _sum_hours((g[metric], row[metric]))
        g['log_count'] += 1
        if row['status'] == 'active':
            g['active_count'] += 1
        elif row['status'] == 'standby':
            g['standby_count'] += 1
        elif row['status'] == 'broken':
            g['broken_count'] += 1

    result = []
    for g in grouped.values():
        productive = g['productive_hours']
        idle = g['idle_hours']
        result.append(
            {
                **g,
                'productive_hours': _round_hours(productive),
                'idle_hours': _round_hours(idle),
                'total_cost': _round_hours(g['total_cost']),
                'utilization_rate': _utilization_rate(productive, idle),
            }
        )
    result.sort(key=lambda x: x['equipment_name'])
    return result


def equipment_utilization_summary(project_id, *, date_from=None, date_to=None):
    rows = equipment_utilization_list(project_id, date_from=date_from, date_to=date_to)
    if not rows:
        return {
            'equipment_count': 0,
            'avg_utilization_rate': None,
            'total_productive_hours': 0,
            'total_idle_hours': 0,
            'total_cost': 0,
            'active_logs': 0,
            'standby_logs': 0,
            'broken_logs': 0,
        }

    rates = [r['utilization_rate'] for r in rows if r['utilization_rate'] is not None]
    has_unknown_hours = any(row['productive_hours'] is None or row['idle_hours'] is None for row in rows)
    return {
        'equipment_count': len(rows),
        'avg_utilization_rate': round(sum(rates) / len(rates), 2) if rates and not has_unknown_hours else None,
        'total_productive_hours': _round_hours(_sum_hours(r['productive_hours'] for r in rows)),
        'total_idle_hours': _round_hours(_sum_hours(r['idle_hours'] for r in rows)),
        'total_cost': _round_hours(_sum_hours(r['total_cost'] for r in rows)),
        'active_logs': sum(r['active_count'] for r in rows),
        'standby_logs': sum(r['standby_count'] for r in rows),
        'broken_logs': sum(r['broken_count'] for r in rows),
    }
