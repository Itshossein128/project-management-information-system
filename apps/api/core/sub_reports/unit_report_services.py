"""Unit daily report workflow services (feature 032, US1/US2/US4).

Canonical unit-report open/create/edit/submit/approve/reject/correct/delete with
deterministic current-version resolution, append-only status events, and SoD.
All transition checks reload and lock the current version before validating
state (data-model State Transitions).
"""
from __future__ import annotations

import uuid
from datetime import date

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError

from common.reporting_units import SpecialtyUnit, is_canonical_unit
from field_reports.services.daily_report_aggregation import rebuild_daily_report_summary
from inventory.models import DepartmentActivityRecord
from permissions.report_approval import is_unit_report_self_approval_violation
from sub_reports.models import (
    DisciplineSubReport,
    DisciplineSubReportActivity,
    DisciplineSubReportConcrete,
    DisciplineSubReportGeneralActivity,
    DisciplineSubReportLabor,
    DisciplineSubReportMaterial,
    DisciplineSubReportNote,
    SubReportStatus,
    UnitReportEventType,
    UnitReportStatusEvent,
)

# Canonical unit -> legacy discipline value kept only as internal compatibility
# evidence during the migration window. Never exposed as a product unit.
UNIT_TO_LEGACY_DISCIPLINE = {
    SpecialtyUnit.BUILDINGS: 'civil',
    SpecialtyUnit.ELECTRICAL: 'electrical',
    SpecialtyUnit.MECHANICAL: 'mechanical',
    SpecialtyUnit.MACHINERY: 'mechanical',
    SpecialtyUnit.WAREHOUSE: 'mechanical',
    SpecialtyUnit.SECURITY: 'civil',
}

EDITABLE_STATUSES = {SubReportStatus.DRAFT, SubReportStatus.REJECTED}
ELIGIBLE_STATUSES = {SubReportStatus.SUBMITTED, SubReportStatus.APPROVED}


class UnitReportError(ValidationError):
    """ValidationError carrying a stable machine-readable code."""

    def __init__(self, detail: str, code: str):
        self.default_code = code
        super().__init__({'detail': detail, 'code': code}, code=code)


class UnitReportNotFound(NotFound):
    """Non-disclosing not-found for scoped unit-report lookups."""

    default_code = 'unit_report_not_found'

    def __init__(self, detail: str = 'گزارش واحد یافت نشد', code: str = 'unit_report_not_found'):
        self.default_code = code
        super().__init__({'detail': detail, 'code': code}, code=code)


def _record_event(report, event_type, actor, from_status='', to_status=None, reason=''):
    from workflow.services.attribution import actor_position_at_action

    return UnitReportStatusEvent.objects.create(
        report_version=report,
        from_status=from_status,
        to_status=to_status if to_status is not None else report.status,
        actor=actor,
        actor_name=actor.get_full_name() if actor else None,
        actor_position=actor_position_at_action(report.project_id, actor),
        occurred_at=timezone.now(),
        reason=reason or '',
        event_type=event_type,
    )


def current_report_queryset(project_id, unit: str, report_date: date):
    return DisciplineSubReport.objects.filter(
        project_id=project_id,
        unit=unit,
        report_date=report_date,
        is_current=True,
        is_deleted=False,
    )


@transaction.atomic
def open_unit_report(*, project, unit: str, report_date: date, user, sub_discipline: str = ''):
    """Idempotently return the current report or create its first draft.

    Concurrent opens resolve to one current draft: the uniqueness constraint on
    (project, report_date, unit) where is_current=true guarantees a single row,
    and the loser of the race receives the existing report.
    """
    if not is_canonical_unit(unit):
        raise UnitReportError('واحد تخصصی نامعتبر است', 'invalid_specialty_unit')

    existing = (
        current_report_queryset(project.id, unit, report_date)
        .select_for_update()
        .first()
    )
    if existing is not None:
        return existing, False

    try:
        with transaction.atomic():
            report = DisciplineSubReport.objects.create(
                project=project,
                report_date=report_date,
                unit=unit,
                discipline=UNIT_TO_LEGACY_DISCIPLINE[unit],
                sub_discipline=sub_discipline or '',
                legacy_discipline='',
                lineage_id=uuid.uuid4(),
                version_number=1,
                is_current=True,
                status=SubReportStatus.DRAFT,
                created_by=user,
                updated_by=user,
            )
            _record_event(
                report, UnitReportEventType.CREATED, user,
                from_status='', to_status=SubReportStatus.DRAFT,
            )
            return report, True
    except IntegrityError:
        existing = (
            current_report_queryset(project.id, unit, report_date)
            .first()
        )
        if existing is not None:
            return existing, False
        raise


