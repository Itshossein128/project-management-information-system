"""Shared server-side query, filtering, data-quality, matrix, and analytics service for A.3."""

from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
from uuid import UUID

from django.db.models import Q
from django.utils.translation import gettext_lazy as _
from rest_framework.exceptions import PermissionDenied

from config.exceptions import CodedValidationError
from master_data.models import MemberStatus, ProjectMember
from projects.contractor_utils import (
    CANONICAL_STAKEHOLDER_ROLES,
    normalize_persian_text,
    normalize_role_key,
)
from projects.models import Stakeholder, StakeholderEntityType, StakeholderStatus
from projects.services.stakeholder_identity import is_valid_email_address, is_valid_phone_number

PUBLIC_ISSUE_CODES = frozenset({'missing_role', 'missing_owner', 'missing_scores', 'missing_need'})
SENSITIVE_ISSUE_CODES = frozenset({'no_contact', 'invalid_contact'})
ALL_ISSUE_CODES = PUBLIC_ISSUE_CODES | SENSITIVE_ISSUE_CODES

VALID_STATUSES = frozenset({StakeholderStatus.ACTIVE, StakeholderStatus.INACTIVE})
VALID_ENTITY_TYPES = frozenset({StakeholderEntityType.PERSON, StakeholderEntityType.ORGANIZATION})

ORDERING_FIELDS: dict[str, tuple[str, ...]] = {
    'name': ('normalized_name', 'id'),
    '-name': ('-normalized_name', 'id'),
    'role': ('normalized_role', 'normalized_name', 'id'),
    '-role': ('-normalized_role', 'normalized_name', 'id'),
    'status': ('status', 'normalized_name', 'id'),
    '-status': ('-status', 'normalized_name', 'id'),
}

SINGLE_VALUE_FILTER_PARAMS = (
    'q',
    'role',
    'status',
    'entity_type',
    'relationship_owner',
    'issue',
    'ordering',
)

DEFAULT_PAGE_SIZE = 50
MAX_PAGE_SIZE = 100
MAX_QUERY_LENGTH = 200
MAX_ROLE_LENGTH = 120
EMPTY_ROLE_SENTINEL = '__empty__'
UNASSIGNED_OWNER_SENTINEL = 'unassigned'


@dataclass(frozen=True)
class StakeholderQueryParams:
    q: str = ''
    role: str = ''
    status: str = ''
    entity_type: str = ''
    relationship_owner_raw: str = ''
    relationship_owner_uuid: UUID | None = None
    relationship_owner_unassigned: bool = False
    issue: str = ''
    ordering: str = 'name'
    page: int | None = None
    page_size: int = DEFAULT_PAGE_SIZE

    def active_filter_keys(self) -> list[str]:
        keys: list[str] = []
        if self.q:
            keys.append('q')
        if self.role:
            keys.append('role')
        if self.status:
            keys.append('status')
        if self.entity_type:
            keys.append('entity_type')
        if self.relationship_owner_raw:
            keys.append('relationship_owner')
        if self.issue:
            keys.append('issue')
        return keys


def _get_single_param(query_params, key: str) -> str:
    if hasattr(query_params, 'getlist'):
        values = query_params.getlist(key)
        if len(values) > 1:
            raise CodedValidationError(
                {key: _('Ambiguous repeated query parameter is not allowed.')},
                code='ambiguous_query_parameter',
            )
        return str(values[0]) if values else ''
    raw = query_params.get(key)
    return '' if raw is None else str(raw)


