"""Official report and provenance selector for A.8.01 unit-to-progress reconciliation."""

from __future__ import annotations

from datetime import date
from typing import Any
from uuid import UUID

from django.db.models import Exists, OuterRef, Q

from field_reports.models import (
    DailyReport,
    DailyReportActivity,
    DailyReportCorrectionRequest,
    DailyReportDerivedSource,
    ReportStatus,
)
from field_reports.services.correction_service import OPEN_CORRECTION_STATUSES


def get_official_daily_activities(project_id: UUID | str, report_date: date) -> list[DailyReportActivity]:
    """
    Select official derived daily activities for a project on or before report_date.
    Keep the approved predecessor while its current replacement awaits approval.
    """
    open_replacement = DailyReportCorrectionRequest.objects.filter(
        project_id=project_id,
        source_report_id=OuterRef('report_id'),
        status__in=OPEN_CORRECTION_STATUSES,
        is_deleted=False,
        result_report__project_id=project_id,
        result_report__is_current=True,
        result_report__is_deleted=False,
    ).exclude(result_report__status=ReportStatus.APPROVED)
    return list(
        DailyReportActivity.objects.filter(
            Q(report__is_current=True) | Exists(open_replacement),
            report__project_id=project_id,
            report__report_date__lte=report_date,
            report__status=ReportStatus.APPROVED,
            report__is_deleted=False,
            is_deleted=False,
            is_derived=True,
            quantity_measured=True,
            quantity__isnull=False,
            activity_ref__isnull=False,
            activity_ref__project_id=project_id,
            activity_ref__is_deleted=False,
        ).select_related('report', 'report__supersedes', 'activity_ref', 'activity_ref__unit')
    )


def get_daily_report_correction_metadata(
    report_ids: list[UUID | str],
    project_id: UUID | str | None = None,
) -> dict[str, dict[str, Any]]:
    """
    Resolve late-correction and approval metadata for a set of daily report IDs.
    """
    if not report_ids:
        return {}

    reports_qs = DailyReport.objects.filter(pk__in=report_ids, is_deleted=False).select_related('supersedes')
    if project_id is not None:
        reports_qs = reports_qs.filter(project_id=project_id)
    reports_by_id = {str(r.pk): r for r in reports_qs}

    corr_qs = DailyReportCorrectionRequest.objects.filter(
        result_report_id__in=list(reports_by_id.keys()),
        is_deleted=False,
    ).select_related('source_report', 'result_report').order_by('-decided_at', '-requested_at', '-created_at')
    if project_id is not None:
        corr_qs = corr_qs.filter(project_id=project_id)

    correction_by_result: dict[str, DailyReportCorrectionRequest] = {}
    for cr in corr_qs:
        key = str(cr.result_report_id)
        if key not in correction_by_result:
            correction_by_result[key] = cr

    meta_by_id: dict[str, dict[str, Any]] = {}
    for rid, report in reports_by_id.items():
        cr = correction_by_result.get(rid)
        if cr is not None:
            actual_change = cr.decided_at or report.approved_at or cr.requested_at
            meta_by_id[rid] = {
                'is_correction': True,
                'original_report_date': cr.source_report.report_date.isoformat(),
                'actual_change_at': actual_change.isoformat() if actual_change else None,
                'correction_reason': cr.reason,
                'predecessor_report_id': str(cr.source_report_id),
                'predecessor_version': cr.source_report.version_number,
            }
        elif report.supersedes_id is not None:
            actual_change = report.approved_at or report.updated_at
            meta_by_id[rid] = {
                'is_correction': True,
                'original_report_date': report.supersedes.report_date.isoformat(),
                'actual_change_at': actual_change.isoformat() if actual_change else None,
                'correction_reason': None,
                'predecessor_report_id': str(report.supersedes_id),
                'predecessor_version': report.supersedes.version_number,
            }
        else:
            meta_by_id[rid] = {
                'is_correction': False,
                'original_report_date': report.report_date.isoformat(),
                'actual_change_at': report.approved_at.isoformat() if report.approved_at else None,
                'correction_reason': None,
                'predecessor_report_id': None,
                'predecessor_version': None,
            }

    return meta_by_id


def get_activity_sources_and_lineage(
    daily_activity_ids: list[UUID | str],
    project_id: UUID | str | None = None,
) -> dict[str, list[dict[str, Any]]]:
    """
    Map derived DailyReportActivity row IDs to their DailyReportDerivedSource provenance links.
    Enforces project scope on both daily_report and source_report when project_id is provided.
    """
    sources_by_row: dict[str, list[dict[str, Any]]] = {}
    if not daily_activity_ids:
        return sources_by_row

    qs = DailyReportDerivedSource.objects.filter(
        derived_kind='activity',
        derived_row_id__in=[str(aid) for aid in daily_activity_ids],
    ).select_related('source_report', 'daily_report', 'daily_report__supersedes').order_by('ordinal', 'id')

    if project_id is not None:
        qs = qs.filter(daily_report__project_id=project_id)

    derived_sources = list(qs)
    report_ids = list({src.daily_report_id for src in derived_sources})
    correction_meta = get_daily_report_correction_metadata(report_ids, project_id=project_id)

    for src in derived_sources:
        # Fail closed if the linked unit source report belongs to another project.
        if (
            project_id is not None
            and src.source_report is not None
            and str(src.source_report.project_id) != str(project_id)
        ):
            continue

        row_id = src.derived_row_id
        if row_id not in sources_by_row:
            sources_by_row[row_id] = []

        meta = correction_meta.get(str(src.daily_report_id), {
            'is_correction': False,
            'original_report_date': src.daily_report.report_date.isoformat(),
            'actual_change_at': src.daily_report.approved_at.isoformat() if src.daily_report.approved_at else None,
            'correction_reason': None,
            'predecessor_report_id': None,
            'predecessor_version': None,
        })

        sources_by_row[row_id].append({
            'source_report_id': str(src.source_report_id_snapshot),
            'source_report_version': src.source_report_version,
            'source_unit': src.source_unit,
            'source_row_kind': src.source_row_kind,
            'source_row_id': src.source_row_id,
            'contribution_value': src.contribution_value,
            'status': src.source_report.status if src.source_report else 'unknown',
            'source_report_available': bool(src.source_report and not src.source_report.is_deleted),
            'daily_report_id': str(src.daily_report_id),
            'daily_report_status': src.daily_report.status,
            'daily_report_version': src.daily_report.version_number,
            'is_correction': meta['is_correction'],
            'original_report_date': meta['original_report_date'],
            'actual_change_at': meta['actual_change_at'],
            'correction_reason': meta['correction_reason'],
            'predecessor_report_id': meta['predecessor_report_id'],
            'predecessor_version': meta['predecessor_version'],
        })

    return sources_by_row
