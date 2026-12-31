"""Confidential, formula-safe A3-1 XLSX export and zero-PII audit service for project stakeholders."""

from __future__ import annotations

import logging
import re
import uuid
from datetime import datetime, timezone as dt_timezone
from io import BytesIO
from zoneinfo import ZoneInfo

from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from openpyxl import Workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

from audit.service import build_audit_payload, record_audit_log
from common.jalali import gregorian_to_jalali
from config.exceptions import CodedValidationError
from field_reports.excel_safety import configure_report_print, literalize_cell
from projects.contractor_utils import STAKEHOLDER_ROLE_LABELS, normalize_role_key
from projects.services.stakeholder_identity import (
    is_valid_phone_number,
    validate_iranian_national_id,
    validate_iranian_organization_national_id,
)
from projects.services.stakeholder_query import (
    EMPTY_ROLE_SENTINEL,
    StakeholderQueryParams,
    get_owner_display_name,
)

logger = logging.getLogger(__name__)

EXPORT_FORMAT_VERSION = 'A3-1'

_DIGITS = str.maketrans('۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩', '01234567890123456789')
_EMAIL_IN_TEXT_RE = re.compile(
    r'(?<![A-Za-z0-9_%+-])[A-Za-z0-9._%+-]+@(?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,}(?![A-Za-z0-9_-])'
)
_IRAN_PHONE_RE = re.compile(
    r'(?<![0-9+])(?:\+98|0098|\(?0)[\s().-]{0,3}[1-9](?:[\s().-]{0,3}[0-9]){9}(?![0-9])'
)
_IRAN_98_PHONE_RE = re.compile(
    r'(?<![A-Za-z0-9+])98[\s().-]{0,3}[1-9](?:[\s().-]{0,3}[0-9]){9}(?![0-9])'
)
_INTL_PHONE_START_RE = re.compile(r'(?<![0-9+])\+[\s-]?[1-9]|(?<![A-Za-z0-9+_-])00[\s-]?[1-9]')
_ID_CANDIDATE_RE = re.compile(r'(?<!\d)(\d(?:[\s-]?\d){9,10})(?!\d)')

EXPORT_ERROR_MESSAGES = {
    'fa': {
        'sensitive_query_not_allowed': (
            'متن جست‌وجو یا فیلتر حاوی اطلاعات تماس یا شناسه هویتی رسمی است و امکان خروجی‌گیری وجود ندارد.'
        ),
        'sensitive_data_in_public_field': (
            'یکی از فیلدهای عمومی پروژه یا ذی‌نفعان حاوی اطلاعات تماس یا شناسه هویتی رسمی است. '
            'پیش از خروجی‌گیری آن را اصلاح کنید.'
        ),
        'stakeholder_export_failed': (
            'تولید فایل خروجی ذی‌نفعان با خطا مواجه شد. لطفاً دوباره تلاش کنید.'
        ),
    },
    'en': {
        'sensitive_query_not_allowed': (
            'Search or filter text appears to contain contact or official identity data and cannot be exported.'
        ),
        'sensitive_data_in_public_field': (
            'A public project or stakeholder field appears to contain sensitive contact or identity '
            'information. Review and clean public fields before exporting.'
        ),
        'stakeholder_export_failed': (
            'Unable to generate stakeholder export file. Please try again.'
        ),
    },
}

SHEET_TITLES = {
    'fa': 'ذی‌نفعان',
    'en': 'Stakeholders',
}

REPORT_TITLES = {
    'fa': 'فهرست ذی‌نفعان پروژه',
    'en': 'Project Stakeholder Register',
}

ENTITY_TYPE_LABELS = {
    'fa': {'person': 'شخص حقیقی', 'organization': 'شخص حقوقی / سازمان', '': ''},
    'en': {'person': 'Natural person', 'organization': 'Organization', '': ''},
}

STATUS_LABELS = {
    'fa': {'active': 'فعال', 'inactive': 'غیرفعال'},
    'en': {'active': 'Active', 'inactive': 'Inactive'},
}

ASSESSMENT_LABELS = {
    'fa': {True: 'کامل', False: 'ناقص'},
    'en': {True: 'Complete', False: 'Incomplete'},
}