def get_scoped_report(*, project_id, unit: str, report_id, include_deleted=True):
    """Resolve a report version scoped to the URL project/unit (non-disclosing)."""
    reports = DisciplineSubReport.all_objects if include_deleted else DisciplineSubReport.objects
    try:
        return (
            reports
            .filter(project_id=project_id, unit=unit, id=report_id)
            .select_related('project')
            .get()
        )
    except DisciplineSubReport.DoesNotExist:
        raise UnitReportNotFound('گزارش واحد یافت نشد', 'unit_report_not_found')


def lock_current_version(report):
    """Reload and lock the current version of the report's lineage."""
    try:
        return (
            DisciplineSubReport.objects
            .select_for_update()
            .filter(
                project_id=report.project_id,
                unit=report.unit,
                report_date=report.report_date,
                is_current=True,
                is_deleted=False,
            )
            .get()
        )
    except DisciplineSubReport.DoesNotExist:
        raise UnitReportError('این نسخه جاری نیست', 'unit_report_not_current')


def assert_editable(report, user, *, unit=None):
    """Submitted/approved content is immutable; only current versions mutate."""
    if not report.is_current:
        raise UnitReportError('این نسخه قابل ویرایش نیست', 'unit_report_not_current')
    if report.is_deleted:
        raise UnitReportError('این نسخه حذف شده است', 'unit_report_not_editable')
    if report.status not in EDITABLE_STATUSES:
        raise UnitReportError(
            'فقط گزارش‌های پیش‌نویس یا ردشده قابل ویرایش هستند', 'unit_report_not_editable',
        )
    if unit is not None and report.unit != unit:
        raise UnitReportNotFound('گزارش واحد یافت نشد', 'unit_report_not_found')


def _check_mutation_permission(report, user, codename, enabled):
    if enabled:
        from permissions.project import active_member_has_unit_permission, member_has_codename

        if codename == 'edit_reports':
            allowed = active_member_has_unit_permission(user, report.project_id, report.unit, mode='edit')
        elif codename == 'view_reports':
            allowed = active_member_has_unit_permission(user, report.project_id, report.unit, mode='view')
        else:
            allowed = member_has_codename(user, report.project_id, codename)
        if not allowed:
            raise PermissionDenied('Current project permission is required')


def _lock_project_for_rebuild(report):
    """Match aggregation's project-before-unit lock order within a transaction."""
    from projects.models import Project
    Project.objects.select_for_update().get(pk=report.project_id)


def lock_editable_report(report, user, *, unit=None, enforce_permission=False):
    """Lock and revalidate the precise report version in the caller's transaction."""
    _lock_project_for_rebuild(report)
    locked = lock_current_version(report)
    if locked.id != report.id:
        raise UnitReportError('این نسخه جاری نیست', 'unit_report_not_current')
    assert_editable(locked, user, unit=unit)
    _check_mutation_permission(locked, user, 'edit_reports', enforce_permission)
    return locked


