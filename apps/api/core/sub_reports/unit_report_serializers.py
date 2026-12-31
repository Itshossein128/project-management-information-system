"""Serializers for the canonical unit daily report API (feature 032, US1).

Detail/history shapes per contracts/unit-report-api.md. Capabilities are
convenience projections only; every mutation re-evaluates authorization on the
server.
"""
from __future__ import annotations

from rest_framework import serializers

from common.serializers import JalaliDateField
from permissions.project import active_member_has_unit_permission, member_has_codename
from permissions.report_approval import is_unit_report_self_approval_violation
from sub_reports.models import (
    DisciplineSubReport,
    SubReportStatus,
    UnitReportStatusEvent,
)


SUB_DISCIPLINES_BY_UNIT = {
    'mechanical': {'MECHANICAL', 'PLUMBING', 'HVAC'},
    'buildings': {'CIVIL', 'FINISHING'},
}


def validate_sub_discipline_for_unit(value, unit):
    value = (value or '').strip()
    if not value:
        return value
    if value not in SUB_DISCIPLINES_BY_UNIT.get(str(unit), set()):
        raise serializers.ValidationError(
            'زیررشته برای واحد انتخاب‌شده معتبر نیست / Invalid sub-discipline for this canonical unit',
            code='invalid_sub_discipline',
        )
    return value


class UnitActivityOptionCreateSerializer(serializers.Serializer):
    wbs_id = serializers.UUIDField()
    activity_name = serializers.CharField(max_length=200)

    def validate(self, attrs):
        if set(self.initial_data) - set(self.fields):
            raise serializers.ValidationError('فقط گره WBS و عنوان فعالیت قابل ثبت هستند.')
        return attrs


class UnitReportOpenSerializer(serializers.Serializer):
    report_date = JalaliDateField(required=True)
    sub_discipline = serializers.CharField(required=False, allow_blank=True, default='')

    def validate_sub_discipline(self, value):
        return validate_sub_discipline_for_unit(value, self.context.get('unit'))


class UnitReportCurrentQuerySerializer(serializers.Serializer):
    date = JalaliDateField(required=True)


def _user_ref(user):
    if user is None:
        return None
    return {'id': str(user.id), 'display_name': user.get_full_name() or user.username}


class UnitReportRejectSerializer(serializers.Serializer):
    rejection_reason = serializers.CharField(
        required=False,
        allow_blank=True,
        allow_null=True,
        default='',
    )

    def validate(self, attrs):
        reason = (attrs.get('rejection_reason') or '').strip()
        if not reason:
            raise serializers.ValidationError(
                {'rejection_reason': serializers.ErrorDetail('دلیل رد الزامی است', code='rejection_reason_required')},
                code='rejection_reason_required',
            )
        attrs['rejection_reason'] = reason
        return attrs


class UnitReportAuditSerializer(serializers.Serializer):
    prepared_by = serializers.SerializerMethodField()
    submitted_by = serializers.SerializerMethodField()
    submitted_at = serializers.DateTimeField()
    approved_by = serializers.SerializerMethodField()
    approved_at = serializers.DateTimeField()
    rejected_by = serializers.SerializerMethodField()
    rejected_at = serializers.DateTimeField()
    rejection_reason = serializers.CharField(allow_blank=True)

    def get_prepared_by(self, obj):
        return _user_ref(obj.created_by)

    def get_submitted_by(self, obj):
        return _user_ref(obj.submitted_by)

    def get_approved_by(self, obj):
        return _user_ref(obj.approved_by)

    def get_rejected_by(self, obj):
        return _user_ref(obj.rejected_by)


class UnitReportCapabilitiesSerializer(serializers.Serializer):
    can_edit = serializers.BooleanField()
    can_submit = serializers.BooleanField()
    can_approve = serializers.BooleanField()
    can_reject = serializers.BooleanField()
    can_correct = serializers.BooleanField()
    can_delete = serializers.BooleanField()
    can_view_history = serializers.BooleanField()


