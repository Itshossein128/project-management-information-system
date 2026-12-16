"""Business logic for the daily-report workflow and offline sync-batch."""
import logging

from django.db import transaction
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from common.jalali import parse_jalali_or_gregorian
from field_reports.models import DailyReport, ReportStatus

logger = logging.getLogger(__name__)

CHILD_SERIALIZER_MAP = {
    'activities': 'DailyReportActivitySerializer',
    'labor': 'DailyReportLaborSerializer',
    'equipment': 'DailyReportEquipmentSerializer',
    'materials': 'DailyReportMaterialSerializer',
    'concrete_logs': 'DailyReportConcreteLogSerializer',
    'labor_camp': 'DailyReportLaborCampSerializer',
    'incidents': 'DailyReportIncidentSerializer',
}


# ---------------------------------------------------------------------------
# Workflow transitions
# ---------------------------------------------------------------------------


def _capture_action_attribution(report, action, user):
    from workflow.services.attribution import actor_position_at_action

    report.export_action_attribution = {
        **(report.export_action_attribution or {}),
        action: {'actor_name': user.get_full_name(), 'position': actor_position_at_action(report.project_id, user)},
    }


def submit_report(report: DailyReport, user) -> DailyReport:
    report.status = ReportStatus.SUBMITTED
    report.submitted_by = user
    report.submitted_at = timezone.now()
    _capture_action_attribution(report, 'submitted', user)
    report.rejection_reason = ''
    report.updated_by = user
    report.save(
        update_fields=[
            'status',
            'submitted_by',
            'submitted_at',
            'export_action_attribution',
            'rejection_reason',
            'updated_by',
            'updated_at',
        ],
    )
    _notify_submitted(report, actor=user)
    return report


def review_report(report: DailyReport, user, notes: str = '') -> DailyReport:
    report.status = ReportStatus.UNDER_REVIEW
    report.reviewed_by = user
    report.reviewed_at = timezone.now()
    _capture_action_attribution(report, 'reviewed', user)
    report.updated_by = user
    update_fields = ['status', 'reviewed_by', 'reviewed_at', 'updated_by', 'updated_at', 'export_action_attribution']
    if notes:
        # Persist reviewer notes on the report header until a dedicated field exists.
        suffix = f'\n[بررسی] {notes.strip()}'
        report.general_notes = (report.general_notes or '') + suffix
        update_fields.append('general_notes')
    report.save(update_fields=update_fields)
    return report


@transaction.atomic
def approve_report(report: DailyReport, user, *, request=None) -> DailyReport:
    from field_reports.services.activity_log import invalidate_activity_log_cache
    from field_reports.services.correction_service import (
        is_open_correction_result,
        mark_correction_approved_for_report,
        publish_correction_source_links,
    )
    from field_reports.services.daily_report_aggregation import (
        compute_aggregation_fingerprints,
        contributing_sub_reports,
    )
    from field_reports.services.lifecycle_errors import lifecycle_error_detail
    from field_reports.services.material_reconciliation import reconcile_report_materials
    from field_reports.services.weather_forecast import capture_report_weather

    # Saving triggers alert publication after commit. Refresh the activity log
    # first so broker latency cannot keep the committed version out of the log.
    project_id = report.project_id
    transaction.on_commit(lambda: invalidate_activity_log_cache(project_id))
    from projects.models import Project
    from schedule.services.report_measurement_gate import (
        build_approval_rejection_detail,
        evaluate_daily_report_measurement_readiness,
    )

    # Always serialize project-level approvals under transaction lock so concurrent
    # approvals cannot race past the 100% progress ceiling or approve stale rows.
    Project.objects.select_for_update().get(pk=project_id)
    report = DailyReport.objects.select_for_update().get(pk=report.pk, project_id=project_id)

    is_correction = is_open_correction_result(report)
    if is_correction and report.is_auto_summary:
        saved_units = (report.aggregation_input_fingerprints or {}).get('units')
        current_units = None
        if saved_units:
            eligible_reports = list(
                contributing_sub_reports(project_id, report.report_date).select_for_update()
            )
            _, current_inputs = compute_aggregation_fingerprints(
                report.reporting_configuration_id, eligible_reports, preloaded_warehouse_txs=(),
            )
            current_units = current_inputs['units']
        if not saved_units or saved_units != current_units:
            raise ValidationError({
                'detail': lifecycle_error_detail('correction_sources_stale', request=request),
                'code': 'correction_sources_stale',
            })

    # CR-040-01: Synchronously validate every activity row (including rows
    # aggregated from submitted unit reports) before setting DailyReport.APPROVED.
    _, measurement_blockers = evaluate_daily_report_measurement_readiness(report)
    if measurement_blockers:
        code, detail = build_approval_rejection_detail(measurement_blockers)
        err = ValidationError(detail, code=code)
        err.default_code = code
        raise err

    if report.is_auto_summary or is_correction:
        reconcile_report_materials(report, persist=True, force_persist=True)
    if is_correction:
        publish_correction_source_links(report)
    report.export_weather_snapshot = capture_report_weather(report, cache_only=True)
    report.status = ReportStatus.APPROVED
    report.approved_by = user
    report.approved_at = timezone.now()
    _capture_action_attribution(report, 'approved', user)
    report.is_current = True
    report.updated_by = user
    report.save(
        update_fields=[
            'status', 'approved_by', 'approved_at', 'is_current', 'updated_by', 'updated_at',
            'export_weather_snapshot',
            'export_action_attribution',
        ],
    )

    mark_correction_approved_for_report(report, user)
    # A worker on another connection can only see the approved status after commit.
    transaction.on_commit(lambda: _enqueue_progress_recalc(report))
    transaction.on_commit(lambda: _publish_approved(report))
    _notify_approved(report)
    return report


