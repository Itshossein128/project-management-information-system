"""Bilingual lifecycle error messages for daily reports."""
from __future__ import annotations

from typing import Optional
from django.utils.translation import get_language
from rest_framework.exceptions import ErrorDetail

LIFECYCLE_MESSAGES = {
    'report_not_in_submittable_state': {
        'fa': 'فقط گزارش‌های پیش‌نویس یا رد شده قابل ارسال هستند',
        'en': 'Only draft or rejected reports can be submitted.',
    },
    'rejection_reason_required': {
        'fa': 'دلیل رد الزامی است',
        'en': 'Rejection reason is required.',
    },
    'rejection_reason_min_length_10': {
        'fa': 'دلیل رد باید حداقل ۱۰ کاراکتر باشد',
        'en': 'Rejection reason must be at least 10 characters.',
    },
    'quantity_unset_invalid': {
        'fa': 'مقدار کارکرد باید مشخص شود؛ در صورت عدم کارکرد عدد صفر وارد شود',
        'en': 'Work quantity must be specified; enter zero if no work was performed.',
    },
    'correction_already_open': {
        'fa': 'درخواست اصلاح باز برای این گزارش وجود دارد',
        'en': 'An open correction request already exists for this report.',
    },
    'reason_required': {
        'fa': 'دلیل اصلاح باید حداقل ۱۰ کاراکتر باشد',
        'en': 'Correction reason must be at least 10 characters.',
    },
    'report_not_locked': {
        'fa': 'فقط گزارش قفل‌شده جاری قابل اصلاح است',
        'en': 'Only current approved reports can be corrected.',
    },
    'correction_not_open': {
        'fa': 'فقط درخواست اصلاح باز قابل لغو است',
        'en': 'Only open correction requests can be cancelled.',
    },
    'result_not_cancellable': {
        'fa': 'گزارش نتیجه دیگر پیش‌نویس نیست و قابل لغو نیست',
        'en': 'Result report is not a draft and cannot be cancelled.',
    },
    'source_not_restorable': {
        'fa': 'نسخه مبنای اصلاح قابل بازگردانی نیست',
        'en': 'Base report cannot be restored.',
    },
    'report_not_current': {'fa': 'نسخه گزارش جاری نیست', 'en': 'Report is not the current version.'},
    'historical_rebuild_rejected': {'fa': 'بازسازی نسخه تاریخی مجاز نیست', 'en': 'Historical report versions cannot be rebuilt.'},
    'rebuild_target_deleted': {'fa': 'گزارش حذف شده قابل بازسازی نیست', 'en': 'Deleted reports cannot be rebuilt.'},
    'correction_sources_stale': {
        'fa': 'منابع واحدهای تخصصی پس از تهیه یا ارسال نسخه اصلاحی تغییر کرده‌اند؛ ابتدا نسخه اصلاحی را بازسازی و دوباره بررسی کنید.',
        'en': 'Eligible unit sources changed after this correction was prepared or submitted; rebuild and review the correction before approving.',
    },
    'report_not_editable': {'fa': 'گزارش در وضعیت قابل ویرایش نیست', 'en': 'Report is not in an editable state.'},
    'report_locked': {'fa': 'گزارش قفل شده است', 'en': 'Report is locked.'},
    'derived_collection_read_only': {'fa': 'ردیف‌های مشتق‌شده فقط‌خواندنی هستند', 'en': 'Derived rows are read-only.'},
    'derived_readonly': {'fa': 'ردیف‌های مشتق‌شده فقط‌خواندنی هستند', 'en': 'Derived rows are read-only.'},
    'use_cancel_correction': {
        'fa': 'پیش‌نویس اصلاح را فقط از مسیر لغو درخواست اصلاح می‌توان حذف کرد',
        'en': 'A correction draft can only be removed by cancelling the correction request.',
    },
    'invalid_idempotency_key': {
        'fa': 'سرآیند Idempotency-Key یا X-Operation-Id باید یک UUID معتبر باشد',
        'en': 'The Idempotency-Key / X-Operation-Id header must be a valid UUID.',
    },
    'operation_id_reused': {
        'fa': 'این شناسه عملیات پیشتر با محتوای دیگری استفاده شده است',
        'en': 'This operation identifier was already used with a different payload.',
    },
    'date_required': {'fa': 'تاریخ الزامی است', 'en': 'A date is required.'},
    'sod_self_approval_forbidden': {'fa': 'ثبت‌کننده گزارش نمی‌تواند آن را تأیید کند', 'en': 'The submitter cannot approve their own report.'},
}


def get_lifecycle_msg(code: str, request=None) -> str:
    """Return localized lifecycle message.

    Defaults to Persian for standard calls or 'fa' headers;
    returns English when requested via Accept-Language: en or translation.override('en').
    """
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
            if cur.startswith('fa'):
                lang = 'fa'

    entry = LIFECYCLE_MESSAGES.get(code, {})
    return entry.get(lang) or entry.get('fa') or ''


def lifecycle_error_detail(code: str, request=None) -> ErrorDetail:
    """Helper returning an ErrorDetail with stable code and localized message."""
    return ErrorDetail(get_lifecycle_msg(code, request=request), code=code)