ISSUE_LABELS = {
    'fa': {
        'missing_role': 'بدون نقش',
        'missing_owner': 'مسئول نیازمند تعیین',
        'missing_scores': 'ارزیابی ناقص',
        'missing_need': 'نیاز ارتباطی نامشخص',
        'no_contact': 'فاقد راه تماس',
        'invalid_contact': 'تماس نیازمند اصلاح',
    },
    'en': {
        'missing_role': 'Missing role',
        'missing_owner': 'Owner needs assignment',
        'missing_scores': 'Incomplete assessment',
        'missing_need': 'Missing communication need',
        'no_contact': 'No valid contact',
        'invalid_contact': 'Invalid contact',
    },
}

ORDERING_LABELS = {
    'fa': {
        'name': 'نام (صعودی)',
        '-name': 'نام (نزولی)',
        'role': 'نقش (صعودی)',
        '-role': 'نقش (نزولی)',
        'status': 'وضعیت (صعودی)',
        '-status': 'وضعیت (نزولی)',
    },
    'en': {
        'name': 'Name (A-Z)',
        '-name': 'Name (Z-A)',
        'role': 'Role (A-Z)',
        '-role': 'Role (Z-A)',
        'status': 'Status (A-Z)',
        '-status': 'Status (Z-A)',
    },
}

PUBLIC_COLUMNS = (
    'row_num',
    'id',
    'name',
    'organization_name',
    'entity_type',
    'role',
    'status',
    'relationship_owner',
    'influence',
    'interest',
    'assessment_status',
)

SENSITIVE_COLUMNS = ('phone', 'email')

COLUMN_HEADERS = {
    'fa': {
        'row_num': 'ردیف',
        'id': 'شناسه ذی‌نفع',
        'name': 'نام',
        'organization_name': 'سازمان وابسته',
        'entity_type': 'نوع هویت',
        'role': 'نقش',
        'status': 'وضعیت',
        'relationship_owner': 'مسئول رابطه',
        'influence': 'نفوذ',
        'interest': 'علاقه',
        'assessment_status': 'وضعیت ارزیابی',
        'phone': 'تلفن',
        'email': 'ایمیل',
    },
    'en': {
        'row_num': '#',
        'id': 'Stakeholder ID',
        'name': 'Name',
        'organization_name': 'Organization',
        'entity_type': 'Entity Type',
        'role': 'Role',
        'status': 'Status',
        'relationship_owner': 'Relationship Owner',
        'influence': 'Influence',
        'interest': 'Interest',
        'assessment_status': 'Assessment Status',
        'phone': 'Phone',
        'email': 'Email',
    },
}

COLUMN_WIDTHS = {
    'row_num': 7,
    'id': 38,
    'name': 24,
    'organization_name': 24,
    'entity_type': 18,
    'role': 22,
    'status': 13,
    'relationship_owner': 22,
    'influence': 10,
    'interest': 10,
    'assessment_status': 16,
    'phone': 22,
    'email': 28,
}


def resolve_export_language(request) -> str:
    explicit = (request.query_params.get('lang') or '').strip().lower() if request else ''
    if explicit.startswith('en'):
        return 'en'
    if explicit.startswith('fa'):
        return 'fa'
    header = ''
    if request is not None:
        header = request.headers.get('Accept-Language', '') or request.META.get('HTTP_ACCEPT_LANGUAGE', '')
    return 'en' if str(header).lower().startswith('en') else 'fa'


def _contains_phone_pattern(translated: str) -> bool:
    """Detect Iranian or international phone numbers even when formatted adjacent to each other."""
    for pattern in (_IRAN_PHONE_RE, _IRAN_98_PHONE_RE):
        for match in pattern.finditer(translated):
            if is_valid_phone_number(match.group(0).strip()):
                return True

    n = len(translated)
    for start_match in _INTL_PHONE_START_RE.finditer(translated):
        start = start_match.start()
        prefix_len = 1 if translated[start] == '+' else 2
        idx = start + prefix_len
        digits_after_prefix = 0
        while idx < n and digits_after_prefix < 16:
            ch = translated[idx]
            if ch.isdigit():
                digits_after_prefix += 1
                next_is_digit = idx + 1 < n and translated[idx + 1].isdigit()
                if 7 <= digits_after_prefix <= 15 and not next_is_digit:
                    candidate = translated[start : idx + 1].strip()
                    if is_valid_phone_number(candidate):
                        return True
                idx += 1
            elif ch in ' \t().-':
                idx += 1
            else:
                break
    return False