@transaction.atomic
def update_unit_report(
    report,
    *,
    user,
    unit=None,
    validated_fields: dict,
    nested_data: dict | None = None,
    enforce_permission: bool = False,
):
    locked = lock_editable_report(report, user, unit=unit, enforce_permission=enforce_permission)
    for field, value in validated_fields.items():
        setattr(locked, field, value)
    locked.updated_by = user
    locked.save()
    if nested_data:
        from sub_reports.serializers import (
            match_existing_activity_row,
            validate_and_apply_execution_location,
        )

        managers = {
            'activities': (locked.activities, DisciplineSubReportActivity),
            'labor_entries': (locked.labor_entries, DisciplineSubReportLabor),
            'material_entries': (locked.material_entries, DisciplineSubReportMaterial),
            'concrete_entries': (locked.concrete_entries, DisciplineSubReportConcrete),
            'general_activities': (locked.general_activities, DisciplineSubReportGeneralActivity),
            'notes': (locked.notes, DisciplineSubReportNote),
        }
        for key, rows in nested_data.items():
            if rows is None or key not in managers:
                continue
            manager, model = managers[key]
            if key == 'activities':
                existing_rows = list(
                    manager.filter(is_deleted=False)
                    .select_related('execution_location_ref')
                    .order_by('row_number', 'id')
                )
                claimed_ids: set = set()
                prepared_rows = []
                for row in rows:
                    row_copy = dict(row)
                    matched = match_existing_activity_row(
                        row_copy,
                        existing_rows=existing_rows,
                        claimed_row_ids=claimed_ids,
                    )
                    validate_and_apply_execution_location(
                        row_copy,
                        report=locked,
                        instance=None,
                        matched_existing_row=matched,
                    )
                    if matched is not None:
                        if row_copy.get('shift_hours') is None:
                            row_copy['shift_hours'] = matched.shift_hours
                        if 'location_detail' not in row_copy:
                            row_copy['location_detail'] = matched.location_detail
                    row_copy.pop('id', None)
                    prepared_rows.append(row_copy)
                rows = prepared_rows
            manager.filter(is_deleted=False).update(is_deleted=True, sync_revision=uuid.uuid4())
            for row in rows:
                model.objects.create(sub_report=locked, **row)
    return locked


@transaction.atomic
def submit_unit_report(report, *, user, unit=None, enforce_permission=False):
    _lock_project_for_rebuild(report)
    locked = lock_current_version(report)
    _check_mutation_permission(locked, user, 'edit_reports', enforce_permission)
    if not locked.is_current or report.id != locked.id:
        raise UnitReportError('این نسخه جاری نیست', 'unit_report_not_current')
    if unit is not None and (locked.unit != unit or report.unit != unit):
        raise UnitReportNotFound('گزارش واحد یافت نشد', 'unit_report_not_found')
    if locked.status not in EDITABLE_STATUSES:
        raise UnitReportError(
            'فقط گزارش‌های پیش‌نویس یا ردشده قابل ارسال هستند', 'invalid_unit_report_transition',
        )
    active_rows_count = (
        locked.activities.filter(is_deleted=False).count()
        + locked.labor_entries.filter(is_deleted=False).count()
        + locked.material_entries.filter(is_deleted=False).count()
        + locked.concrete_entries.filter(is_deleted=False).count()
        + locked.machinery_rows.filter(is_deleted=False).count()
        + locked.general_activities.filter(is_deleted=False).count()
    )
    if active_rows_count == 0:
        raise UnitReportError(
            'امکان ارسال گزارش خالی وجود ندارد؛ حداقل یک ردیف فعالیت یا کارکرد وارد نمایید',
            'cannot_submit_empty_sub_report',
        )
    from sub_reports.services.qc_linkage import link_declared_concrete_sampling
    from field_reports.services.hse_incident_notifications import (
        ensure_hse_notifications_for_report,
    )
    from sub_reports.services.section_validation import SectionContractError

    try:
        link_declared_concrete_sampling(locked, user)
    except SectionContractError as exc:
        raise UnitReportError(str(exc), exc.codes[0] if exc.codes else 'section_contract_violation')
    ensure_hse_notifications_for_report(locked, user)
    from_status = locked.status
    locked.status = SubReportStatus.SUBMITTED
    locked.submitted_by = user
    locked.submitted_at = timezone.now()
    locked.updated_by = user
    locked.save()
    _record_event(
        locked, UnitReportEventType.SUBMITTED, user,
        from_status=from_status, to_status=SubReportStatus.SUBMITTED,
    )
    _trigger_rebuild(locked, user)
    return locked


