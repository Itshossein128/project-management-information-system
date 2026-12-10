"""Daily report correction requests and version lineage."""
from __future__ import annotations

from django.db import transaction
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone
from rest_framework.exceptions import ErrorDetail, ValidationError

from field_reports.services.activity_log import invalidate_activity_log_cache
from field_reports.services.lifecycle_errors import get_lifecycle_msg, lifecycle_error_detail

from field_reports.models import (
    CorrectionRequestStatus,
    DailyReport,
    DailyReportDerivedSource,
    DailyReportActivity,
    DailyReportConcreteLog,
    DailyReportCorrectionRequest,
    DailyReportEquipment,
    DailyReportIncident,
    DailyReportLabor,
    DailyReportLaborCamp,
    DailyReportMachineryRow,
    DailyReportMaterial,
    DailyReportGeneralActivity,
    DailyReportVisit,
    DailyReportWorkedShift,
    ReportStatus,
)

OPEN_CORRECTION_STATUSES = {
    CorrectionRequestStatus.DRAFT,
    CorrectionRequestStatus.SUBMITTED,
}

CHILD_CLONE_SPECS = (
    (DailyReportActivity, 'activities', {
        'activity_ref_id', 'activity_description', 'shift', 'subcontractor_name',
        'subcontractor_ref_id', 'headcount', 'zone', 'block', 'floor', 'location_detail',
        'quantity', 'quantity_measured', 'unit', 'execution_percentage', 'achieved_milestones',
        'responsible_user_id', 'responsible_name', 'notes', 'photo_file_id',
        'contractor_ref_id', 'crew_name', 'foreman_count', 'worker_count', 'parcel',
        'source_sub_report_id', 'source_discipline', 'is_derived',
    }),
    (DailyReportLabor, 'labor_entries', {
        'project_id', 'report_date', 'labor_category', 'job_title', 'custom_title',
        'contractor_ref_id', 'contractor_name',
        'shift_1_count', 'shift_2_count', 'shift_3_count', 'total_count',
        'work_hours', 'overtime_hours', 'daily_rate', 'absence_count',
        'source_set_complete', 'source_sub_report_id', 'source_discipline', 'is_derived',
    }),
    (DailyReportEquipment, 'equipment_entries', {
        'equipment_id', 'equipment_name', 'equipment_ref', 'shift', 'status',
        'ownership_type', 'work_start', 'work_end', 'repair_hours', 'idle_hours',
        'idle_reason', 'productive_hours', 'hourly_rate', 'fuel_cost',
        'activity_ref_id', 'notes',
    }),
    (DailyReportMaterial, 'material_entries', {
        'material_ref_id', 'material_description', 'quantity', 'unit_cost', 'unit',
        'transaction_type', 'consumption_location', 'supplier',
        'warehouse_document_reference', 'receipt_resolved', 'reconciliation_status',
        'reconciliation_reason', 'reconciliation_document_id',
        'reconciliation_document_quantity', 'reconciliation_document_unit',
        'reconciliation_checked_at',
        'activity_ref_id', 'notes', 'source_sub_report_id', 'source_discipline', 'is_derived',
    }),
    (DailyReportConcreteLog, 'concrete_logs', {
        'concrete_description', 'volume_m3', 'activity_ref_id', 'zone', 'block',
        'floor', 'notes', 'structural_element', 'parcel', 'batching_plant',
        'truck_delivery_note_number', 'lab_sample_code', 'sampling_state',
        'test_sheet_count', 'qc_inspection_id', 'source_sub_report_id',
        'source_discipline', 'is_derived',
    }),
    (DailyReportLaborCamp, 'labor_camp_entries', {
        'connex_number', 'subcontractor_name', 'contractor_ref_id', 'total_residents',
        'present_count', 'on_leave_count', 'capacity',
    }),
    (DailyReportIncident, 'incidents', {
        'incident_type', 'description', 'corrective_action',
        'follow_up_owner_user_id', 'follow_up_owner_name', 'due_date',
        'severity', 'notification_id', 'row_number', 'source_report_id', 'source_row_id',
    }),
    (DailyReportMachineryRow, 'machinery_rows', {
        'equipment_type', 'equipment_ref_id', 'status_total', 'status_active',
        'status_ready', 'status_inactive', 'status_under_repair', 'operating_hours',
        'stoppage_hours', 'repair_hours', 'stoppage_reason_code', 'conflict_flags',
        'source_sub_report_id', 'source_discipline', 'is_derived',
    }),
    (DailyReportGeneralActivity, 'general_activities', {
        'row_number', 'activity_description', 'location', 'quantity', 'unit', 'notes',
        'source_sub_report_id', 'source_discipline', 'is_derived',
    }),
    (DailyReportVisit, 'visits', {
        'row_number', 'text', 'source_sub_report_id', 'source_discipline', 'is_derived',
    }),
)