def parse_stakeholder_query_params(
    query_params,
    *,
    can_view_sensitive_contacts: bool,
    allow_pagination: bool = True,
) -> StakeholderQueryParams:
    """Validate and normalize shared query params for list, matrix, analytics, and export."""
    q_raw = _get_single_param(query_params, 'q')
    if len(q_raw) > MAX_QUERY_LENGTH:
        raise CodedValidationError(
            {'q': _('Search query must be at most 200 characters.')},
            code='query_too_long',
        )
    q = q_raw.strip()

    role_raw = _get_single_param(query_params, 'role').strip()
    if len(role_raw) > MAX_ROLE_LENGTH:
        raise CodedValidationError(
            {'role': _('Role filter value is too long.')},
            code='invalid_role_filter',
        )

    status_raw = _get_single_param(query_params, 'status').strip()
    if status_raw and status_raw not in VALID_STATUSES:
        raise CodedValidationError(
            {'status': _('Invalid status filter.')},
            code='invalid_status_filter',
        )

    entity_type_raw = _get_single_param(query_params, 'entity_type').strip()
    if entity_type_raw and entity_type_raw not in VALID_ENTITY_TYPES:
        raise CodedValidationError(
            {'entity_type': _('Invalid entity type filter.')},
            code='invalid_entity_type_filter',
        )

    owner_raw = _get_single_param(query_params, 'relationship_owner').strip()
    owner_uuid: UUID | None = None
    owner_unassigned = False
    if owner_raw:
        if owner_raw == UNASSIGNED_OWNER_SENTINEL:
            owner_unassigned = True
        else:
            try:
                owner_uuid = UUID(owner_raw)
            except (ValueError, TypeError) as exc:
                raise CodedValidationError(
                    {'relationship_owner': _('Invalid relationship owner identifier.')},
                    code='invalid_relationship_owner_filter',
                ) from exc

    issue_raw = _get_single_param(query_params, 'issue').strip()
    if issue_raw:
        if issue_raw in SENSITIVE_ISSUE_CODES and not can_view_sensitive_contacts:
            raise PermissionDenied(_('Sensitive contact permission is required for this filter.'))
        if issue_raw not in ALL_ISSUE_CODES:
            raise CodedValidationError(
                {'issue': _('Invalid quality issue filter.')},
                code='invalid_issue_filter',
            )

    ordering_raw = _get_single_param(query_params, 'ordering').strip() or 'name'
    if ordering_raw not in ORDERING_FIELDS:
        raise CodedValidationError(
            {'ordering': _('Invalid ordering parameter.')},
            code='invalid_ordering',
        )

    page: int | None = None
    page_size = DEFAULT_PAGE_SIZE
    if allow_pagination:
        page_raw = _get_single_param(query_params, 'page').strip()
        page_size_raw = _get_single_param(query_params, 'page_size').strip()
        if page_raw:
            try:
                page = int(page_raw)
            except ValueError as exc:
                raise CodedValidationError(
                    {'page': _('Page must be a positive integer.')},
                    code='invalid_pagination',
                ) from exc
            if page < 1:
                raise CodedValidationError(
                    {'page': _('Page must be a positive integer.')},
                    code='invalid_pagination',
                )
        if page_size_raw:
            try:
                page_size = int(page_size_raw)
            except ValueError as exc:
                raise CodedValidationError(
                    {'page_size': _('Page size must be between 1 and 100.')},
                    code='invalid_pagination',
                ) from exc
            if not (1 <= page_size <= MAX_PAGE_SIZE):
                raise CodedValidationError(
                    {'page_size': _('Page size must be between 1 and 100.')},
                    code='invalid_pagination',
                )

    return StakeholderQueryParams(
        q=q,
        role=role_raw,
        status=status_raw,
        entity_type=entity_type_raw,
        relationship_owner_raw=owner_raw,
        relationship_owner_uuid=owner_uuid,
        relationship_owner_unassigned=owner_unassigned,
        issue=issue_raw,
        ordering=ordering_raw,
        page=page,
        page_size=page_size,
    )


def get_active_project_member_ids(project_id) -> set[UUID]:
    return set(
        ProjectMember.objects.filter(
            project_id=project_id,
            status=MemberStatus.ACTIVE,
            user_id__isnull=False,
        ).values_list('user_id', flat=True)
    )


def get_owner_display_name(user) -> str | None:
    if user is None:
        return None
    full_name = (getattr(user, 'full_name', '') or '').strip()
    if full_name:
        return full_name
    username = (getattr(user, 'username', '') or '').strip()
    return username or None