@transaction.atomic
def approve_unit_report(report, *, user, unit=None, sod_checker=None, enforce_permission=False):
    _lock_project_for_rebuild(report)
    locked = lock_current_version(report)
    _check_mutation_permission(locked, user, 'approve_reports', enforce_permission)
    if not locked.is_current or report.id != locked.id:
        raise UnitReportError('این نسخه جاری نیست', 'unit_report_not_current')
    if unit is not None and (locked.unit != unit or report.unit != unit):
        raise UnitReportNotFound('گزارش واحد یافت نشد', 'unit_report_not_found')
    if locked.status != SubReportStatus.SUBMITTED:
        raise UnitReportError(
            'فقط گزارش‌های ارائه‌شده قابل تأیید هستند', 'invalid_unit_report_transition',
        )
    # T028: Enforce Segregation of Duties (SoD) in the service path.
    # Preparer or submitter cannot approve the same report, except an active
    # project_manager on the project with effective approve_reports. Superuser
    # status is NOT a break-glass exception (Constitution I, FR-021).
    if is_unit_report_self_approval_violation(locked, user):
        raise UnitReportError('تفکیک وظایف: تهیه‌کننده یا ارسال‌کننده نمی‌تواند گزارش را تأیید کند', 'sod_self_approve')
    if sod_checker is not None:
        violation = sod_checker(locked, user)
        if violation:
            raise UnitReportError(violation, 'sod_self_approve')
    # CR-040-01: Synchronously validate measurement method approval, unit/method
    # compatibility, and the 100% cumulative ceiling under transaction lock
    # before transitioning the unit report to APPROVED.
    from schedule.services.report_measurement_gate import (
        build_approval_rejection_detail,
        evaluate_unit_report_measurement_readiness,
    )

    _, measurement_blockers = evaluate_unit_report_measurement_readiness(locked)
    if measurement_blockers:
        code, detail = build_approval_rejection_detail(measurement_blockers)
        err = ValidationError(detail, code=code)
        err.default_code = code
        raise err
    from_status = locked.status
    locked.status = SubReportStatus.APPROVED
    locked.approved_by = user
    locked.approved_at = timezone.now()
    locked.updated_by = user
    locked.save()
    from sub_reports.services.labor_ledger import rollup_subcontractor_labor
    rollup_subcontractor_labor(locked, user)
    _record_event(
        locked, UnitReportEventType.APPROVED, user,
        from_status=from_status, to_status=SubReportStatus.APPROVED,
    )
    _trigger_rebuild(locked, user)
    return locked


@transaction.atomic
def reject_unit_report(report, *, user, rejection_reason, unit=None, enforce_permission=False):
    _lock_project_for_rebuild(report)
    locked = lock_current_version(report)
    _check_mutation_permission(locked, user, 'approve_reports', enforce_permission)
    if not locked.is_current or report.id != locked.id:
        raise UnitReportError('این نسخه جاری نیست', 'unit_report_not_current')
    if unit is not None and (locked.unit != unit or report.unit != unit):
        raise UnitReportNotFound('گزارش واحد یافت نشد', 'unit_report_not_found')
    if locked.status != SubReportStatus.SUBMITTED:
        raise UnitReportError(
            'فقط گزارش‌های ارائه‌شده قابل رد هستند', 'invalid_unit_report_transition',
        )
    reason = (rejection_reason or '').strip()
    if not reason:
        raise UnitReportError('دلیل رد الزامی است', 'rejection_reason_required')
    from_status = locked.status
    locked.status = SubReportStatus.REJECTED
    locked.rejection_reason = reason
    locked.rejected_by = user
    locked.rejected_at = timezone.now()
    locked.updated_by = user
    locked.save()
    _record_event(
        locked, UnitReportEventType.REJECTED, user,
        from_status=from_status, to_status=SubReportStatus.REJECTED, reason=reason,
    )
    _trigger_rebuild(locked, user)
    return locked


