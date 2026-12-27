"""
Tree assembly, hierarchy invariant validation, and spatial derivation helpers for
project ExecutionLocation nodes (Location Breakdown Structure).
"""
from __future__ import annotations

from collections import defaultdict
from dataclasses import dataclass
import re
from typing import Iterable, Optional

from django.utils.translation import get_language
from rest_framework.exceptions import ErrorDetail

from projects.location_models import ExecutionLocation, ExecutionLocationType

# Root nodes have depth=0; depth=5 is the 6th level (Site/Parcel -> Phase -> Block -> Floor -> Zone -> Space).
MAX_LOCATION_DEPTH = 5
SPATIAL_FIELD_MAX_LEN = 60

LOCATION_ERROR_MESSAGES: dict[str, dict[str, str]] = {
    'location_code_required': {
        'fa': 'کد موقعیت الزامی است.',
        'en': 'Location code is required.',
    },
    'location_name_required': {
        'fa': 'عنوان موقعیت الزامی است.',
        'en': 'Location name is required.',
    },
    'location_type_required': {
        'fa': 'انتخاب نوع موقعیت الزامی است.',
        'en': 'Location type is required.',
    },
    'invalid_location_type': {
        'fa': 'نوع موقعیت انتخاب‌شده معتبر نیست.',
        'en': 'Selected location type is invalid.',
    },
    'location_code_duplicate': {
        'fa': 'کد موقعیت در بین موقعیت‌های فعال این پروژه تکراری است.',
        'en': 'This location code already exists on an active location in this project.',
    },
    'location_parent_not_in_project': {
        'fa': 'موقعیت والد انتخاب‌شده متعلق به این پروژه نیست.',
        'en': 'Selected parent location does not belong to this project.',
    },
    'location_parent_inactive': {
        'fa': 'موقعیت والد انتخاب‌شده غیرفعال است و نمی‌توان زیرموقعیت جدید زیر آن تعریف کرد.',
        'en': 'Selected parent location is inactive and cannot be assigned to new or moved locations.',
    },
    'location_circular_parent': {
        'fa': 'انتخاب خود موقعیت یا یکی از زیرمجموعه‌های آن به عنوان والد مجاز نیست.',
        'en': 'A location cannot be its own parent or placed under one of its descendants.',
    },
    'location_max_depth_exceeded': {
        'fa': 'حداکثر عمق مجاز ساختار مکانی (۶ سطح) رعایت نشده است.',
        'en': 'Maximum location hierarchy depth (6 levels) exceeded.',
    },
    'location_has_children': {
        'fa': 'این موقعیت دارای زیرموقعیت است و قابل حذف نیست؛ ابتدا زیرموقعیت‌ها را حذف کنید یا آن را غیرفعال نمایید.',
        'en': 'This location has child locations and cannot be deleted; remove children first or deactivate it instead.',
    },
    'location_in_use': {
        'fa': 'این موقعیت در فعالیت‌های ثبت‌شده استفاده شده و قابل حذف نیست؛ می‌توانید آن را غیرفعال نمایید.',
        'en': 'This location is referenced by recorded activities and cannot be deleted; deactivate it instead.',
    },
    'location_not_in_project_scope': {
        'fa': 'موقعیت انتخاب‌شده متعلق به این پروژه نیست.',
        'en': 'Selected location does not belong to this project.',
    },
    'location_inactive': {
        'fa': 'موقعیت انتخاب‌شده غیرفعال است و برای ثبت فعالیت جدید قابل انتخاب نیست.',
        'en': 'Selected location is inactive and cannot be used for new activities.',
    },
    'location_not_supported_for_unit': {
        'fa': 'انتخاب موقعیت اجرای فعالیت ساختاریافته فقط در گزارش واحدهای ابنیه، تأسیسات برقی و تأسیسات مکانیکی پشتیبانی می‌شود.',
        'en': 'Structured activity execution locations are only supported on Buildings, Electrical, and Mechanical unit reports.',
    },
}


def get_location_error_message(code: str, request=None) -> str:
    """Return a bilingual (fa/en) error message matching Accept-Language or active locale."""
    lang = 'fa'
    if request is not None and hasattr(request, 'META'):
        accept = request.META.get('HTTP_ACCEPT_LANGUAGE', '')
        if accept:
            primary = accept.split(',')[0].strip().lower()
            if primary.startswith('en'):
                lang = 'en'
            elif primary.startswith('fa'):
                lang = 'fa'
    else:
        from django.utils.translation.trans_real import _active

        active_trans = getattr(_active, 'value', None)
        if active_trans and hasattr(active_trans, 'to_language'):
            active_lang = active_trans.to_language()
            if active_lang.startswith('en'):
                lang = 'en'
            elif active_lang.startswith('fa'):
                lang = 'fa'
        else:
            cur = (get_language() or '').lower()
            if cur.startswith('en'):
                lang = 'en'
            elif cur.startswith('fa'):
                lang = 'fa'

    entry = LOCATION_ERROR_MESSAGES.get(code, {})
    return entry.get(lang) or entry.get('fa') or code