def compute_capabilities(report, user) -> dict:
    """Server-authoritative capability projection for the requester."""
    has_view = active_member_has_unit_permission(user, str(report.project_id), report.unit, mode='view')
    has_edit = active_member_has_unit_permission(user, str(report.project_id), report.unit, mode='edit')
    has_approve = member_has_codename(user, str(report.project_id), 'approve_reports')

    is_active_current = report.is_current and not report.is_deleted

    can_edit = (
        is_active_current
        and report.status in (SubReportStatus.DRAFT, SubReportStatus.REJECTED)
        and has_edit
    )
    can_submit = can_edit
    can_approve = (
        is_active_current
        and report.status == SubReportStatus.SUBMITTED
        and has_approve
        and not is_unit_report_self_approval_violation(report, user)
    )
    can_reject = (
        is_active_current
        and report.status == SubReportStatus.SUBMITTED
        and has_approve
    )
    can_correct = (
        is_active_current
        and report.status == SubReportStatus.APPROVED
        and has_edit
    )
    can_delete = can_edit
    can_view_history = has_view

    return {
        'can_edit': can_edit,
        'can_submit': can_submit,
        'can_approve': can_approve,
        'can_reject': can_reject,
        'can_correct': can_correct,
        'can_delete': can_delete,
        'can_view_history': can_view_history,
    }


class UnitReportDetailSerializer(serializers.ModelSerializer):
    notes = serializers.CharField(source="general_notes", read_only=True)
    project_id = serializers.SerializerMethodField()
    report_date = JalaliDateField()
    last_changed_at = serializers.DateTimeField(source='updated_at')
    audit = UnitReportAuditSerializer(source='*')
    capabilities = serializers.SerializerMethodField()
    content = serializers.SerializerMethodField()
    measurement_approval_blockers = serializers.SerializerMethodField()

    class Meta:
        model = DisciplineSubReport
        fields = [
            'id', 'lineage_id', 'version_number', 'is_current', 'project_id',
            'unit', 'sub_discipline', 'report_date', 'status', 'last_changed_at', 'sync_revision',
            'weather_condition', 'site_status',
            'audit', 'capabilities', 'content', 'notes', 'measurement_approval_blockers',
        ]
        read_only_fields = fields

    def get_project_id(self, obj):
        return str(obj.project_id)

    def get_capabilities(self, obj):
        user = self.context.get('request').user if self.context.get('request') else None
        return compute_capabilities(obj, user)

    def get_content(self, obj):
        return {
            'activity_records': [],
            'legacy_contributions': [],
        }

    def get_measurement_approval_blockers(self, obj):
        from schedule.services.report_measurement_gate import (
            evaluate_unit_report_measurement_readiness,
        )

        _, blockers = evaluate_unit_report_measurement_readiness(obj)
        return blockers


class UnitReportVersionSerializer(serializers.Serializer):
    id = serializers.UUIDField()
    version_number = serializers.IntegerField()
    status = serializers.CharField()
    is_current = serializers.BooleanField()
    is_deleted = serializers.BooleanField()
    created_at = serializers.DateTimeField()
    supersedes = serializers.UUIDField(source='supersedes_id', default=None, allow_null=True)
    superseded_by = serializers.UUIDField(default=None, allow_null=True)


class UnitReportEventSerializer(serializers.Serializer):
    event_type = serializers.CharField()
    from_status = serializers.CharField()
    to_status = serializers.CharField()
    actor = serializers.SerializerMethodField()
    occurred_at = serializers.DateTimeField()
    reason = serializers.CharField(allow_blank=True)

    def get_actor(self, obj):
        return _user_ref(obj.actor)


class UnitReportHistorySerializer(serializers.Serializer):
    lineage_id = serializers.UUIDField()
    current_version_id = serializers.UUIDField()
    versions = UnitReportVersionSerializer(many=True)
    events = UnitReportEventSerializer(many=True)