def reject_report(report: DailyReport, user, reason: str) -> DailyReport:
    report.status = ReportStatus.REJECTED
    report.rejection_reason = reason
    report.reviewed_by = user
    report.reviewed_at = timezone.now()
    _capture_action_attribution(report, 'reviewed', user)
    report.updated_by = user
    report.save(
        update_fields=[
            'status', 'rejection_reason', 'reviewed_by', 'reviewed_at', 'updated_by', 'updated_at',
            'export_action_attribution',
        ],
    )
    from field_reports.services.activity_log import invalidate_activity_log_cache
    transaction.on_commit(lambda: invalidate_activity_log_cache(report.project_id))
    _notify_rejected(report)
    return report


# ---------------------------------------------------------------------------
# Offline sync-batch
# ---------------------------------------------------------------------------


def _child_serializers():
    from field_reports import serializers as s

    return {key: getattr(s, name) for key, name in CHILD_SERIALIZER_MAP.items()}


MERGEABLE_STATUSES = {ReportStatus.DRAFT, ReportStatus.REJECTED}

HEADER_COMPARE_FIELDS = (
    'report_date',
    'shift',
    'work_front',
    'location_notes',
    'weather_condition',
    'temp_min',
    'temp_max',
    'site_status',
    'inactivity_reason',
    'weather_impact_notes',
    'general_notes',
)

CHILD_RELATED_NAMES = {
    'activities': 'activities',
    'labor': 'labor_entries',
    'equipment': 'equipment_entries',
    'materials': 'material_entries',
    'concrete_logs': 'concrete_logs',
    'labor_camp': 'labor_camp_entries',
    'incidents': 'incidents',
}


def _report_conflict_snapshot(report: DailyReport, *, request=None) -> dict:
    from field_reports.serializers import DailyReportDetailSerializer

    return DailyReportDetailSerializer(report, context={'request': request}).data


def _diff_conflict_fields(snapshot: dict, payload: dict) -> list[str]:
    fields: list[str] = []
    for key in HEADER_COMPARE_FIELDS:
        if key not in payload:
            continue
        client_val = payload.get(key)
        server_val = snapshot.get(key)
        if client_val is None and server_val in (None, ''):
            continue
        if key == 'report_date':
            try:
                client_date = parse_jalali_or_gregorian(client_val) if client_val else None
                server_date = parse_jalali_or_gregorian(server_val) if server_val else None
            except (ValueError, TypeError):
                client_date = client_val
                server_date = server_val
            if client_date != server_date:
                fields.append(key)
            continue
        if str(client_val) != str(server_val):
            fields.append(key)
    return fields


def _conflict_result(local_id, report: DailyReport, payload: dict, reason: str, *, request=None) -> dict:
    from field_reports.services.sync_conflict_service import log_sync_conflict

    log_sync_conflict(report.project_id, local_id, report.id, reason)
    snapshot = _report_conflict_snapshot(report, request=request)
    return {
        'local_id': local_id,
        'status': 'conflict',
        'server_id': str(report.id),
        'conflict_reason': reason,
        'server_payload': snapshot,
        'conflict_fields': _diff_conflict_fields(snapshot, payload),
        'child_errors': [],
    }