def location_error_detail(code: str, request=None) -> ErrorDetail:
    """Return an ErrorDetail carrying a stable machine code and localized message."""
    return ErrorDetail(get_location_error_message(code, request=request), code=code)

PARCEL_SLOT_TYPES = frozenset({ExecutionLocationType.PARCEL, ExecutionLocationType.PHASE})
BLOCK_SLOT_TYPES = frozenset({ExecutionLocationType.BLOCK})
FLOOR_SLOT_TYPES = frozenset({ExecutionLocationType.FLOOR})
ZONE_SLOT_TYPES = frozenset({
    ExecutionLocationType.ZONE,
    ExecutionLocationType.UNIT,
    ExecutionLocationType.SPACE,
    ExecutionLocationType.OUTDOOR,
})

_LOCATION_TYPE_CODE_PREFIX: dict[str, str] = {
    ExecutionLocationType.PARCEL: 'P',
    ExecutionLocationType.PHASE: 'PH',
    ExecutionLocationType.BLOCK: 'B',
    ExecutionLocationType.FLOOR: 'F',
    ExecutionLocationType.UNIT: 'U',
    ExecutionLocationType.ZONE: 'Z',
    ExecutionLocationType.SPACE: 'S',
    ExecutionLocationType.OUTDOOR: 'O',
}
_DIGIT_TRANSLATION = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')


def generate_unique_location_code(project_id, location_type: str, name: str) -> str:
    """
    Generate a stable, meaningful, project-unique active code for an ExecutionLocation.
    Callers must hold the project row lock inside transaction.atomic().
    """
    prefix = _LOCATION_TYPE_CODE_PREFIX.get(location_type, 'L')
    existing_lower = {
        c.lower()
        for c in ExecutionLocation.objects.filter(
            project_id=project_id,
            is_deleted=False,
            is_active=True,
        ).values_list('code', flat=True)
        if c
    }

    normalized_name = (name or '').translate(_DIGIT_TRANSLATION)
    digits = ''.join(re.findall(r'\d+', normalized_name))
    if digits:
        base = f'{prefix}{digits}'[:40]
        if base.lower() not in existing_lower:
            return base
        suffix = 2
        while f'{base}-{suffix}'.lower() in existing_lower:
            suffix += 1
        return f'{base}-{suffix}'[:50]

    ascii_words = re.findall(r'[A-Za-z0-9]+', normalized_name)
    if ascii_words:
        slug = '-'.join(ascii_words).upper()[:30]
        base = f'{prefix}-{slug}'[:40]
        if base.lower() not in existing_lower:
            return base
        suffix = 2
        while f'{base}-{suffix}'.lower() in existing_lower:
            suffix += 1
        return f'{base}-{suffix}'[:50]

    seq = 1
    while f'{prefix}-{seq}'.lower() in existing_lower:
        seq += 1
    return f'{prefix}-{seq}'


@dataclass(frozen=True)
class LocationMetadata:
    depth: int
    full_path: str
    full_code_path: str
    is_effectively_active: bool
    spatial_breakdown: dict[str, Optional[str]]
    children_count: int
    usage_count: int


def _join_slot(values: list[str]) -> Optional[str]:
    cleaned = [v.strip() for v in values if v and v.strip()]
    if not cleaned:
        return None
    joined = ' / '.join(cleaned)
    return joined[:SPATIAL_FIELD_MAX_LEN]


def derive_spatial_fields_from_chain(chain: Iterable[ExecutionLocation]) -> dict[str, Optional[str]]:
    """Map an ancestor chain [root, ..., node] into parcel/block/floor/zone summary slots."""
    parcels: list[str] = []
    blocks: list[str] = []
    floors: list[str] = []
    zones: list[str] = []

    for node in chain:
        ltype = node.location_type
        if ltype in PARCEL_SLOT_TYPES:
            parcels.append(node.name)
        elif ltype in BLOCK_SLOT_TYPES:
            blocks.append(node.name)
        elif ltype in FLOOR_SLOT_TYPES:
            floors.append(node.name)
        elif ltype in ZONE_SLOT_TYPES:
            zones.append(node.name)

    return {
        'parcel': _join_slot(parcels),
        'block': _join_slot(blocks),
        'floor': _join_slot(floors),
        'zone': _join_slot(zones),
    }


