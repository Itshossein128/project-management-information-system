"""Shared authorization, validation, and auditing for project progress weights (A.8.01)."""

from __future__ import annotations

from decimal import Decimal, InvalidOperation
from typing import Any

from django.utils.translation import get_language
from rest_framework import serializers

from audit.service import persist_audit_log
from master_data.models import ProjectMemberRole
from permissions.project import active_member_has_codename

PROGRESS_WEIGHT_ALLOWED_ROLES = ('project_manager', 'project_controls')
PROGRESS_WEIGHT_FIELDS = frozenset({
    'progress_time_weight_override',
    'progress_cost_weight_override',
})
DEFAULT_TIME_WEIGHT_PCT = Decimal('40.00')
DEFAULT_COST_WEIGHT_PCT = Decimal('60.00')


def localized_message(request, *, fa: str, en: str) -> str:
    """Return Persian by default, or English when Accept-Language/override selects en."""
    if request is not None and hasattr(request, 'META'):
        accept = (request.META.get('HTTP_ACCEPT_LANGUAGE') or '').strip()
        if accept:
            primary = accept.split(',')[0].strip().lower()
            if primary.startswith('en'):
                return en
            if primary.startswith('fa'):
                return fa
        return fa
    from django.utils.translation.trans_real import _active

    active_trans = getattr(_active, 'value', None)
    if active_trans and hasattr(active_trans, 'to_language'):
        if active_trans.to_language().lower().startswith('en'):
            return en
    return fa


def can_edit_progress_weights(project, user) -> bool:
    """Only active project managers or project controllers with effective edit_activities."""
    if project is None or not user or not getattr(user, 'is_authenticated', False):
        return False
    if not getattr(user, 'is_active', False):
        return False
    if not active_member_has_codename(user, project.pk, 'edit_activities'):
        return False
    return ProjectMemberRole.objects.filter(
        member__project=project,
        member__user=user,
        member__status='active',
        role__role_name__in=PROGRESS_WEIGHT_ALLOWED_ROLES,
    ).exists()


def _to_decimal_or_error(raw: Any, *, request=None) -> Decimal:
    try:
        return Decimal(str(raw))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise serializers.ValidationError(
            localized_message(
                request,
                fa='ضرایب زمان و هزینه باید عدد معتبر بین ۰ تا ۱۰۰ باشند.',
                en='Time and cost weight overrides must be valid numbers between 0 and 100.',
            )
        ) from exc


def validate_progress_weight_pair(
    time_override: Any,
    cost_override: Any,
    *,
    request=None,
) -> tuple[Decimal | None, Decimal | None]:
    """Validate paired contractual weights: both null, or both 0..100 summing to 100."""
    if time_override is None and cost_override is None:
        return None, None
    if time_override is None or cost_override is None:
        raise serializers.ValidationError(
            localized_message(
                request,
                fa='هر دو ضریب زمان و هزینه باید با هم ثبت یا با هم خالی شوند.',
                en='Both time and cost weight overrides must be provided together.',
            )
        )
    time_dec = _to_decimal_or_error(time_override, request=request)
    cost_dec = _to_decimal_or_error(cost_override, request=request)
    if time_dec < 0 or time_dec > 100 or cost_dec < 0 or cost_dec > 100:
        raise serializers.ValidationError(
            localized_message(
                request,
                fa='ضرایب زمان و هزینه باید بین ۰ تا ۱۰۰ درصد باشند.',
                en='Weight overrides must be between 0 and 100 percent.',
            )
        )
    if (time_dec + cost_dec) != Decimal('100'):
        raise serializers.ValidationError(
            localized_message(
                request,
                fa='مجموع ضرایب زمان و هزینه باید دقیقاً برابر ۱۰۰ درصد باشد.',
                en='The sum of time and cost weight overrides must equal exactly 100 percent.',
            )
        )
    return time_dec.quantize(Decimal('0.01')), cost_dec.quantize(Decimal('0.01'))


def effective_weight_snapshot(time_override, cost_override) -> dict[str, Any]:
    if time_override is not None and cost_override is not None:
        return {
            'time_pct': str(Decimal(str(time_override)).quantize(Decimal('0.01'))),
            'cost_pct': str(Decimal(str(cost_override)).quantize(Decimal('0.01'))),
            'is_override': True,
            'origin': 'contract_override',
        }
    return {
        'time_pct': str(DEFAULT_TIME_WEIGHT_PCT),
        'cost_pct': str(DEFAULT_COST_WEIGHT_PCT),
        'is_override': False,
        'origin': 'default',
    }


def _extract_ip(request) -> str | None:
    if request is None:
        return None
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR')
    if forwarded:
        return forwarded.split(',')[0].strip() or None
    return request.META.get('REMOTE_ADDR')


def record_progress_weights_audit(
    project,
    actor,
    *,
    before_time,
    before_cost,
    after_time,
    after_cost,
    path: str,
    http_method: str = 'PATCH',
    request=None,
):
    """Persist an atomic audit log entry for a progress-weight override change."""
    if before_time == after_time and before_cost == after_cost:
        return None
    return persist_audit_log({
        'actor_id': str(actor.pk) if actor and getattr(actor, 'pk', None) else None,
        'project_id': str(project.pk),
        'http_method': http_method,
        'path': path,
        'resource_type': 'project_progress_weights',
        'resource_id': str(project.pk),
        'changes': {
            'event': 'project.progress_weights_updated',
            'prior': effective_weight_snapshot(before_time, before_cost),
            'new': effective_weight_snapshot(after_time, after_cost),
            'project': {
                'id': str(project.pk),
                'project_code': project.project_code,
                'project_name': project.project_name,
            },
            'actor': (
                {
                    'id': str(actor.pk),
                    'display_name': getattr(actor, 'full_name', '') or getattr(actor, 'username', ''),
                }
                if actor and getattr(actor, 'pk', None)
                else None
            ),
        },
        'ip_address': _extract_ip(request),
    })