def _clone_children(source: DailyReport, target: DailyReport) -> None:
    id_map: dict[str, str] = {str(source.id): str(target.id)}
    for model, related_name, fields in CHILD_CLONE_SPECS:
        manager = getattr(source, related_name)
        for row in manager.filter(is_deleted=False):
            data = {field: getattr(row, field) for field in fields}
            clone = model.objects.create(report=target, **data)
            id_map[str(row.pk)] = str(clone.pk)

    DailyReportDerivedSource.objects.bulk_create([
        DailyReportDerivedSource(
            daily_report=target,
            derived_kind=item.derived_kind,
            derived_row_id=id_map.get(item.derived_row_id, item.derived_row_id),
            source_report_id=item.source_report_id,
            source_report_id_snapshot=item.source_report_id_snapshot,
            source_report_version=item.source_report_version,
            source_unit=item.source_unit,
            source_row_kind=item.source_row_kind,
            source_row_id=item.source_row_id,
            contribution_value=item.contribution_value,
            contribution_snapshot=item.contribution_snapshot,
            ordinal=item.ordinal,
        )
        for item in source.derived_sources.all()
    ])
    DailyReportWorkedShift.objects.bulk_create([
        DailyReportWorkedShift(
            report=target, shift_id=item.shift_id,
            actual_duration_hours=item.actual_duration_hours,
            actual_start_at=item.actual_start_at, actual_end_at=item.actual_end_at,
        )
        for item in source.worked_shifts.all()
    ])


@transaction.atomic
def open_correction(*, source_report: DailyReport, user, reason: str, request=None) -> DailyReportCorrectionRequest:
    from projects.models import Project

    reason = (reason or '').strip()
    if len(reason) < 10:
        raise ValidationError({
            'reason': lifecycle_error_detail('reason_required', request=request),
            'code': 'reason_required',
        })

    # Lock the authoritative source row before checking for another open request
    # or replacing the current version.  The view instance may be stale when two
    # users click the correction action at nearly the same time.
    Project.objects.select_for_update().get(pk=source_report.project_id)
    source_report = DailyReport.objects.select_for_update().get(
        pk=source_report.pk,
        project_id=source_report.project_id,
        is_deleted=False,
    )

    lineage_id = source_report.lineage_id or source_report.id
    open_exists = DailyReportCorrectionRequest.objects.filter(
        project_id=source_report.project_id,
        source_report__lineage_id=lineage_id,
        status__in=OPEN_CORRECTION_STATUSES,
        is_deleted=False,
    ).exists()
    if open_exists:
        raise ValidationError({
            'detail': lifecycle_error_detail('correction_already_open', request=request),
        })

    if source_report.status != ReportStatus.APPROVED or not source_report.is_current:
        raise ValidationError({'detail': lifecycle_error_detail(
            'report_not_locked', request=request,
        )})

    result = DailyReport(
        project_id=source_report.project_id,
        report_date=source_report.report_date,
        shift=source_report.shift,
        work_front=source_report.work_front,
        location_notes=source_report.location_notes,
        weather_condition=source_report.weather_condition,
        temp_max=source_report.temp_max,
        temp_min=source_report.temp_min,
        site_status=source_report.site_status,
        inactivity_reason=source_report.inactivity_reason,
        weather_impact_notes=source_report.weather_impact_notes,
        general_notes=source_report.general_notes,
        is_auto_summary=source_report.is_auto_summary,
        is_synthetic_reference=source_report.is_synthetic_reference,
        contract_version=source_report.contract_version,
        presentation_profile_code=source_report.presentation_profile_code,
        management_opinion=source_report.management_opinion,
        weather_override=source_report.weather_override,
        site_status_override=source_report.site_status_override,
        reporting_configuration=source_report.reporting_configuration,
        aggregation_fingerprint=source_report.aggregation_fingerprint,
        aggregation_input_fingerprints=source_report.aggregation_input_fingerprints,
        aggregated_at=source_report.aggregated_at,
        prepared_by=user,
        status=ReportStatus.DRAFT,
        lineage_id=lineage_id,
        version_number=source_report.version_number + 1,
        supersedes=source_report,
        is_current=True,
        created_by=user,
        updated_by=user,
    )
    source_report.is_current = False
    source_report.updated_by = user
    source_report.save(update_fields=['is_current', 'updated_by', 'updated_at'])
    result.save()
    _clone_children(source_report, result)

    correction = DailyReportCorrectionRequest.objects.create(
        project_id=source_report.project_id,
        source_report=source_report,
        result_report=result,
        reason=reason,
        status=CorrectionRequestStatus.SUBMITTED,
        requested_by=user,
        requested_at=timezone.now(),
        created_by=user,
        updated_by=user,
    )
    project_id = source_report.project_id
    transaction.on_commit(lambda: invalidate_activity_log_cache(project_id))
    return correction