def get_ancestor_chain(
    location: ExecutionLocation,
    nodes_by_id: Optional[dict] = None,
) -> list[ExecutionLocation]:
    """Return [root, ..., location] walking upward with cycle protection."""
    if nodes_by_id is None:
        all_nodes = ExecutionLocation.objects.filter(
            project_id=location.project_id,
            is_deleted=False,
        )
        nodes_by_id = {n.id: n for n in all_nodes}
        nodes_by_id.setdefault(location.id, location)

    chain: list[ExecutionLocation] = []
    visited: set = set()
    curr: Optional[ExecutionLocation] = location
    while curr is not None and curr.id not in visited:
        visited.add(curr.id)
        chain.append(curr)
        parent_id = curr.parent_id
        if parent_id is None:
            break
        curr = nodes_by_id.get(parent_id)
        if curr is None:
            # Fallback for soft-deleted or external parent reference if any
            curr = ExecutionLocation.objects.filter(id=parent_id).first()
    chain.reverse()
    return chain


def compute_full_path(chain: Iterable[ExecutionLocation]) -> str:
    return ' › '.join(n.name for n in chain if n.name)


def compute_full_code_path(chain: Iterable[ExecutionLocation]) -> str:
    return ' / '.join(n.code for n in chain if n.code)


def compute_is_effectively_active(chain: Iterable[ExecutionLocation]) -> bool:
    return all(n.is_active and not n.is_deleted for n in chain)


def is_location_effectively_active(location: ExecutionLocation) -> bool:
    chain = get_ancestor_chain(location)
    return compute_is_effectively_active(chain)


def derive_spatial_fields(location: ExecutionLocation) -> dict[str, Optional[str]]:
    chain = get_ancestor_chain(location)
    return derive_spatial_fields_from_chain(chain)


def would_create_cycle(location_id, candidate_parent_id, nodes_by_id: dict) -> bool:
    """Return True if assigning candidate_parent_id as parent of location_id forms a cycle."""
    if candidate_parent_id is None:
        return False
    if str(candidate_parent_id) == str(location_id):
        return True
    visited: set = set()
    curr_id = candidate_parent_id
    while curr_id is not None and curr_id not in visited:
        if str(curr_id) == str(location_id):
            return True
        visited.add(curr_id)
        node = nodes_by_id.get(curr_id)
        curr_id = node.parent_id if node is not None else None
    return False


def compute_subtree_height(location_id, children_map: dict) -> int:
    """Return max edges below location_id (0 for leaf)."""
    visited: set = set()

    def _dfs(nid) -> int:
        if nid in visited:
            return 0
        visited.add(nid)
        kids = children_map.get(nid, [])
        if not kids:
            return 0
        return 1 + max(_dfs(k.id) for k in kids)

    return _dfs(location_id)


def compute_node_depth(location_id, nodes_by_id: dict) -> int:
    """Return 0 for root, 1 for child of root, etc."""
    depth = 0
    visited: set = set()
    curr = nodes_by_id.get(location_id)
    while curr is not None and curr.parent_id is not None and curr.id not in visited:
        visited.add(curr.id)
        depth += 1
        curr = nodes_by_id.get(curr.parent_id)
    return depth


