"""Strip or refuse contract and IPC money when view_costs is not effective."""

from __future__ import annotations

from rest_framework.exceptions import PermissionDenied

from permissions.project import active_member_has_codename

MONEY_KEYS = {
    'original_amount',
    'adjusted_amount',
    'effective_amount',
    'advance_amount',
    'total_billed',
    'total_paid',
    'gross_amount',
    'gross_amount_display',
    'submitted_amount',
    'net_amount',
    'net_amount_display',
    'net_amount_computed',
    'approval_variance_note',
    'amount',
    'amount_display',
    'deductions_total',
    'fx_rate',
    'amount_change',
    'amount_change_display',
    'approved_amount',
    'unit_price',
    'total_amount',
    'amount_current',
    'amount_cumulative',
    'performance_guarantee_amount',
    'advance_guarantee_amount',
    'collections_total',
    'remaining_receivable',
    'outstanding',
    'retention_held',
    'advance_paid',
    'advance_recovered',
    'advance_remaining',
}


def show_costs(user, project_id) -> bool:
    return active_member_has_codename(user, project_id, 'view_costs')


def require_costs(user, project_id) -> None:
    if not show_costs(user, project_id):
        raise PermissionDenied()


def null_money(data):
    if isinstance(data, list):
        return [null_money(item) for item in data]
    if isinstance(data, dict):
        return {
            key: (None if key in MONEY_KEYS else null_money(value))
            for key, value in data.items()
        }
    return data


def visible_money(data, user, project_id):
    if show_costs(user, project_id):
        return data
    return null_money(data)