def _apply_header_merge(report: DailyReport, payload: dict, user, local_id) -> list[dict] | None:
    """Apply offline header fields onto a mergeable report. Returns error child_errors or None."""
    from field_reports.serializers import DailyReportHeaderSerializer

    header = DailyReportHeaderSerializer(report, data=payload, partial=True)
    if not header.is_valid():
        return [{'section': 'header', 'errors': header.errors}]

    update_kwargs = {'synced_from_offline': True, 'updated_by': user}
    if local_id and not report.local_id:
        update_kwargs['local_id'] = local_id
    header.save(**update_kwargs)
    return None


def _child_sections_in_payload(payload) -> list[str]:
    return [key for key in CHILD_SERIALIZER_MAP if key in payload]


def _derived_sections_in_payload(payload) -> list[str]:
    """Find attempts to author summary sections, including empty arrays."""
    derived = set(CHILD_SERIALIZER_MAP) | {
        'labor_entries', 'equipment_entries', 'material_entries',
        'labor_camp_entries', 'machinery', 'machinery_rows', 'concrete_entries',
        'general_activities', 'issues', 'visits', 'hse_incidents', 'provenance',
        'labor_summary', 'materials_summary', 'attachment_counts', 'aggregation',
    }
    return sorted(derived.intersection(payload))


def _clear_child_sections(report, section_keys: list[str]) -> None:
    for key in section_keys:
        related = getattr(report, CHILD_RELATED_NAMES[key])
        related.all().delete()


def _validate_children(payload, sections: list[str] | None = None) -> list[dict]:
    """Validate nested child rows without writing. Returns structured errors."""
    serializers_map = _child_serializers()
    child_errors = []
    keys = sections if sections is not None else list(CHILD_SERIALIZER_MAP.keys())
    for key in keys:
        serializer_cls = serializers_map[key]
        rows = payload.get(key) or []
        for idx, row in enumerate(rows):
            serializer = serializer_cls(data=row)
            if not serializer.is_valid():
                child_errors.append({'section': key, 'index': idx, 'errors': serializer.errors})
                logger.warning('sync-batch invalid %s row: %s', key, serializer.errors)
    return child_errors


def _save_children(report, payload, sections: list[str] | None = None) -> None:
    """Persist already-validated child rows."""
    serializers_map = _child_serializers()
    keys = sections if sections is not None else list(CHILD_SERIALIZER_MAP.keys())
    for key in keys:
        serializer_cls = serializers_map[key]
        rows = payload.get(key) or []
        for row in rows:
            serializer = serializer_cls(data=row)
            serializer.is_valid(raise_exception=True)
            serializer.save(report=report)


def _replace_children(report, payload) -> list[dict]:
    """Replace payload child sections atomically: validate fully, then delete+insert.

    Returns child_errors and leaves existing rows untouched when any row is invalid.
    """
    sections = _child_sections_in_payload(payload)
    if not sections:
        return []
    errors = _validate_children(payload, sections=sections)
    if errors:
        return errors
    _clear_child_sections(report, sections)
    _save_children(report, payload, sections=sections)
    return []