def build_location_tree_metadata(
    project_id,
    usage_counts: Optional[dict] = None,
) -> tuple[list[ExecutionLocation], dict[object, LocationMetadata]]:
    """
    Fetch all non-deleted ExecutionLocation nodes for a project in a single query,
    order them in pre-order depth-first tree order, and compute metadata for every node.
    """
    nodes = list(
        ExecutionLocation.objects.filter(
            project_id=project_id,
            is_deleted=False,
        ).order_by('sort_order', 'code', 'name')
    )
    nodes_by_id = {n.id: n for n in nodes}
    children_map: dict = defaultdict(list)
    roots: list[ExecutionLocation] = []

    for node in nodes:
        if node.parent_id and node.parent_id in nodes_by_id:
            children_map[node.parent_id].append(node)
        else:
            roots.append(node)

    if usage_counts is None:
        from django.db.models import Count
        from sub_reports.models import DisciplineSubReportActivity

        usage_counts = dict(
            DisciplineSubReportActivity.objects.filter(
                sub_report__project_id=project_id,
                is_deleted=False,
                execution_location_ref__isnull=False,
            )
            .values('execution_location_ref_id')
            .annotate(cnt=Count('id'))
            .values_list('execution_location_ref_id', 'cnt')
        )

    ordered: list[ExecutionLocation] = []
    meta_map: dict[object, LocationMetadata] = {}
    visited: set = set()

    def _append_slot(current: Optional[str], value: str) -> Optional[str]:
        cleaned = value.strip() if value else ''
        if not cleaned:
            return current
        if not current:
            return cleaned[:SPATIAL_FIELD_MAX_LEN]
        return f'{current} / {cleaned}'[:SPATIAL_FIELD_MAX_LEN]

    def _visit(
        node: ExecutionLocation,
        depth: int,
        parent_full_path: str,
        parent_code_path: str,
        parent_active: bool,
        parcel: Optional[str],
        block: Optional[str],
        floor: Optional[str],
        zone: Optional[str],
    ) -> None:
        node_id = node.id
        if node_id in visited:
            return
        visited.add(node_id)

        name = node.name
        code = node.code
        full_path = f'{parent_full_path} › {name}' if parent_full_path and name else (name or parent_full_path)
        full_code_path = f'{parent_code_path} / {code}' if parent_code_path and code else (code or parent_code_path)
        is_eff_active = parent_active and node.is_active and not node.is_deleted

        ltype = node.location_type
        if ltype in PARCEL_SLOT_TYPES:
            parcel = _append_slot(parcel, name)
        elif ltype in BLOCK_SLOT_TYPES:
            block = _append_slot(block, name)
        elif ltype in FLOOR_SLOT_TYPES:
            floor = _append_slot(floor, name)
        elif ltype in ZONE_SLOT_TYPES:
            zone = _append_slot(zone, name)

        ordered.append(node)
        kids = children_map.get(node_id, [])
        meta_map[node_id] = LocationMetadata(
            depth=depth,
            full_path=full_path,
            full_code_path=full_code_path,
            is_effectively_active=is_eff_active,
            spatial_breakdown={
                'parcel': parcel,
                'block': block,
                'floor': floor,
                'zone': zone,
            },
            children_count=len(kids),
            usage_count=int(usage_counts.get(node_id, 0)),
        )
        next_depth = depth + 1
        for child in kids:
            _visit(
                child,
                next_depth,
                full_path,
                full_code_path,
                is_eff_active,
                parcel,
                block,
                floor,
                zone,
            )

    for root in roots:
        _visit(root, 0, '', '', True, None, None, None, None)

    # Safety net for any orphaned cycle nodes (should never exist)
    for node in nodes:
        if node.id not in visited:
            chain = get_ancestor_chain(node, nodes_by_id)
            ordered.append(node)
            meta_map[node.id] = LocationMetadata(
                depth=len(chain) - 1,
                full_path=compute_full_path(chain),
                full_code_path=compute_full_code_path(chain),
                is_effectively_active=compute_is_effectively_active(chain),
                spatial_breakdown=derive_spatial_fields_from_chain(chain),
                children_count=len(children_map.get(node.id, [])),
                usage_count=int(usage_counts.get(node.id, 0)),
            )

    return ordered, meta_map


def collect_subtree_ids(root_id, nodes: Iterable[ExecutionLocation]) -> set:
    """Return {root_id} plus all non-deleted descendant IDs within the given project nodes."""
    children_map: dict = defaultdict(list)
    for node in nodes:
        if node.parent_id is not None:
            children_map[node.parent_id].append(node.id)

    result: set = set()
    stack = [root_id]
    while stack:
        current = stack.pop()
        if current in result:
            continue
        result.add(current)
        stack.extend(children_map.get(current, []))
    return result


def sync_editable_activities_for_location_subtree(project_id, root_location_id) -> int:
    """
    Synchronize derived spatial fields and path snapshots for editable (draft/rejected,
    current) unit-report activities linked to `root_location_id` or its descendants.

    Approved, submitted, and superseded historical reports are intentionally left untouched
    so historical snapshots remain immutable and self-consistent.
    """
    from sub_reports.models import DisciplineSubReportActivity, SubReportStatus

    ordered, meta_map = build_location_tree_metadata(project_id, usage_counts={})
    subtree_ids = collect_subtree_ids(root_location_id, ordered)
    if not subtree_ids:
        return 0

    editable_rows = list(
        DisciplineSubReportActivity.objects.filter(
            sub_report__project_id=project_id,
            sub_report__is_current=True,
            sub_report__is_deleted=False,
            sub_report__status__in=(SubReportStatus.DRAFT, SubReportStatus.REJECTED),
            is_deleted=False,
            execution_location_ref_id__in=subtree_ids,
        )
    )
    updated_count = 0
    for row in editable_rows:
        meta = meta_map.get(row.execution_location_ref_id)
        if meta is None:
            continue
        new_parcel = meta.spatial_breakdown['parcel']
        new_block = meta.spatial_breakdown['block']
        new_floor = meta.spatial_breakdown['floor']
        new_zone = meta.spatial_breakdown['zone']
        new_path = meta.full_path
        if (
            row.parcel != new_parcel
            or row.block != new_block
            or row.floor != new_floor
            or row.zone != new_zone
            or row.execution_location_path_snapshot != new_path
        ):
            row.parcel = new_parcel
            row.block = new_block
            row.floor = new_floor
            row.zone = new_zone
            row.execution_location_path_snapshot = new_path
            row.save(
                update_fields=[
                    'parcel',
                    'block',
                    'floor',
                    'zone',
                    'execution_location_path_snapshot',
                ]
            )
            updated_count += 1
    return updated_count
