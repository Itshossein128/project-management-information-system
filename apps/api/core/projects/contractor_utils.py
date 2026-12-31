"""Stakeholder role classification and contractor selection helpers."""

from __future__ import annotations

import re
from uuid import UUID

from django.core.exceptions import ValidationError
from django.utils.translation import gettext_lazy as _

from projects.models import Stakeholder, StakeholderStatus

CONTRACTOR_ROLE = 'contractor'

_ROLE_DIGITS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')
_ROLE_LETTERS = str.maketrans('يكةأإ\u06c0', 'یکهااه')

CANONICAL_STAKEHOLDER_ROLES: tuple[str, ...] = (
    'owner',
    'consultant',
    'contractor',
    'subcontractor',
    'supplier',
    'designer',
    'supervisor',
    'permitting_authority',
    'community_representative',
    'other',
)

STAKEHOLDER_ROLE_LABELS: dict[str, dict[str, str]] = {
    'fa': {
        'owner': 'کارفرما',
        'consultant': 'مشاور',
        'contractor': 'پیمانکار',
        'subcontractor': 'پیمانکار فرعی',
        'supplier': 'تأمین‌کننده',
        'designer': 'طراح',
        'supervisor': 'ناظر',
        'permitting_authority': 'مرجع مجوز',
        'community_representative': 'نمایندهٔ جامعهٔ محلی',
        'other': 'سایر',
    },
    'en': {
        'owner': 'Owner',
        'consultant': 'Consultant',
        'contractor': 'Contractor',
        'subcontractor': 'Subcontractor',
        'supplier': 'Supplier',
        'designer': 'Designer',
        'supervisor': 'Supervisor',
        'permitting_authority': 'Permitting Authority',
        'community_representative': 'Community Representative',
        'other': 'Other',
    },
}


def normalize_persian_text(value: str | None) -> str:
    text = (value or '').translate(_ROLE_DIGITS).translate(_ROLE_LETTERS).casefold()
    text = re.sub(r'[\u0640\u064b-\u065f\u0670]', '', text)
    return re.sub(r'[\s\u200c]+', ' ', text).strip()


CANONICAL_ROLE_ALIASES: dict[str, str] = {
    'owner': 'owner',
    'کارفرما': 'owner',
    'consultant': 'consultant',
    'مشاور': 'consultant',
    'contractor': 'contractor',
    'پیمانکار': 'contractor',
    'subcontractor': 'subcontractor',
    'پیمانکار فرعی': 'subcontractor',
    'پیمانکارفرعی': 'subcontractor',
    'supplier': 'supplier',
    'تامین کننده': 'supplier',
    'تامینکننده': 'supplier',
    'designer': 'designer',
    'طراح': 'designer',
    'supervisor': 'supervisor',
    'ناظر': 'supervisor',
    'permitting_authority': 'permitting_authority',
    'permitting authority': 'permitting_authority',
    'مرجع مجوز': 'permitting_authority',
    'community_representative': 'community_representative',
    'community representative': 'community_representative',
    'نماینده جامعه محلی': 'community_representative',
    'other': 'other',
    'سایر': 'other',
}

CONTRACTOR_ROLE_ALIASES = {
    'contractor',
    'پیمانکار',
    'Contractor',
}


def normalize_role_key(value: str | None) -> str:
    """Return canonical role code for all 10 confirmed roles, or normalized text for legacy roles."""
    cleaned = normalize_persian_text(value)
    if not cleaned:
        return ''
    return CANONICAL_ROLE_ALIASES.get(cleaned, cleaned)


def normalize_stakeholder_role(role: str | None) -> str:
    """Normalize known role aliases to canonical codes; preserve unknown legacy and blank roles."""
    text = (role or '').strip()
    if not text:
        return ''
    cleaned = normalize_persian_text(text)
    canonical = CANONICAL_ROLE_ALIASES.get(cleaned)
    if canonical:
        return canonical
    return text


def contractor_queryset(project_id, *, active_only: bool = True):
    qs = Stakeholder.objects.filter(
        project_id=project_id,
        is_deleted=False,
        normalized_role=CONTRACTOR_ROLE,
    )
    if active_only:
        qs = qs.filter(status=StakeholderStatus.ACTIVE)
    return qs


def resolve_active_contractor(*, project_id, contractor_id=None, name: str | None = None) -> Stakeholder:
    """
    Resolve a contractor for writes/imports.

    Predicate: project_id match AND is_deleted=false AND status=active AND normalized_role=contractor.
    """
    qs = contractor_queryset(project_id, active_only=True)
    if contractor_id:
        try:
            return qs.get(pk=contractor_id)
        except (Stakeholder.DoesNotExist, ValueError, TypeError) as exc:
            raise ValidationError({'contractor_ref': _('Select a valid active contractor.')}) from exc

    if name is not None:
        trimmed = str(name).strip()
        if not trimmed:
            raise ValidationError({'contractor': _('This field is required.')})
        matches = list(qs.filter(name__iexact=trimmed)[:2])
        if len(matches) == 1:
            return matches[0]
        if len(matches) == 0:
            # Exact trimmed case-sensitive fallback after iexact miss on weird collation
            matches = list(qs.filter(name=trimmed)[:2])
        if len(matches) == 1:
            return matches[0]
        if len(matches) > 1:
            raise ValidationError(
                {'contractor': _('Multiple contractors match this name; use the contractor id.')}
            )
        raise ValidationError(
            {
                'contractor': _(
                    'Unknown contractor. Register the contractor on stakeholders (ذینفعان) first.'
                )
            }
        )

    raise ValidationError({'contractor_ref': _('This field is required.')})


def parse_contractor_id(value) -> UUID | None:
    if value is None or value == '':
        return None
    if isinstance(value, UUID):
        return value
    try:
        return UUID(str(value))
    except (ValueError, TypeError):
        return None
