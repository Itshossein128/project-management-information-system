"""Fixed registry of man-hours rules (feature 033, data-model §1.2).

Rules are pure functions of the effective configuration snapshot and the
contributing labor inputs: identical inputs always produce identical outputs
(FR-008). No project title counts are hard-coded here — the shift length comes
from the effective ``ProjectReportingConfiguration.standard_shift_hours`` at
call time, and the rule code from its ``man_hours_rule_code``.
"""
from __future__ import annotations

from decimal import Decimal, ROUND_HALF_UP

_MAN_HOURS_QUANTUM = Decimal('0.01')


def standard_shift_plus_overtime(
    *,
    present_count: int | float | Decimal | None,
    overtime_person_hours: Decimal | None,
    standard_shift_hours: Decimal,
) -> Decimal:
    """Default rule: ``present_count × standard_shift_hours + overtime``.

    Pure and total: a missing present count is treated as absent (never a
    fabricated zero shift), a missing overtime component contributes nothing.
    Output is quantized to two decimals with deterministic half-up rounding so
    identical inputs always produce identical outputs (FR-008).
    """
    present = Decimal(str(present_count if present_count is not None else 0))
    overtime = Decimal(str(overtime_person_hours if overtime_person_hours is not None else 0))
    shift_hours = Decimal(str(standard_shift_hours))
    total = present * shift_hours + overtime
    return total.quantize(_MAN_HOURS_QUANTUM, rounding=ROUND_HALF_UP)


MAN_HOURS_RULE_REGISTRY: dict[str, object] = {
    'standard_shift_plus_overtime': standard_shift_plus_overtime,
}

DEFAULT_MAN_HOURS_RULE_CODE = 'standard_shift_plus_overtime'


def compute_man_hours(
    rule_code: str | None,
    *,
    present_count,
    overtime_person_hours,
    standard_shift_hours,
) -> Decimal | None:
    """Compute man-hours using the registered rule identified by ``rule_code``.

    Returns ``None`` whenever ``standard_shift_hours`` is ``None`` (never falls
    back to a hardcoded 8h assumption).
    """
    if standard_shift_hours is None:
        return None
    rule = MAN_HOURS_RULE_REGISTRY.get(rule_code or '')
    if rule is None:
        rule = MAN_HOURS_RULE_REGISTRY[DEFAULT_MAN_HOURS_RULE_CODE]
    return rule(  # type: ignore[misc]
        present_count=present_count,
        overtime_person_hours=overtime_person_hours,
        standard_shift_hours=standard_shift_hours,
    )


def compute_report_labor_man_hours(
    report,
    *,
    shift_1_count: int = 0,
    shift_2_count: int = 0,
    shift_3_count: int = 0,
    total_count: int | None = None,
    overtime_hours=None,
    worked_shifts: list | None = None,
) -> Decimal | None:
    """Derive official person-hours strictly from recorded DailyReportWorkedShift durations.

    Returns ``None`` if worked shifts are absent, if any worked shift lacks
    ``actual_duration_hours``, if a non-zero shift count lacks a matching worked shift,
    or if positive ``total_count`` lacks shift attribution.
    """
    if report is None:
        return None
    if worked_shifts is None:
        worked_shifts = list(report.worked_shifts.all())
    if not worked_shifts or any(getattr(ws, 'actual_duration_hours', None) is None for ws in worked_shifts):
        return None

    explicit_shift_sum = (shift_1_count or 0) + (shift_2_count or 0) + (shift_3_count or 0)
    if (total_count or 0) > 0 and explicit_shift_sum == 0:
        return None

    durations = {
        int(ws.shift_id): Decimal(str(ws.actual_duration_hours))
        for ws in worked_shifts
    }
    total = Decimal('0.00')
    for shift_id, count in ((1, shift_1_count or 0), (2, shift_2_count or 0), (3, shift_3_count or 0)):
        if count > 0:
            duration = durations.get(shift_id)
            if duration is None:
                return None
            total += Decimal(str(count)) * duration
    total += Decimal(str(overtime_hours or 0))
    return total.quantize(_MAN_HOURS_QUANTUM, rounding=ROUND_HALF_UP)


def compute_actual_person_hours(headcount, actual_duration_hours) -> Decimal | None:
    """Return person-hours from a recorded count and actual worked duration."""
    if headcount is None or actual_duration_hours is None:
        return None
    return Decimal(str(headcount)) * Decimal(str(actual_duration_hours))
