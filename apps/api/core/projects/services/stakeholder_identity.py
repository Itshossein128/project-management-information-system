"""Project-scoped stakeholder identity, contact validation, and duplicate rules (D06)."""

import re

from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.validators import EmailValidator
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from config.exceptions import CodedValidationError, ConflictError
from projects.contractor_utils import (
    normalize_persian_text,
    normalize_role_key,
    normalize_stakeholder_role,
)
from projects.models import Stakeholder

_DIGITS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')
_EXT_MARKER_RE = re.compile(r'(?:داخلی|ext\.?|x|#)', re.I)
_EXT_SUFFIX_RE = re.compile(r'(?:داخلی|ext\.?|x|#)\s*([0-9]{1,8})\s*$', re.I)
_MULTI_NUMBER_RE = re.compile(r'[,;/\\،]|\sو\s')
_ALLOWED_BASE_RE = re.compile(r'^[0-9\s().+-]+$')
_EMAIL_LOCAL_RE = re.compile(r"^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+$")
_EMAIL_LABEL_RE = re.compile(r'^[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?$')
_EMAIL_TLD_RE = re.compile(r'^(?:[A-Za-z]{2,63}|xn--[A-Za-z0-9]{2,59})$')
_STRICT_EMAIL_VALIDATOR = EmailValidator(allowlist=[])


def normalize_phone_key(value):
    text = (value or '').translate(_DIGITS)
    extension = re.search(r'(?:داخلی|ext\.?|x|#)\s*([0-9]+)\s*$', text, re.I)
    digits = re.sub('[^0-9]', '', text[:extension.start()] if extension else text)
    if not digits:
        return ''
    match = re.fullmatch(r'(?:0098|98|0)([0-9]{10})', digits)
    number = '+98' + match[1] if match else digits
    return number + ('#' + extension[1] if extension else '')


def normalize_email_key(value):
    return (value or '').strip().lower()


def normalize_identity_number(value):
    return re.sub(r'[\s-]', '', (value or '').translate(_DIGITS))


def is_valid_phone_number(raw: str | None) -> bool:
    """Validate optional Iranian or international phone number with optional numeric extension."""
    trimmed = (raw or '').strip()
    if not trimmed:
        return False
    if len(trimmed) > 40:
        return False
    text = trimmed.translate(_DIGITS)
    if _MULTI_NUMBER_RE.search(text):
        return False

    ext_marker = _EXT_MARKER_RE.search(text)
    if ext_marker:
        ext_match = _EXT_SUFFIX_RE.search(text)
        if not ext_match or ext_match.start() != ext_marker.start():
            return False
        base = text[:ext_match.start()].strip()
    else:
        base = text

    if not base or not _ALLOWED_BASE_RE.fullmatch(base):
        return False
    if '+' in base[1:] or base.count('+') > 1:
        return False

    compact = re.sub(r'[\s().-]', '', base)
    if not compact:
        return False
    if compact.startswith('+98'):
        return bool(re.fullmatch(r'\+98[1-9][0-9]{9}', compact))
    if compact.startswith('0098'):
        return bool(re.fullmatch(r'0098[1-9][0-9]{9}', compact))
    if compact.startswith('+'):
        return bool(re.fullmatch(r'\+[1-9][0-9]{6,14}', compact))
    if compact.startswith('00'):
        return bool(re.fullmatch(r'00[1-9][0-9]{6,14}', compact))
    if compact.startswith('0'):
        return bool(re.fullmatch(r'0[1-9][0-9]{9}', compact))
    if compact.startswith('98'):
        return bool(re.fullmatch(r'98[1-9][0-9]{9}', compact))
    return False


def validate_phone_number(raw: str | None) -> str:
    """Validate a newly supplied or edited phone string while preserving its display format."""
    trimmed = (raw or '').strip()
    if not trimmed:
        return ''
    if not is_valid_phone_number(trimmed):
        raise CodedValidationError(
            {'phone': _('Enter a valid Iranian or international phone number (optional extension allowed).')},
            code='invalid_phone',
        )
    return trimmed


def is_valid_email_address(raw: str | None) -> bool:
    """Validate a single non-empty email address (shared rules with frontend stakeholder-roles.ts)."""
    trimmed = (raw or '').strip()
    if not trimmed or len(trimmed) > 254:
        return False
    if any(ch in trimmed for ch in (' ', '\t', '\n', '\r', ',', ';', '،')):
        return False
    if trimmed.count('@') != 1:
        return False
    local, domain = trimmed.split('@', 1)
    if not local or len(local) > 64 or local.startswith('.') or local.endswith('.') or '..' in local:
        return False
    if not _EMAIL_LOCAL_RE.fullmatch(local):
        return False
    if (
        not domain
        or len(domain) > 253
        or '.' not in domain
        or domain.startswith('.')
        or domain.endswith('.')
        or '..' in domain
    ):
        return False
    labels = domain.split('.')
    if any(not _EMAIL_LABEL_RE.fullmatch(label) for label in labels):
        return False
    if not _EMAIL_TLD_RE.fullmatch(labels[-1]):
        return False
    try:
        _STRICT_EMAIL_VALIDATOR(trimmed)
    except DjangoValidationError:
        return False
    return True