@transaction.atomic
def correct_unit_report(report, *, user, unit=None, enforce_permission=False, cloned_rows=None):
    """Explicit correction action (feature 032, US4, T048).

    Requires approved status and is_current=True.
    Clones report-owned content into a new version:
      - monotonic version_number incremented within lineage
      - same lineage_id
      - supersedes=report
      - is_current=True
      - status='draft'
    Sets old version is_current=False.
    Creates UnitReportStatusEvent with event_type='corrected'.
    Triggers summary rebuild so obsolete contributions are removed.
    """
    _lock_project_for_rebuild(report)
    locked = lock_current_version(report)
    _check_mutation_permission(locked, user, 'edit_reports', enforce_permission)
    if not locked.is_current or report.id != locked.id:
        raise UnitReportError('این نسخه جاری نیست', 'unit_report_not_current')
    if unit is not None and (locked.unit != unit or report.unit != unit):
        raise UnitReportNotFound('گزارش واحد یافت نشد', 'unit_report_not_found')
    if locked.status != SubReportStatus.APPROVED:
        raise UnitReportError(
            'فقط گزارش‌های تأییدشده قابل اصلاح هستند', 'invalid_unit_report_transition',
        )

    # 1. Old version is no longer current (remains read-only approved history)
    locked.is_current = False
    locked.updated_by = user
    locked.save(update_fields=['is_current', 'updated_by', 'updated_at'])

    # 2. Create new current draft version
    new_report = DisciplineSubReport.objects.create(
        project=locked.project,
        report_date=locked.report_date,
        unit=locked.unit,
        sub_discipline=locked.sub_discipline,
        general_notes=locked.general_notes,
        discipline=locked.discipline,
        legacy_discipline=locked.legacy_discipline,
        lineage_id=locked.lineage_id,
        version_number=locked.version_number + 1,
        supersedes=locked,
        is_current=True,
        status=SubReportStatus.DRAFT,
        weather_condition=locked.weather_condition,
        site_status=locked.site_status,
        form_code=locked.form_code,
        revision_number=locked.revision_number,
        created_by=user,
        updated_by=user,
    )

    # Report-owned rows retain their values and references, with new identities and revisions.
    for section in (
        'activities', 'labor_entries', 'machinery_rows', 'material_entries', 'concrete_entries',
        'general_activities', 'notes', 'issues', 'visits', 'hse_incidents',
    ):
        for original in getattr(locked, section).filter(is_deleted=False):
            fields = {
                field.attname: getattr(original, field.attname)
                for field in original._meta.concrete_fields
                if not field.primary_key and field.name not in {'sub_report', 'sync_revision'}
            }
            cloned = original.__class__.objects.create(sub_report=new_report, **fields)
            if cloned_rows is not None:
                cloned_rows[str(original.pk)] = {"id": str(cloned.pk), "revision": str(cloned.sync_revision)}

    for dar in locked.activity_records.all().order_by('id'):
        DepartmentActivityRecord.objects.create(
            project=dar.project,
            department=dar.department,
            date=dar.date,
            location=dar.location,
            activity_description=dar.activity_description,
            contractor=dar.contractor,
            contractor_ref=dar.contractor_ref,
            unit=dar.unit,
            description=dar.description,
            material_type=dar.material_type,
            quantity_in=dar.quantity_in,
            quantity_out=dar.quantity_out,
            consumption_location=dar.consumption_location,
            supplier=dar.supplier,
            unit_report=new_report,
        )

    # 4. Status event
    _record_event(
        new_report, UnitReportEventType.CORRECTED, user,
        from_status=SubReportStatus.APPROVED, to_status=SubReportStatus.DRAFT,
    )

    # 5. Trigger summary rebuild (v1 no longer contributes; v2 is draft)
    _trigger_rebuild(locked, user)

    return new_report


@transaction.atomic
def soft_delete_unit_report(report, *, user, unit=None, enforce_permission=False):
    _lock_project_for_rebuild(report)
    locked = lock_current_version(report)
    _check_mutation_permission(locked, user, 'edit_reports', enforce_permission)
    if not locked.is_current or report.id != locked.id:
        raise UnitReportError('این نسخه جاری نیست', 'unit_report_not_current')
    if unit is not None and (locked.unit != unit or report.unit != unit):
        raise UnitReportNotFound('گزارش واحد یافت نشد', 'unit_report_not_found')
    if locked.status not in EDITABLE_STATUSES:
        raise UnitReportError(
            'فقط گزارش‌های پیش‌نویس یا ردشده قابل حذف هستند', 'unit_report_not_editable',
        )
    from_status = locked.status
    locked.is_deleted = True
    locked.deleted_at = timezone.now()
    # A deleted current row must be made non-current so a new current row may
    # be created for the same project/date/unit key.
    locked.is_current = False
    locked.updated_by = user
    locked.save()
    _record_event(
        locked, UnitReportEventType.DELETED, user,
        from_status=from_status, to_status=from_status,
    )
    _trigger_rebuild(locked, user)
    return locked


def _trigger_rebuild(report, user=None):
    rebuild_daily_report_summary(report.project_id, report.report_date, user=user)