def compute_contact_validity(row: Stakeholder) -> tuple[bool, bool, bool]:
    """Return (has_valid_phone, has_valid_email, has_invalid_contact)."""
    phone_raw = (row.phone or '').strip()
    email_raw = (row.email or '').strip()
    valid_phone = bool(phone_raw) and is_valid_phone_number(phone_raw)
    valid_email = bool(email_raw) and is_valid_email_address(email_raw)
    invalid_contact = (bool(phone_raw) and not valid_phone) or (bool(email_raw) and not valid_email)
    return valid_phone, valid_email, invalid_contact


def compute_stakeholder_issues(
    row: Stakeholder,
    active_member_ids: set[UUID],
    *,
    can_view_sensitive_contacts: bool,
) -> list[str]:
    """Compute permission-aware data-quality issue codes for a non-deleted stakeholder."""
    issues: list[str] = []
    if not (row.role or '').strip():
        issues.append('missing_role')
    if row.relationship_owner_id is None or row.relationship_owner_id not in active_member_ids:
        issues.append('missing_owner')
    if row.influence is None or row.interest is None:
        issues.append('missing_scores')
    if not (row.communication_need or '').strip():
        issues.append('missing_need')

    if can_view_sensitive_contacts:
        valid_phone, valid_email, invalid_contact = compute_contact_validity(row)
        if not valid_phone and not valid_email:
            issues.append('no_contact')
        if invalid_contact:
            issues.append('invalid_contact')
    return issues


def filter_stakeholders(
    project_id,
    params: StakeholderQueryParams,
    *,
    can_view_sensitive_contacts: bool,
) -> tuple[list[Stakeholder], set[UUID]]:
    """Return ordered, filtered non-deleted stakeholders (S0) plus active project member IDs."""
    qs = Stakeholder.objects.filter(
        project_id=project_id,
        is_deleted=False,
    ).select_related('relationship_owner')

    if params.status:
        qs = qs.filter(status=params.status)

    if params.entity_type:
        qs = qs.filter(entity_type=params.entity_type)

    if params.role:
        if params.role == EMPTY_ROLE_SENTINEL:
            qs = qs.filter(Q(role='') | Q(normalized_role=''))
        else:
            qs = qs.filter(normalized_role=normalize_role_key(params.role))

    if params.relationship_owner_unassigned:
        qs = qs.filter(relationship_owner__isnull=True)
    elif params.relationship_owner_uuid is not None:
        qs = qs.filter(relationship_owner_id=params.relationship_owner_uuid)

    if params.q:
        nq = normalize_persian_text(params.q)
        if nq:
            qs = qs.filter(
                Q(normalized_name__contains=nq) | Q(normalized_organization_name__contains=nq)
            )

    qs = qs.order_by(*ORDERING_FIELDS[params.ordering])
    active_member_ids = get_active_project_member_ids(project_id)

    rows: list[Stakeholder] = []
    for row in qs:
        issues = compute_stakeholder_issues(
            row,
            active_member_ids,
            can_view_sensitive_contacts=can_view_sensitive_contacts,
        )
        row._quality_issues_cache = issues
        row._owner_active_cache = (
            row.relationship_owner_id in active_member_ids
            if row.relationship_owner_id is not None
            else None
        )
        if params.issue and params.issue not in issues:
            continue
        rows.append(row)

    return rows, active_member_ids


def build_stakeholder_matrix(rows: list[Stakeholder]) -> dict:
    """Build R05 influence-interest matrix on the filtered stakeholder dataset S0."""
    buckets: dict[tuple[int, int], list[dict[str, str]]] = defaultdict(list)
    complete_count = 0
    incomplete_count = 0
    for s in rows:
        if s.influence is not None and s.interest is not None:
            buckets[(s.influence, s.interest)].append({'id': str(s.id), 'name': s.name})
            complete_count += 1
        else:
            incomplete_count += 1

    cells = [
        {'influence': inf, 'interest': intr, 'stakeholders': buckets[(inf, intr)]}
        for (inf, intr) in sorted(buckets.keys())
    ]
    return {
        'cells': cells,
        'total_count': len(rows),
        'complete_count': complete_count,
        'incomplete_count': incomplete_count,
    }