def sync_batch(project_id, user, reports: list, request=None) -> dict:
    from field_reports.serializers import DailyReportHeaderSerializer
    from field_reports.services.lifecycle_errors import get_lifecycle_msg
    from field_reports.services.sync_conflict_service import resolve_sync_conflict

    results = []
    counts = {'created': 0, 'merged': 0, 'skipped': 0, 'conflicts': 0, 'errors': 0}
    seen_local_ids: set[str] = set()
    from field_reports.services.derived_lock import report_has_derived_rows

    for item in reports:
        local_id = item.get('local_id')
        if local_id:
            if local_id in seen_local_ids:
                results.append({
                    'local_id': local_id,
                    'status': 'skipped',
                    'server_id': None,
                    'conflict_reason': 'تکراری در همان دسته',
                    'server_payload': None,
                    'conflict_fields': [],
                    'child_errors': [],
                })
                counts['skipped'] += 1
                continue
            seen_local_ids.add(local_id)

        raw_date = item.get('report_date')
        try:
            report_date = parse_jalali_or_gregorian(raw_date) if raw_date else None
        except (ValueError, TypeError):
            report_date = None

        if report_date is None:
            results.append({
                'local_id': local_id,
                'status': 'error',
                'server_id': None,
                'conflict_reason': 'تاریخ نامعتبر',
                'server_payload': None,
                'conflict_fields': [],
                'child_errors': [{'section': 'header', 'errors': {'report_date': ['تاریخ نامعتبر']}}],
            })
            counts['errors'] += 1
            continue

        shift = item.get('shift') or 'full'

        existing = None
        if local_id:
            existing = DailyReport.objects.filter(
                project_id=project_id, local_id=local_id, is_deleted=False,
            ).first()
        if existing is None:
            existing = DailyReport.objects.filter(
                project_id=project_id,
                report_date=report_date,
                shift=shift,
                is_deleted=False,
                is_current=True,
            ).first()
        elif not existing.is_current:
            results.append(_conflict_result(
                local_id, existing, item, 'نسخه گزارش جاری نیست', request=request,
            ))
            counts['conflicts'] += 1
            continue

        if existing and existing.status == ReportStatus.APPROVED:
            results.append(_conflict_result(
                local_id, existing, item,
                'گزارش تأیید شده برای این تاریخ وجود دارد', request=request,
            ))
            counts['conflicts'] += 1
            continue

        if existing and existing.status not in MERGEABLE_STATUSES:
            results.append(_conflict_result(
                local_id, existing, item,
                'گزارش در وضعیت غیرقابل ادغام است', request=request,
            ))
            counts['conflicts'] += 1
            continue

        if (existing is None or report_has_derived_rows(existing)) and _derived_sections_in_payload(item):
            results.append({
                'local_id': local_id,
                'status': 'error',
                'server_id': str(existing.id) if existing else None,
                'conflict_reason': get_lifecycle_msg('derived_readonly', request=request),
                'server_payload': None,
                'conflict_fields': [],
                'child_errors': [
                    {'section': section, 'code': 'derived_readonly'}
                    for section in _derived_sections_in_payload(item)
                ],
            })
            counts['errors'] += 1
            continue

        with transaction.atomic():
            # Aggregation and unit workflow lock project before report. Re-read
            # authorization and the target under that same transaction; the
            # earlier lookup is only a hint and may have raced approval.
            from projects.models import Project
            from permissions.project import member_has_codename
            from rest_framework.exceptions import PermissionDenied

            Project.objects.select_for_update().get(pk=project_id)
            if not member_has_codename(user, project_id, 'edit_reports'):
                raise PermissionDenied('Current project edit permission is required')
            if existing is not None:
                selected_id = existing.pk
                existing = DailyReport.objects.select_for_update().filter(
                    pk=selected_id, project_id=project_id, is_deleted=False,
                ).first()
                if existing is None:
                    results.append({
                        'local_id': local_id, 'status': 'conflict', 'server_id': None,
                        'conflict_reason': 'گزارش هدف دیگر موجود نیست',
                        'server_payload': None, 'conflict_fields': [], 'child_errors': [],
                    })
                    counts['conflicts'] += 1
                    continue
            else:
                existing = DailyReport.objects.select_for_update().filter(
                    project_id=project_id, report_date=report_date, shift=shift,
                    is_deleted=False, is_current=True,
                ).first()
            if existing is not None and (not existing.is_current or existing.status not in MERGEABLE_STATUSES):
                reason = ('نسخه گزارش جاری نیست' if not existing.is_current else
                          'گزارش در وضعیت غیرقابل ادغام است')
                results.append(_conflict_result(local_id, existing, item, reason, request=request))
                counts['conflicts'] += 1
                continue
            if existing is not None and report_has_derived_rows(existing) and _derived_sections_in_payload(item):
                results.append({
                    'local_id': local_id,
                    'status': 'error',
                    'server_id': str(existing.id),
                    'conflict_reason': get_lifecycle_msg('derived_readonly', request=request),
                    'server_payload': None, 'conflict_fields': [],
                    'child_errors': [{'section': section, 'code': 'derived_readonly'}
                                     for section in _derived_sections_in_payload(item)],
                })
                counts['errors'] += 1
                continue
            if existing:
                # Validate children before mutating so a bad replace cannot wipe rows,
                # and so a failed child sync rolls back any header merge in this block.
                sections = _child_sections_in_payload(item)
                if sections:
                    child_errors = _validate_children(item, sections=sections)
                    if child_errors:
                        results.append({
                            'local_id': local_id,
                            'status': 'error',
                            'server_id': str(existing.id),
                            'conflict_reason': 'ردیف‌های وابسته نامعتبر',
                            'server_payload': None,
                            'conflict_fields': [],
                            'child_errors': child_errors,
                        })
                        counts['errors'] += 1
                        continue

                header_errors = _apply_header_merge(existing, item, user, local_id)
                if header_errors is not None:
                    transaction.set_rollback(True)
                    results.append({
                        'local_id': local_id,
                        'status': 'error',
                        'server_id': str(existing.id),
                        'conflict_reason': 'اطلاعات سربرگ نامعتبر',
                        'server_payload': None,
                        'conflict_fields': [],
                        'child_errors': header_errors,
                    })
                    counts['errors'] += 1
                    continue
                existing.refresh_from_db()
                child_errors = _replace_children(existing, item)
                if child_errors:
                    transaction.set_rollback(True)
                    results.append({
                        'local_id': local_id,
                        'status': 'error',
                        'server_id': str(existing.id),
                        'conflict_reason': 'ردیف‌های وابسته نامعتبر',
                        'server_payload': None,
                        'conflict_fields': [],
                        'child_errors': child_errors,
                    })
                    counts['errors'] += 1
                    continue
                results.append({
                    'local_id': local_id,
                    'status': 'merged',
                    'server_id': str(existing.id),
                    'conflict_reason': None,
                    'server_payload': None,
                    'conflict_fields': [],
                    'child_errors': [],
                })
                counts['merged'] += 1
                resolve_sync_conflict(project_id, local_id=local_id, daily_report_id=existing.id)
            else:
                # Auto-summary: ensure-by-date shell instead of blank authored create.
                # Reject payloads that try to author child rows on create (specialty is source).
                from field_reports.services.daily_report_aggregation import (
                    ensure_daily_report_summary,
                )

                sections = _child_sections_in_payload(item)
                if sections:
                    child_errors = _validate_children(item, sections=sections)
                    if not child_errors:
                        child_errors = [
                            {
                                'section': section,
                                'errors': {
                                    'detail': [
                                        'ردیف‌های وابسته فقط از گزارش واحد تخصصی پذیرفته می‌شوند',
                                    ],
                                },
                            }
                            for section in sections
                        ]
                    results.append({
                        'local_id': local_id,
                        'status': 'error',
                        'server_id': None,
                        'conflict_reason': 'ردیف‌های وابسته نامعتبر',
                        'server_payload': None,
                        'conflict_fields': [],
                        'child_errors': child_errors,
                    })
                    counts['errors'] += 1
                    continue

                report = ensure_daily_report_summary(project_id, report_date, user=user)
                report = DailyReport.objects.select_for_update().get(pk=report.pk)
                if not report.is_current or report.status not in MERGEABLE_STATUSES:
                    results.append(_conflict_result(
                        local_id, report, item, 'گزارش در وضعیت غیرقابل ادغام است', request=request,
                    ))
                    counts['conflicts'] += 1
                    continue
                header_errors = _apply_header_merge(report, item, user, local_id)
                if header_errors is not None:
                    transaction.set_rollback(True)
                    results.append({
                        'local_id': local_id,
                        'status': 'error',
                        'server_id': str(report.id),
                        'conflict_reason': 'اطلاعات سربرگ نامعتبر',
                        'server_payload': None,
                        'conflict_fields': [],
                        'child_errors': header_errors,
                    })
                    counts['errors'] += 1
                    continue
                results.append({
                    'local_id': local_id,
                    'status': 'created',
                    'server_id': str(report.id),
                    'conflict_reason': None,
                    'server_payload': None,
                    'conflict_fields': [],
                    'child_errors': [],
                })
                counts['created'] += 1
                resolve_sync_conflict(project_id, local_id=local_id, daily_report_id=report.id)

    return {'results': results, 'summary': counts}


