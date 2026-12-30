"""Shared list and export result assembly."""

from __future__ import annotations

import re
import unicodedata

from subcontractors.services.contract_links import contract_state
from subcontractors.services.risk_service import batch_financial_summaries, precalculate_risk_flags

_SPACE = re.compile(r'\s+')


def normalize_search_text(value: str) -> str:
    text = unicodedata.normalize('NFKC', value or '')
    text = text.replace('ي', 'ی').replace('ك', 'ک').replace('ة', 'ه')
    text = _SPACE.sub(' ', text).strip()
    return text.casefold()


def text_matches(sub, query: str, *, include_contact_name: bool) -> bool:
    needle = normalize_search_text(query)
    if not needle:
        return True
    if needle in normalize_search_text(sub.company_name or ''):
        return True
    if include_contact_name and needle in normalize_search_text(sub.responsible_person or ''):
        return True
    return False


def collect_subcontractors(qs, request, *, include_contact_name: bool, include_financial: bool):
    """Apply the approved filter order and return the ordered rows plus count."""
    status_filter = (request.query_params.get('status') or '').strip()
    discipline = normalize_search_text(request.query_params.get('discipline') or '')
    query = request.query_params.get('q')
    risk_only = request.query_params.get('risk_only') == 'true'

    if status_filter:
        qs = qs.filter(status=status_filter)

    rows = list(qs)
    if discipline:
        rows = [row for row in rows if discipline in normalize_search_text(row.discipline or '')]
    if query is not None and normalize_search_text(query):
        rows = [row for row in rows if text_matches(row, query, include_contact_name=include_contact_name)]

    risk_map = precalculate_risk_flags(rows)
    visible = []
    for row in rows:
        row._risk_cache = risk_map.get(row.id, (False, []))
        row._contract_state = contract_state(row)
        if risk_only and not row._risk_cache[0]:
            continue
        visible.append(row)

    visible.sort(key=lambda row: ((row.company_name or ''), str(row.id)))
    if include_financial:
        batch_financial_summaries(visible)
    return visible, len(visible)


def find_homonyms(project_id, company_name: str, *, exclude_id=None) -> list[dict]:
    """Return active same-project subcontractors with the same normalized company name (M01)."""
    from subcontractors.models import Subcontractor

    target = normalize_search_text(company_name or '')
    if not target or not project_id:
        return []
    qs = Subcontractor.objects.filter(project_id=project_id, is_deleted=False).only(
        'id', 'company_name', 'discipline', 'status',
    )
    if exclude_id:
        qs = qs.exclude(pk=exclude_id)
    matches = []
    for row in qs:
        if normalize_search_text(row.company_name or '') == target:
            matches.append({
                'id': str(row.id),
                'company_name': row.company_name,
                'discipline': row.discipline,
                'status': row.status,
            })
    matches.sort(key=lambda item: (item['company_name'], item['id']))
    return matches


def current_report_activities(sub):
    """Use the same report revisions and stable ordering for preview and export."""
    from field_reports.models import DailyReportActivity

    if not sub.company_name:
        return DailyReportActivity.objects.none()
    return (
        DailyReportActivity.objects.filter(
            report__project_id=sub.project_id,
            report__is_deleted=False,
            report__is_current=True,
            is_deleted=False,
            subcontractor_name__icontains=sub.company_name,
        )
        .select_related('report')
        .order_by('-report__report_date', '-id')
    )