def _role_group_sort_key(item: dict) -> tuple[int, int, str]:
    norm = item['normalized_role']
    if not norm:
        return (2, 0, '')
    if norm in CANONICAL_STAKEHOLDER_ROLES:
        return (0, CANONICAL_STAKEHOLDER_ROLES.index(norm), norm)
    return (1, 0, norm)


def build_stakeholder_analytics(
    rows: list[Stakeholder],
    active_member_ids: set[UUID],
    *,
    can_view_sensitive_contacts: bool,
) -> dict:
    """Build R02 (role/status), R03 (contact coverage for S only), and R04 (active completeness)."""
    role_buckets: dict[str, dict] = {}
    active_rows: list[Stakeholder] = []
    inactive_count = 0
    canonical_set = set(CANONICAL_STAKEHOLDER_ROLES)

    for row in rows:
        raw_role = (row.role or '').strip()
        norm_role = normalize_role_key(raw_role)
        display_role = norm_role if norm_role in canonical_set else raw_role
        bucket = role_buckets.get(norm_role)
        if bucket is None:
            bucket = {
                'role': display_role,
                'normalized_role': norm_role,
                'active': 0,
                'inactive': 0,
                'total': 0,
            }
            role_buckets[norm_role] = bucket

        bucket['total'] += 1
        if row.status == StakeholderStatus.ACTIVE:
            bucket['active'] += 1
            active_rows.append(row)
        else:
            bucket['inactive'] += 1
            inactive_count += 1

    role_distribution = sorted(role_buckets.values(), key=_role_group_sort_key)

    # R04: Ownership & assessment completeness on active subset A
    missing_owner_count = 0
    missing_need_count = 0
    missing_role_count = 0
    missing_scores_count = 0
    public_deficient_ids: set[UUID] = set()
    all_deficient_ids: set[UUID] = set()

    for row in active_rows:
        issues = getattr(row, '_quality_issues_cache', None)
        if issues is None:
            issues = compute_stakeholder_issues(
                row,
                active_member_ids,
                can_view_sensitive_contacts=can_view_sensitive_contacts,
            )
        if 'missing_owner' in issues:
            missing_owner_count += 1
        if 'missing_need' in issues:
            missing_need_count += 1
        if 'missing_role' in issues:
            missing_role_count += 1
        if 'missing_scores' in issues:
            missing_scores_count += 1

        if any(code in PUBLIC_ISSUE_CODES for code in issues):
            public_deficient_ids.add(row.id)
        if issues:
            all_deficient_ids.add(row.id)

    payload: dict = {
        'total_count': len(rows),
        'active_count': len(active_rows),
        'inactive_count': inactive_count,
        'role_status_distribution': role_distribution,
        'ownership_and_assessment': {
            'active_total': len(active_rows),
            'missing_owner_count': missing_owner_count,
            'missing_need_count': missing_need_count,
            'missing_role_count': missing_role_count,
            'missing_scores_count': missing_scores_count,
            'public_deficient_count': len(public_deficient_ids),
            'deficient_count': (
                len(all_deficient_ids) if can_view_sensitive_contacts else len(public_deficient_ids)
            ),
        },
    }

    # R03: Contact coverage strictly omitted when caller lacks view_sensitive_contacts
    if can_view_sensitive_contacts:
        phone_only = 0
        email_only = 0
        both = 0
        neither = 0
        invalid_contact_count = 0
        for row in active_rows:
            valid_phone, valid_email, invalid_contact = compute_contact_validity(row)
            if invalid_contact:
                invalid_contact_count += 1
            if valid_phone and valid_email:
                both += 1
            elif valid_phone:
                phone_only += 1
            elif valid_email:
                email_only += 1
            else:
                neither += 1

        with_valid = phone_only + email_only + both
        coverage_pct = round((100.0 * with_valid) / len(active_rows), 1) if active_rows else None
        payload['contact_coverage'] = {
            'active_total': len(active_rows),
            'with_valid_contact': with_valid,
            'coverage_pct': coverage_pct,
            'phone_only': phone_only,
            'email_only': email_only,
            'both': both,
            'neither': neither,
            'invalid_contact_count': invalid_contact_count,
        }

    return payload