def _detect_official_identity(text: str | None, *, is_phone_field: bool = False) -> str | None:
    """Detect checksum-valid Iranian 10-digit national ID or non-zero-leading 11-digit organization ID."""
    if not text:
        return None
    trimmed = str(text).strip()
    if not trimmed:
        return None
    translated = trimmed.translate(_DIGITS)
    # Explicit E.164 international phones starting with '+' are never raw Iranian official IDs.
    if is_phone_field and translated.startswith('+') and is_valid_phone_number(translated):
        return None
    for match in _ID_CANDIDATE_RE.finditer(translated):
        token = re.sub(r'[\s-]', '', match.group(1))
        if len(token) == 10 and validate_iranian_national_id(token):
            return 'national_id'
        if len(token) == 11 and not token.startswith('0') and validate_iranian_organization_national_id(token):
            return 'organization_national_id'
    return None


def _safe_export_phone(raw: str | None) -> str | None:
    trimmed = (raw or '').strip()
    if not trimmed:
        return None
    if _detect_official_identity(trimmed, is_phone_field=True):
        return None
    return trimmed


def _safe_export_email(raw: str | None) -> str | None:
    trimmed = (raw or '').strip()
    if not trimmed:
        return None
    if _detect_official_identity(trimmed, is_phone_field=False):
        return None
    return trimmed


def detect_sensitive_pattern(text: str | None) -> str | None:
    """Detect explicit email, phone, or checksum-valid Iranian national/org ID in public text."""
    if not text:
        return None
    translated = str(text).translate(_DIGITS)
    if _EMAIL_IN_TEXT_RE.search(translated):
        return 'email'
    if _contains_phone_pattern(translated):
        return 'phone'
    return _detect_official_identity(translated, is_phone_field=False)


def validate_export_public_safety(
    project,
    rows,
    params: StakeholderQueryParams,
    *,
    language: str = 'fa',
) -> None:
    """Block export without echoing values if query filters or public exported fields contain PII patterns."""
    lang = 'en' if str(language).lower().startswith('en') else 'fa'
    canonical_roles = set(STAKEHOLDER_ROLE_LABELS['en'].keys())

    if params.q and detect_sensitive_pattern(params.q):
        raise CodedValidationError(
            {'q': EXPORT_ERROR_MESSAGES[lang]['sensitive_query_not_allowed']},
            code='sensitive_query_not_allowed',
        )

    if (
        params.role
        and params.role != EMPTY_ROLE_SENTINEL
        and normalize_role_key(params.role) not in canonical_roles
        and detect_sensitive_pattern(params.role)
    ):
        raise CodedValidationError(
            {'role': EXPORT_ERROR_MESSAGES[lang]['sensitive_query_not_allowed']},
            code='sensitive_query_not_allowed',
        )

    project_checks = (
        ('project_code', getattr(project, 'project_code', '')),
        ('project_name', getattr(project, 'project_name', '')),
    )
    for field_name, val in project_checks:
        if detect_sensitive_pattern(val):
            raise CodedValidationError(
                {field_name: EXPORT_ERROR_MESSAGES[lang]['sensitive_data_in_public_field']},
                code='sensitive_data_in_public_field',
            )

    known_entity_types = set(ENTITY_TYPE_LABELS['en'].keys())
    known_statuses = set(STATUS_LABELS['en'].keys())
    for row in rows:
        raw_role = (row.role or '').strip()
        legacy_role = raw_role if (raw_role and normalize_role_key(raw_role) not in canonical_roles) else ''
        raw_entity_type = (row.entity_type or '').strip()
        legacy_entity_type = raw_entity_type if raw_entity_type not in known_entity_types else ''
        raw_status = (row.status or '').strip()
        legacy_status = raw_status if raw_status not in known_statuses else ''
        for field_name, val in (
            ('name', row.name),
            ('organization_name', row.organization_name),
            ('entity_type', legacy_entity_type),
            ('role', legacy_role),
            ('status', legacy_status),
            ('relationship_owner', get_owner_display_name(row.relationship_owner)),
        ):
            if detect_sensitive_pattern(val):
                raise CodedValidationError(
                    {field_name: EXPORT_ERROR_MESSAGES[lang]['sensitive_data_in_public_field']},
                    code='sensitive_data_in_public_field',
                )