# ---------------------------------------------------------------------------
# Events / notifications (best-effort; safe before infra is up)
# ---------------------------------------------------------------------------


def _publish_approved(report):
    try:
        from events.publisher import EventPublisher

        EventPublisher().publish(
            'daily-report.approved',
            {'report_id': str(report.id), 'report_date': str(report.report_date)},
            project_id=str(report.project_id),
        )
    except Exception:  # noqa: BLE001 - event bus is optional in dev
        logger.warning('Could not publish daily-report.approved for %s', report.id, exc_info=True)


def _enqueue_progress_recalc(report):
    try:
        from field_reports.tasks import recalculate_activity_progress

        recalculate_activity_progress.delay(str(report.id))
    except Exception:  # noqa: BLE001 - broker optional in dev/tests
        logger.warning('Could not enqueue progress recalc for %s', report.id, exc_info=True)


def _report_link(report):
    return f'/projects/{report.project_id}/daily-reports/{report.id}/view'


def _notify_submitted(report, actor):
    from field_reports.tasks import notify_report_event

    notify_report_event(
        event='submitted',
        report_id=str(report.id),
        project_id=str(report.project_id),
    )


def _notify_approved(report):
    from field_reports.tasks import notify_report_event

    notify_report_event(
        event='approved',
        report_id=str(report.id),
        project_id=str(report.project_id),
    )


def _notify_rejected(report):
    from field_reports.tasks import notify_report_event

    notify_report_event(
        event='rejected',
        report_id=str(report.id),
        project_id=str(report.project_id),
    )
