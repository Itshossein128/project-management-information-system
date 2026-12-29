"""Temporary XLSX workbooks from the same projection as the page."""

from __future__ import annotations

from decimal import Decimal
from io import BytesIO

from openpyxl import Workbook

from common.jalali import gregorian_to_jalali
from field_reports.excel_safety import literalize_cell

LIST_BASE = ('id', 'company_name', 'discipline', 'status', 'risk_flag')
LIST_EXTRAS = ('latest_score', 'outstanding')
DOSSIER_EXTRAS = (
    'responsible_person',
    'phone',
    'effective_contract_amount',
    'outstanding',
    'retention_held',
    'latest_score_date',
    'latest_score',
)

HEADERS = {
    'fa': {
        'id': 'شناسه',
        'company_name': 'نام شرکت',
        'discipline': 'رشته',
        'status': 'وضعیت',
        'risk_flag': 'نشان ریسک',
        'latest_score': 'آخرین نمره',
        'outstanding': 'طلب معوق',
        'responsible_person': 'مسئول',
        'phone': 'تلفن',
        'effective_contract_amount': 'مبلغ مؤثر قرارداد',
        'retention_held': 'سپرده حسن انجام',
        'latest_score_date': 'تاریخ آخرین نمره',
    },
    'en': {
        'id': 'ID',
        'company_name': 'Company',
        'discipline': 'Discipline',
        'status': 'Status',
        'risk_flag': 'Risk',
        'latest_score': 'Latest score',
        'outstanding': 'Outstanding',
        'responsible_person': 'Responsible person',
        'phone': 'Phone',
        'effective_contract_amount': 'Effective contract amount',
        'retention_held': 'Retention held',
        'latest_score_date': 'Latest score date',
    },
}

STATUS_LABELS = {
    'fa': {
        'active': 'فعال',
        'suspended': 'تعلیق',
        'completed': 'تکمیل‌شده',
        'terminated': 'فسخ',
    },
    'en': {
        'active': 'Active',
        'suspended': 'Suspended',
        'completed': 'Completed',
        'terminated': 'Terminated',
    },
}

RISK_LABELS = {
    'fa': {True: 'در خطر', False: 'بدون ریسک'},
    'en': {True: 'At risk', False: 'Not at risk'},
}


def request_language(request) -> str:
    header = ''
    if request is not None:
        header = request.headers.get('Accept-Language', '') or request.META.get('HTTP_ACCEPT_LANGUAGE', '')
    return 'en' if str(header).lower().startswith('en') else 'fa'


def _excel_decimal(value: Decimal):
    if value == 0:
        return 0
    as_float = float(value)
    if as_float != as_float or abs(as_float) == float('inf'):
        return format(value, 'f')
    digits = format(value, 'f').replace('.', '').replace('-', '').lstrip('0') or '0'
    recovered = Decimal(str(as_float))
    if len(digits) <= 15 and recovered.quantize(Decimal('0.01')) == value.quantize(Decimal('0.01')):
        return as_float
    return format(value, 'f')


def _money_cell(summary, key):
    if not summary or summary.get(key) is None:
        return None
    return _excel_decimal(Decimal(summary[key]))


def _score_cell(score):
    if score is None or score.overall_score is None:
        return None
    return _excel_decimal(Decimal(score.overall_score))


def build_rows(subs, *, kind: str, flags: dict, language: str):
    show_costs = flags.get('show_costs')
    show_eval = flags.get('show_evaluations')
    show_contacts = flags.get('show_contacts')
    columns = list(LIST_BASE)
    if kind == 'list':
        if show_eval:
            columns.append('latest_score')
        if show_costs:
            columns.append('outstanding')
    else:
        if show_contacts:
            columns.extend(['responsible_person', 'phone'])
        if show_costs:
            columns.extend(['effective_contract_amount', 'outstanding', 'retention_held'])
        if show_eval:
            columns.extend(['latest_score_date', 'latest_score'])

    headers = [HEADERS[language][key] for key in columns]
    body = []
    for sub in subs:
        summary = sub._financial_summary_cache if show_costs else None
        score = None
        if show_eval:
            from subcontractors.services.risk_service import latest_score_record
            score = latest_score_record(sub)
        flag = bool(sub._risk_cache[0]) if hasattr(sub, '_risk_cache') else False
        values = {
            'id': str(sub.id),
            'company_name': sub.company_name or '',
            'discipline': sub.discipline or None,
            'status': STATUS_LABELS[language].get(sub.status, sub.status),
            'risk_flag': RISK_LABELS[language][flag],
            'latest_score': _score_cell(score),
            'outstanding': _money_cell(summary, 'outstanding'),
            'responsible_person': sub.responsible_person or None,
            'phone': sub.phone or None,
            'effective_contract_amount': _money_cell(summary, 'effective_amount'),
            'retention_held': _money_cell(summary, 'retention_held'),
            'latest_score_date': _format_date(score.score_date, language) if score else None,
        }
        body.append([values[key] for key in columns])
    return headers, body


def _format_date(value, language: str) -> str:
    if value is None:
        return ''
    if language == 'fa':
        return gregorian_to_jalali(value)
    return value.isoformat()


SHEET_TITLES = {
    'fa': 'پیمانکاران فرعی',
    'en': 'Subcontractors',
}

ACTIVITY_SHEET_TITLES = {
    'fa': 'فعالیت‌ها',
    'en': 'Activities',
}

ACTIVITY_HEADERS = {
    'fa': ['تاریخ', 'شیفت', 'قطعه', 'بلوک', 'طبقه', 'شرح', 'نفر', 'مقدار', 'واحد'],
    'en': ['Date', 'Shift', 'Zone', 'Block', 'Floor', 'Description', 'Headcount', 'Quantity', 'Unit'],
}


def render_workbook(subs, *, kind: str, flags: dict, language: str) -> bytes:
    headers, body = build_rows(subs, kind=kind, flags=flags, language=language)
    book = Workbook()
    sheet = book.active
    lang = 'en' if str(language).lower().startswith('en') else 'fa'
    sheet.title = SHEET_TITLES[lang]
    sheet.append(headers)
    for row in body:
        sheet.append(row)
    for cells in sheet.iter_rows(min_row=2):
        for cell in cells:
            if isinstance(cell.value, str):
                literalize_cell(cell)
    buffer = BytesIO()
    book.save(buffer)
    return buffer.getvalue()


def render_activities_workbook(activities, *, language: str) -> bytes:
    """Render server-side sanitized XLSX for subcontractor daily-report activities (M06)."""
    lang = 'en' if str(language).lower().startswith('en') else 'fa'
    book = Workbook()
    sheet = book.active
    sheet.title = ACTIVITY_SHEET_TITLES[lang]
    sheet.append(ACTIVITY_HEADERS[lang])
    for row in activities:
        qty = _excel_decimal(Decimal(str(row.quantity))) if row.quantity is not None else None
        sheet.append([
            _format_date(row.report.report_date, lang) if row.report_id and row.report else '',
            row.shift or '',
            row.zone or '',
            row.block or '',
            row.floor or '',
            row.activity_description or '',
            row.headcount if row.headcount is not None else None,
            qty,
            row.unit or '',
        ])
    for cells in sheet.iter_rows(min_row=2):
        for cell in cells:
            if isinstance(cell.value, str):
                literalize_cell(cell)
    buffer = BytesIO()
    book.save(buffer)
    return buffer.getvalue()