def validate_iranian_national_id(value):
    if not re.fullmatch('[0-9]{10}', value) or len(set(value)) == 1:
        return False
    remainder = sum(int(n) * (10 - i) for i, n in enumerate(value[:9])) % 11
    return int(value[-1]) == (remainder if remainder < 2 else 11 - remainder)


def validate_iranian_organization_national_id(value):
    if not re.fullmatch('[0-9]{11}', value) or len(set(value)) == 1:
        return False
    offset = int(value[9]) + 2
    weights = (29, 27, 23, 19, 17) * 2
    check = sum((int(n) + offset) * w for n, w in zip(value, weights)) % 11
    return int(value[-1]) == check % 10


NORMALIZERS = {
    'name': normalize_persian_text,
    'organization_name': normalize_persian_text,
    'role': normalize_role_key,
    'phone': normalize_phone_key,
    'email': normalize_email_key,
    'identity_number': normalize_identity_number,
}


def identity_error(kind, raw):
    if not raw:
        return None
    number = normalize_identity_number(raw)
    if not kind:
        return 'entity_type_required_for_identity'
    if kind == 'person' and not validate_iranian_national_id(number):
        return 'invalid_national_id'
    if kind == 'organization' and not validate_iranian_organization_national_id(number):
        return 'invalid_organization_national_id'


def validate_identity_fields(kind, raw):
    error = identity_error(kind, raw)
    if error:
        raise CodedValidationError({'identity_number': error}, code=error)


def conflict(code, message, **details):
    error = ConflictError({'detail': message}, code=code)
    # DRF converts scalar details to strings during construction.
    error.detail.update(details)
    return error


def identity_conflict():
    return conflict(
        'stakeholder_duplicate_identity',
        'An active stakeholder already has this ID and role in this project.',
        can_continue=False, requires_confirmation=False, conflict_scope='project_role_active',
    )


def check_active_identity_conflict(row):
    if row.status != 'active' or not row.normalized_identity_number or not row.entity_type:
        return
    if Stakeholder.objects.filter(
        project_id=row.project_id, status='active', entity_type=row.entity_type,
        normalized_identity_number=row.normalized_identity_number, normalized_role=row.normalized_role,
    ).exclude(pk=row.pk).exists():
        raise identity_conflict()


def contact_match(row):
    query = Q(pk__in=[])
    if row.normalized_phone:
        query |= Q(normalized_phone=row.normalized_phone)
    if row.normalized_email:
        query |= Q(normalized_email=row.normalized_email)
    return Q(normalized_name=row.normalized_name) & query if row.normalized_name else Q(pk__in=[])


def check_possible_duplicate(row, can_view_sensitive_contacts):
    matches = Stakeholder.objects.filter(
        contact_match(row), project_id=row.project_id, normalized_role=row.normalized_role,
    ).exclude(pk=row.pk)
    if row.entity_type and row.normalized_identity_number:
        matches = matches.exclude(
            Q(entity_type=row.entity_type) & ~Q(normalized_identity_number='')
            & ~Q(normalized_identity_number=row.normalized_identity_number)
        )
    details = {}
    if can_view_sensitive_contacts:
        contacts = list(matches.values_list('normalized_phone', 'normalized_email'))
        if not contacts:
            return
        details['candidate_count'] = len(contacts)
        details['matched_channels'] = [
            channel for i, channel in enumerate(('phone', 'email'))
            if any(pair[i] and pair[i] == getattr(row, 'normalized_' + channel) for pair in contacts)
        ]
    elif not matches.exists():
        return
    raise conflict(
        'stakeholder_possible_duplicate', 'A similar stakeholder exists in this project and role. Save anyway?',
        can_continue=True, requires_confirmation=True, **details,
    )


def save_stakeholder_with_dedup(row, *, confirm_duplicate=False, can_view_sensitive_contacts=False):
    row.clean()
    row.normalize_fields()
    check_active_identity_conflict(row)
    if not confirm_duplicate:
        check_possible_duplicate(row, can_view_sensitive_contacts)
    try:
        with transaction.atomic():
            row.save()
    except IntegrityError as exc:
        diag = getattr(exc.__cause__, 'diag', None)
        if getattr(diag, 'constraint_name', None) == 'uniq_active_stakeholder_project_type_identity_role':
            raise identity_conflict() from exc
        raise
    return row


def find_deleted_history_notice(row):
    match = contact_match(row)
    if row.entity_type and row.normalized_identity_number:
        match |= Q(entity_type=row.entity_type, normalized_identity_number=row.normalized_identity_number)
    records = list(Stakeholder.all_objects.filter(
        match, project_id=row.project_id, is_deleted=True, normalized_role=row.normalized_role,
    ).values('id', 'name', 'role', 'deleted_at'))
    if records:
        return {'has_deleted_history': True, 'count': len(records), 'records': records}


@transaction.atomic
def restore_stakeholder(project_id, pk, user):
    from django.shortcuts import get_object_or_404

    row = get_object_or_404(
        Stakeholder.all_objects.select_for_update(), project_id=project_id, pk=pk, is_deleted=True,
    )
    row.is_deleted = False
    row.deleted_at = None
    row.updated_by = user
    return save_stakeholder_with_dedup(row, confirm_duplicate=True)
