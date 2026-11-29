"""Official report and provenance selector for A.8.01 unit-to-progress reconciliation."""

from __future__ import annotations

from datetime import date
from decimal import Decimal
from typing import Any
from uuid import UUID

from django.db.models import Sum

from field_reports.models import DailyReport, DailyReportActivity, DailyReportDerivedSource, ReportStatus


def get_official_daily_activities(project_id: UUID | str, report_date: date) -> list[DailyReportActivity]:
    """
    Select official derived daily activities for a project on or before report_date.
    Only approved, non-deleted, current daily reports contribute.
    """
    return list(
        DailyReportActivity.objects.filter(
            report__project_id=project_id,
            report__report_date__lte=report_date,
            report__status=ReportStatus.APPROVED,
            report__is_current=True,
            report__is_deleted=False,
            is_deleted=False,
            quantity_measured=True,
            quantity__isnull=False,
            activity_ref__isnull=False,
        ).select_related('report', 'activity_ref')
    )


def get_activity_sources_and_lineage(daily_activity_ids: list[UUID | str]) -> dict[str, list[dict[str, Any]]]:
    """
    Map derived DailyReportActivity row IDs to their DailyReportDerivedSource provenance links.
    """
    sources_by_row: dict[str, list[dict[str, Any]]] = {}
    if not daily_activity_ids:
        return sources_by_row

    derived_sources = DailyReportDerivedSource.objects.filter(
        derived_kind='activity',
        derived_row_id__in=[str(aid) for aid in daily_activity_ids],
    ).select_related('source_report')

    for src in derived_sources:
        row_id = src.derived_row_id
        if row_id not in sources_by_row:
            sources_by_row[row_id] = []
        sources_by_row[row_id].append({
            'source_report_id': str(src.source_report_id_snapshot),
            'source_report_version': src.source_report_version,
            'source_unit': src.source_unit,
            'source_row_kind': src.source_row_kind,
            'source_row_id': src.source_row_id,
            'contribution_value': src.contribution_value,
            'status': src.source_report.status if src.source_report else 'unknown',
        })

    return sources_by_row