def _format_role_label(raw_role: str | None, lang: str) -> str:
    trimmed = (raw_role or '').strip()
    if not trimmed:
        return 'بدون نقش' if lang == 'fa' else 'No role'
    norm = normalize_role_key(trimmed)
    return STAKEHOLDER_ROLE_LABELS[lang].get(norm, trimmed)


def _format_local_timestamp(extracted_at: datetime, lang: str) -> str:
    tz_name = getattr(settings, 'TIME_ZONE', 'Asia/Tehran') or 'Asia/Tehran'
    try:
        tz = ZoneInfo(tz_name)
    except Exception:
        tz = timezone.get_default_timezone()
    local_dt = extracted_at.astimezone(tz)
    offset = local_dt.strftime('%z')
    offset_fmt = f'{offset[:3]}:{offset[3:]}' if len(offset) == 5 else '+00:00'
    if lang == 'fa':
        jalali_date = gregorian_to_jalali(local_dt.date())
        return f'{jalali_date} {local_dt.strftime("%H:%M:%S")} ({offset_fmt})'
    return f'{local_dt.strftime("%Y-%m-%d %H:%M:%S")} ({offset_fmt})'


def _format_filters_summary(params: StakeholderQueryParams, lang: str) -> str:
    parts: list[str] = []
    if lang == 'fa':
        status_val = STATUS_LABELS['fa'].get(params.status, 'همه') if params.status else 'همه'
        parts.append(f'وضعیت: {status_val}')
        if params.role:
            role_txt = 'بدون نقش' if params.role == EMPTY_ROLE_SENTINEL else _format_role_label(params.role, 'fa')
            parts.append(f'نقش: {role_txt}')
        if params.entity_type:
            parts.append(f'نوع: {ENTITY_TYPE_LABELS["fa"].get(params.entity_type, params.entity_type)}')
        if params.relationship_owner_unassigned:
            parts.append('مسئول: تعیین نشده')
        elif params.relationship_owner_uuid:
            parts.append(f'مسئول: {params.relationship_owner_uuid}')
        if params.issue:
            parts.append(f'نشان: {ISSUE_LABELS["fa"].get(params.issue, params.issue)}')
        if params.q:
            parts.append(f'جست‌وجو: {params.q}')
    else:
        status_val = STATUS_LABELS['en'].get(params.status, 'All') if params.status else 'All'
        parts.append(f'Status: {status_val}')
        if params.role:
            role_txt = 'No role' if params.role == EMPTY_ROLE_SENTINEL else _format_role_label(params.role, 'en')
            parts.append(f'Role: {role_txt}')
        if params.entity_type:
            parts.append(f'Entity Type: {ENTITY_TYPE_LABELS["en"].get(params.entity_type, params.entity_type)}')
        if params.relationship_owner_unassigned:
            parts.append('Owner: Unassigned')
        elif params.relationship_owner_uuid:
            parts.append(f'Owner: {params.relationship_owner_uuid}')
        if params.issue:
            parts.append(f'Issue: {ISSUE_LABELS["en"].get(params.issue, params.issue)}')
        if params.q:
            parts.append(f'Search: {params.q}')
    return ' | '.join(parts)


