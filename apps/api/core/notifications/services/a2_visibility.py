"""Visibility for the two A.2 in-app notification types."""

from __future__ import annotations

import re
from urllib.parse import parse_qs, urlsplit

from subcontractors.services.access import can_read_operational, can_view_evaluations

A2_AT_RISK = 'subcontractor_at_risk'
A2_SCORE_LOW = 'subcontractor_score_low'
_DOSSIER_PATH = re.compile(r'/projects/[^/]+/subcontractors/[^/]+/?$')
_LEGACY_SCORE_MESSAGE = re.compile(
    r'نمره عملکرد پیمانکار .+ \([0-9.]+\) کمتر از [0-9.]+ است',
)

SAFE_TEXT = {
    A2_AT_RISK: {
        'fa': ('پیمانکار فرعی در وضعیت ریسک', 'یک پرونده پیمانکار فرعی نیازمند بررسی است.'),
        'en': ('Subcontractor at risk', 'A subcontractor record needs review.'),
    },
    A2_SCORE_LOW: {
        'fa': ('نمره پیمانکار فرعی پایین است', 'یک پرونده پیمانکار فرعی نمره پایینی دارد.'),
        'en': ('Low subcontractor score', 'A subcontractor record has a low score.'),
    },
}


def classify_a2_notification(notification) -> str | None:
    try:
        link = urlsplit(notification.link or '')
    except ValueError:
        return None
    is_dossier = _DOSSIER_PATH.fullmatch(link.path) is not None
    is_project_alerts = link.path.rstrip('/') == f'/projects/{notification.project_id}/alerts'
    if is_dossier or is_project_alerts:
        marker = parse_qs(link.query).get('a2')
        if marker == [A2_SCORE_LOW]:
            return A2_SCORE_LOW
        if marker == [A2_AT_RISK] or is_dossier:
            return A2_AT_RISK
        if _LEGACY_SCORE_MESSAGE.fullmatch(notification.message):
            return A2_SCORE_LOW
    return None


def notification_is_visible(user, notification) -> bool:
    kind = classify_a2_notification(notification)
    if kind is None:
        return True
    if not notification.project_id or not can_read_operational(user, notification.project_id):
        return False
    if kind == A2_SCORE_LOW and not can_view_evaluations(user, notification.project_id):
        return False
    return True


def visible_notification_ids(user, notifications) -> list:
    return [row.id for row in notifications if notification_is_visible(user, row)]


def safe_notification_text(notification, language: str = 'fa') -> tuple[str, str] | None:
    kind = classify_a2_notification(notification)
    if kind is None:
        return None
    lang = 'en' if str(language).lower().startswith('en') else 'fa'
    return SAFE_TEXT[kind][lang]