@transaction.atomic
def cancel_correction(*, correction: DailyReportCorrectionRequest, user, request=None) -> DailyReportCorrectionRequest:
    from projects.models import Project

    Project.objects.select_for_update().get(pk=correction.project_id)
    correction = DailyReportCorrectionRequest.objects.select_for_update().get(
        pk=correction.pk,
        is_deleted=False,
    )
    if correction.status not in OPEN_CORRECTION_STATUSES:
        raise ValidationError({
            'detail': lifecycle_error_detail('correction_not_open', request=request),
        })

    result = (
        DailyReport.objects.select_for_update().filter(pk=correction.result_report_id).first()
        if correction.result_report_id else None
    )
    source = DailyReport.objects.select_for_update().get(pk=correction.source_report_id)
    if (
        result is None
        or result.status != ReportStatus.DRAFT
        or not result.is_current
        or result.version_number <= 1
        or result.project_id != source.project_id
        or (source.lineage_id and result.lineage_id != source.lineage_id)
        or result.supersedes_id != source.id
        or result.version_number != source.version_number + 1
    ):
        raise ValidationError({
            'detail': lifecycle_error_detail('result_not_cancellable', request=request),
        })
    if source.status != ReportStatus.APPROVED or source.is_current:
        raise ValidationError({
            'detail': lifecycle_error_detail('source_not_restorable', request=request),
        })

    if result is not None:
        result.is_current = False
        result.updated_by = user
        result.save(update_fields=['is_current', 'updated_by', 'updated_at'])
        result.soft_delete(user=user)

    source.is_current = True
    source.updated_by = user
    source.save(update_fields=['is_current', 'updated_by', 'updated_at'])

    if result is not None:
        from sub_reports.models import DisciplineSubReport
        DisciplineSubReport.objects.filter(
            project_id=source.project_id,
            linked_daily_report_id=result.id,
        ).update(linked_daily_report=source)

    project_id = source.project_id
    transaction.on_commit(lambda: invalidate_activity_log_cache(project_id))

    correction.status = CorrectionRequestStatus.CANCELLED
    correction.decided_by = user
    correction.decided_at = timezone.now()
    correction.updated_by = user
    correction.save(
        update_fields=['status', 'decided_by', 'decided_at', 'updated_by', 'updated_at'],
    )
    return correction


def publish_correction_source_links(report: DailyReport) -> None:
    from sub_reports.models import DisciplineSubReport

    contributors = report.derived_sources.filter(
        derived_kind='unit_report', source_report_id__isnull=False,
    ).values('source_report_id')
    sources = DisciplineSubReport.objects.filter(project_id=report.project_id)
    sources.filter(pk__in=contributors).update(linked_daily_report=report)
    sources.filter(linked_daily_report_id=report.supersedes_id).exclude(
        pk__in=contributors,
    ).update(linked_daily_report=None)


def mark_correction_approved_for_report(report: DailyReport, user) -> None:
    """When a correction result report is approved, close its correction request."""
    qs = DailyReportCorrectionRequest.objects.filter(
        result_report=report,
        status__in=OPEN_CORRECTION_STATUSES,
        is_deleted=False,
    )
    now = timezone.now()
    for correction in qs:
        correction.status = CorrectionRequestStatus.APPROVED
        correction.decided_by = user
        correction.decided_at = now
        correction.updated_by = user
        correction.save(
            update_fields=['status', 'decided_by', 'decided_at', 'updated_by', 'updated_at'],
        )


def list_versions(report: DailyReport):
    lineage_id = report.lineage_id or report.id
    return DailyReport.objects.filter(
        project_id=report.project_id,
        lineage_id=lineage_id,
        is_deleted=False,
    ).select_related('created_by', 'updated_by').prefetch_related(
        'correction_requests_as_result',
    ).order_by('version_number')


def official_approved_reports(project_id):
    """Select the published report per lineage, including a pending correction's predecessor."""
    pending = DailyReportCorrectionRequest.objects.filter(
        project_id=project_id,
        source_report_id=OuterRef('pk'),
        status__in=OPEN_CORRECTION_STATUSES,
        is_deleted=False,
        result_report__project_id=project_id,
        result_report__is_current=True,
        result_report__is_deleted=False,
    ).exclude(result_report__status=ReportStatus.APPROVED)
    return DailyReport.objects.filter(
        Q(is_current=True) | Exists(pending),
        project_id=project_id, status=ReportStatus.APPROVED, is_deleted=False,
    )


def official_version(report: DailyReport) -> DailyReport:
    """Return the last approved version while a correction successor is unapproved.

    The correction draft (drafting, rejected, submitted, or under review) never
    replaces the approved report as the official one; approval publishes it.
    """
    if (
        report.status != ReportStatus.APPROVED
        and report.supersedes_id
        and DailyReportCorrectionRequest.objects.filter(
            result_report_id=report.pk, status__in=OPEN_CORRECTION_STATUSES, is_deleted=False,
        ).exists()
    ):
        source = DailyReport.objects.filter(
            pk=report.supersedes_id, status=ReportStatus.APPROVED, is_deleted=False,
        ).first()
        if source is not None:
            return source
    return report


def is_open_correction_result(report: DailyReport) -> bool:
    return bool(report.supersedes_id) and DailyReportCorrectionRequest.objects.filter(
        result_report_id=report.pk, status__in=OPEN_CORRECTION_STATUSES, is_deleted=False,
    ).exists()