def safe_export_filename(project, extracted_at: datetime) -> str:
    raw_code = getattr(project, 'project_code', '') or 'project'
    safe_code = re.sub(r'[^A-Za-z0-9_-]+', '-', str(raw_code)).strip('-') or 'project'
    safe_code = safe_code[:32]
    utc_compact = extracted_at.astimezone(dt_timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    return f'stakeholders-{safe_code}-{utc_compact}.xlsx'


def render_stakeholder_workbook(
    project,
    rows,
    *,
    params: StakeholderQueryParams,
    can_view_sensitive_contacts: bool,
    language: str,
    export_id: uuid.UUID,
    extracted_at: datetime,
) -> bytes:
    """Render single-sheet A3-1 XLSX workbook with strict column allowlist & formula safety."""
    lang = 'en' if str(language).lower().startswith('en') else 'fa'
    columns = list(PUBLIC_COLUMNS)
    if can_view_sensitive_contacts:
        columns.extend(SENSITIVE_COLUMNS)
    num_cols = len(columns)
    last_col_letter = get_column_letter(num_cols)

    book = Workbook()
    book.properties.creator = 'Velora'
    book.properties.title = REPORT_TITLES[lang]
    book.properties.subject = EXPORT_FORMAT_VERSION
    book.properties.description = ''
    book.properties.keywords = ''

    sheet = book.active
    sheet.title = SHEET_TITLES[lang]
    sheet.views.sheetView[0].rightToLeft = lang == 'fa'

    # Styling primitives
    title_font = Font(name='Tahoma', size=12, bold=True, color='102A43')
    meta_font = Font(name='Tahoma', size=10, bold=False, color='334E68')
    header_font = Font(name='Tahoma', size=10, bold=True, color='FFFFFF')
    body_font = Font(name='Tahoma', size=10, color='102A43')

    meta_fill = PatternFill(fill_type='solid', fgColor='F0F4F8')
    header_fill = PatternFill(fill_type='solid', fgColor='1E3A5F')
    zebra_fill = PatternFill(fill_type='solid', fgColor='F8FAFC')
    thin_side = Side(style='thin', color='CBD5E1')
    cell_border = Border(left=thin_side, right=thin_side, top=thin_side, bottom=thin_side)

    align_text = Alignment(
        horizontal='right' if lang == 'fa' else 'left',
        vertical='center',
        wrap_text=True,
    )
    align_center = Alignment(horizontal='center', vertical='center', wrap_text=True)

    utc_iso = extracted_at.astimezone(dt_timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')
    local_ts = _format_local_timestamp(extracted_at, lang)
    filters_text = _format_filters_summary(params, lang)
    order_text = ORDERING_LABELS[lang].get(params.ordering, params.ordering)

    if lang == 'fa':
        level_text = 'دارای تماس' if can_view_sensitive_contacts else 'عمومی'
        row1_text = (
            f'{REPORT_TITLES["fa"]} | نسخه قالب: {EXPORT_FORMAT_VERSION} | '
            f'پروژه: {project.project_name} ({project.project_code})'
        )
        row2_text = (
            f'زمان استخراج: {local_ts} | UTC: {utc_iso} | '
            f'شناسه استخراج: {export_id} | تعداد ردیف: {len(rows)}'
        )
        row3_text = f'فیلترها: {filters_text} | ترتیب: {order_text} | سطح دسترسی: {level_text}'
    else:
        level_text = 'With contacts' if can_view_sensitive_contacts else 'Public'
        row1_text = (
            f'{REPORT_TITLES["en"]} | Format: {EXPORT_FORMAT_VERSION} | '
            f'Project: {project.project_name} ({project.project_code})'
        )
        row2_text = (
            f'Extracted: {local_ts} | UTC: {utc_iso} | '
            f'Export ID: {export_id} | Records: {len(rows)}'
        )
        row3_text = f'Filters: {filters_text} | Ordering: {order_text} | Confidentiality: {level_text}'

    for row_idx, text_val, font in (
        (1, row1_text, title_font),
        (2, row2_text, meta_font),
        (3, row3_text, meta_font),
    ):
        sheet.merge_cells(start_row=row_idx, start_column=1, end_row=row_idx, end_column=num_cols)
        cell = sheet.cell(row=row_idx, column=1, value=text_val)
        literalize_cell(cell)
        cell.number_format = '@'
        cell.font = font
        cell.fill = meta_fill
        cell.alignment = align_text

    # Row 4: Column headers
    for col_idx, col_key in enumerate(columns, start=1):
        cell = sheet.cell(row=4, column=col_idx, value=COLUMN_HEADERS[lang][col_key])
        literalize_cell(cell)
        cell.number_format = '@'
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = align_center
        cell.border = cell_border
        sheet.column_dimensions[get_column_letter(col_idx)].width = COLUMN_WIDTHS[col_key]

    # Rows 5+: Stakeholder data (strict allowlist; NEVER identity_number or communication_need)
    unassigned_label = 'تعیین نشده' if lang == 'fa' else 'Unassigned'
    for seq_num, row in enumerate(rows, start=1):
        excel_row_idx = 4 + seq_num
        owner_name = get_owner_display_name(row.relationship_owner) or unassigned_label
        is_assessed = row.influence is not None and row.interest is not None
        values_map = {
            'row_num': seq_num,
            'id': str(row.id),
            'name': row.name or '',
            'organization_name': row.organization_name or '',
            'entity_type': ENTITY_TYPE_LABELS[lang].get(row.entity_type or '', row.entity_type or ''),
            'role': _format_role_label(row.role, lang),
            'status': STATUS_LABELS[lang].get(row.status, row.status),
            'relationship_owner': owner_name,
            'influence': int(row.influence) if row.influence is not None else None,
            'interest': int(row.interest) if row.interest is not None else None,
            'assessment_status': ASSESSMENT_LABELS[lang][is_assessed],
        }
        if can_view_sensitive_contacts:
            values_map['phone'] = _safe_export_phone(row.phone)
            values_map['email'] = _safe_export_email(row.email)

        for col_idx, col_key in enumerate(columns, start=1):
            val = values_map[col_key]
            cell = sheet.cell(row=excel_row_idx, column=col_idx, value=val)
            if isinstance(cell.value, str):
                literalize_cell(cell)
                cell.number_format = '@'
            cell.font = body_font
            cell.border = cell_border
            if seq_num % 2 == 0:
                cell.fill = zebra_fill
            cell.alignment = (
                align_center if col_key in ('row_num', 'influence', 'interest', 'status', 'assessment_status')
                else align_text
            )

    sheet.freeze_panes = 'A5'
    sheet.auto_filter.ref = f'A4:{last_col_letter}{max(4, 4 + len(rows))}'
    configure_report_print(sheet, title_rows='1:4', landscape=True)

    buffer = BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def _client_ip(request) -> str | None:
    if request is None:
        return None
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR')
    if forwarded:
        return forwarded.split(',')[0].strip()
    return request.META.get('REMOTE_ADDR')


def record_stakeholder_export_audit(
    *,
    request,
    project_id,
    export_id: uuid.UUID,
    outcome: str,
    confidentiality_level: str,
    filter_keys: list[str],
    ordering: str,
    row_count: int | None = None,
    error_code: str | None = None,
    raise_on_error: bool = False,
) -> None:
    """Persist privacy-safe audit record for every stakeholder export attempt (zero PII)."""
    try:
        actor = request.user if request and getattr(request, 'user', None) and request.user.is_authenticated else None
        changes = {
            'export_id': str(export_id),
            'outcome': outcome,
            'confidentiality_level': confidentiality_level,
            'filter_keys': list(filter_keys),
            'ordering': ordering,
            'format_version': EXPORT_FORMAT_VERSION,
        }
        if outcome == 'success' and row_count is not None:
            changes['row_count'] = row_count
        if error_code:
            changes['error_code'] = error_code

        from projects.models import Project

        safe_project_id = project_id if (project_id and Project.objects.filter(pk=project_id).exists()) else None
        payload = build_audit_payload(
            actor_id=actor.id if actor else None,
            project_id=safe_project_id,
            http_method=request.method if request else 'GET',
            path=request.path if request else '',
            resource_type='stakeholder_export',
            resource_id=export_id,
            changes=changes,
            ip_address=_client_ip(request),
        )
        record_audit_log(payload)
    except Exception:
        logger.exception('Failed to persist stakeholder export audit log export_id=%s', export_id)
        if raise_on_error:
            raise
