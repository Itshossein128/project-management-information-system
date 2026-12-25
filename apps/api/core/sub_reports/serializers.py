from decimal import Decimal
from django.utils.translation import gettext_lazy as _
from django.db.models import Q
from rest_framework import serializers

from common.reporting_units import SpecialtyUnit
from common.serializers import JalaliDateField
from field_reports.models import Equipment
from projects.location_services import (
    compute_full_path,
    derive_spatial_fields_from_chain,
    get_ancestor_chain,
    is_location_effectively_active,
    location_error_detail,
)
from projects.models import Activity, ExecutionLocation, Stakeholder
from resources.models import Material
from sub_reports.models import (
    DisciplineSubReport,
    DisciplineSubReportActivity,
    DisciplineSubReportConcrete,
    DisciplineSubReportGeneralActivity,
    DisciplineSubReportLabor,
    DisciplineSubReportMachinery,
    DisciplineSubReportMaterial,
    DisciplineSubReportNote,
)
from sub_reports.section_rules import resolve_shift


def match_existing_activity_row(
    attrs: dict,
    *,
    existing_rows: list | None,
    claimed_row_ids: set,
):
    """
    Resolve the SAME existing DisciplineSubReportActivity row during nested report
    replacement, claiming each existing row at most once.

    - When an explicit `id` is supplied, match strictly by `id` (never fall back
      to `row_number`, preventing cross-row piggybacking).
    - Otherwise, match by `row_number` only when unclaimed.
    """
    if not existing_rows:
        return None
    incoming_id = attrs.get('id')
    if incoming_id is not None:
        for row in existing_rows:
            if str(row.id) == str(incoming_id):
                if row.id in claimed_row_ids:
                    return None
                claimed_row_ids.add(row.id)
                return row
        return None
    incoming_row_number = attrs.get('row_number')
    if incoming_row_number is not None:
        for row in existing_rows:
            if row.row_number == incoming_row_number and row.id not in claimed_row_ids:
                claimed_row_ids.add(row.id)
                return row
    return None


def validate_and_apply_execution_location(
    attrs: dict,
    *,
    report,
    instance=None,
    matched_existing_row=None,
    request=None,
) -> dict:
    """
    Validate and synchronize `execution_location_ref` and spatial summary fields
    (`parcel`, `block`, `floor`, `zone`, `execution_location_path_snapshot`) for
    both row-level and nested report activity endpoints.
    """
    has_loc_key = 'execution_location_ref' in attrs
    incoming_loc = attrs.get('execution_location_ref')
    target_existing = instance if instance is not None else matched_existing_row
    existing_loc = getattr(target_existing, 'execution_location_ref', None) if target_existing is not None else None
    report_unit = getattr(report, 'unit', None)

    if incoming_loc is not None and report is not None and report_unit != SpecialtyUnit.BUILDINGS:
        raise serializers.ValidationError({
            'execution_location_ref': location_error_detail(
                'location_not_supported_for_unit', request
            ),
        })

    if has_loc_key and incoming_loc is not None:
        if (
            report is not None and str(incoming_loc.project_id) != str(report.project_id)
        ) or incoming_loc.is_deleted:
            raise serializers.ValidationError({
                'execution_location_ref': location_error_detail(
                    'location_not_in_project_scope', request
                ),
            })

        # Inactive-location retention is strictly scoped to the SAME existing activity row
        unchanged = (
            target_existing is not None
            and target_existing.execution_location_ref_id == incoming_loc.id
        )

        if not unchanged and not is_location_effectively_active(incoming_loc):
            raise serializers.ValidationError({
                'execution_location_ref': location_error_detail('location_inactive', request),
            })

        chain = get_ancestor_chain(incoming_loc)
        derived = derive_spatial_fields_from_chain(chain)
        attrs['parcel'] = derived['parcel']
        attrs['block'] = derived['block']
        attrs['floor'] = derived['floor']
        attrs['zone'] = derived['zone']
        attrs['execution_location_path_snapshot'] = compute_full_path(chain)
        return attrs

    if not has_loc_key and instance is not None and existing_loc is not None:
        # Partial update omitting execution_location_ref on an already-linked row:
        # enforce canonical spatial values so caller-supplied spatial overrides
        # cannot diverge from the linked location.
        chain = get_ancestor_chain(existing_loc)
        derived = derive_spatial_fields_from_chain(chain)
        attrs['parcel'] = derived['parcel']
        attrs['block'] = derived['block']
        attrs['floor'] = derived['floor']
        attrs['zone'] = derived['zone']
        attrs['execution_location_path_snapshot'] = compute_full_path(chain)
        return attrs

    if has_loc_key and incoming_loc is None:
        if instance is not None and instance.execution_location_ref_id is not None:
            # Explicit clear of a previously linked structured location: clear stale derived values.
            attrs['parcel'] = None
            attrs['block'] = None
            attrs['floor'] = None
            attrs['zone'] = None
            attrs['execution_location_path_snapshot'] = ''
        else:
            # Legacy free-text row or new unlinked row: preserve legacy spatial values intact.
            attrs['execution_location_path_snapshot'] = ''
        return attrs

    return attrs


def resolve_activity_location_path(obj) -> str | None:
    """Return the consistent location path for an activity row (snapshot-first)."""
    if getattr(obj, 'execution_location_ref_id', None) is None:
        return None
    snapshot = getattr(obj, 'execution_location_path_snapshot', '') or ''
    if snapshot:
        return snapshot
    loc = getattr(obj, 'execution_location_ref', None)
    if loc is None:
        return None
    return compute_full_path(get_ancestor_chain(loc))


class ExecutionLocationRelatedField(serializers.PrimaryKeyRelatedField):
    """PrimaryKeyRelatedField emitting stable localized `location_not_in_project_scope`."""

    def to_internal_value(self, data):
        try:
            return super().to_internal_value(data)
        except serializers.ValidationError as exc:
            request = self.parent.context.get('request') if self.parent is not None else None
            raise serializers.ValidationError(
                location_error_detail('location_not_in_project_scope', request)
            ) from exc


class SubReportActivitySerializer(serializers.ModelSerializer):
    """
    Serializer for DisciplineSubReportActivity used by nested report serialization
    and replacement (`PATCH /units/{unit}/daily-reports/{id}/`).
    """

    id = serializers.UUIDField(required=False, allow_null=True)
    execution_location_ref = ExecutionLocationRelatedField(
        queryset=ExecutionLocation.objects.all(),
        required=False,
        allow_null=True,
    )
    execution_location_name = serializers.CharField(source='execution_location_ref.name', read_only=True)
    execution_location_code = serializers.CharField(source='execution_location_ref.code', read_only=True)
    execution_location_grid_axis = serializers.CharField(source='execution_location_ref.grid_axis', read_only=True)
    execution_location_elevation = serializers.CharField(source='execution_location_ref.elevation', read_only=True)
    execution_location_path = serializers.SerializerMethodField()
    execution_location_is_active = serializers.SerializerMethodField()
    location_detail = serializers.CharField(
        max_length=120, required=False, allow_blank=True, allow_null=True,
    )

    class Meta:
        model = DisciplineSubReportActivity
        fields = [
            'id',
            'row_number',
            'shift',
            'foreman_count',
            'worker_count',
            'parcel',
            'zone',
            'block',
            'floor',
            'location_detail',
            'execution_location_ref',
            'execution_location_name',
            'execution_location_code',
            'execution_location_path',
            'execution_location_grid_axis',
            'execution_location_elevation',
            'execution_location_is_active',
            'activity_description',
            'notes',
            'unit',
            'quantity',
            'achieved_milestones',
            'activity_ref',
            'contractor_ref',
        ]
        read_only_fields = [
            'execution_location_name',
            'execution_location_code',
            'execution_location_path',
            'execution_location_grid_axis',
            'execution_location_elevation',
            'execution_location_is_active',
        ]

    def validate_location_detail(self, value):
        return '' if value is None else value

    def validate_shift(self, raw):
        if raw is None or str(raw).strip() == '':
            return raw
        resolved = resolve_shift(raw)
        if resolved is None:
            raise serializers.ValidationError(
                _('شناسه شیفت نامعتبر است؛ یکی از شیفت‌های ۱ تا ۳ را انتخاب کنید'),
                code='invalid_shift',
            )
        return resolved

    def validate_quantity(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError(
                _('مقدار فعالیت اجرایی نمی‌تواند منفی باشد (مقدار صفر یا بزرگ‌تر مجاز است)'),
                code='quantity_must_be_positive',
            )
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        report = self.context.get('report') or getattr(self.instance, 'sub_report', None)
        activity = attrs.get('activity_ref') or getattr(self.instance, 'activity_ref', None)
        if not (attrs.get('activity_description') or '').strip():
            if activity is not None and getattr(activity, 'activity_name', None):
                attrs['activity_description'] = activity.activity_name
        if activity is not None and report is not None:
            if activity.is_deleted or str(activity.project_id) != str(report.project_id):
                raise serializers.ValidationError({
                    'activity_ref': serializers.ErrorDetail(
                        'فعالیت به پروژه گزارش تعلق ندارد.', code='activity_not_in_project_scope',
                    ),
                })
            _validate_non_buildings_measurement_sync(
                report=report,
                activity=activity,
                quantity=attrs.get('quantity') if 'quantity' in attrs else getattr(self.instance, 'quantity', None),
                unit=attrs.get('unit') if 'unit' in attrs else getattr(self.instance, 'unit', None),
                instance=self.instance,
            )
        matched_row = None
        if self.instance is None:
            existing_rows = self.context.get('existing_activity_rows')
            claimed = self.context.setdefault('_claimed_existing_activity_row_ids', set())
            matched_row = match_existing_activity_row(
                attrs,
                existing_rows=existing_rows,
                claimed_row_ids=claimed,
            )
        return validate_and_apply_execution_location(
            attrs,
            report=report,
            instance=self.instance,
            matched_existing_row=matched_row,
            request=self.context.get('request'),
        )

    def get_execution_location_path(self, obj):
        return resolve_activity_location_path(obj)

    def get_execution_location_is_active(self, obj):
        loc = getattr(obj, 'execution_location_ref', None)
        if loc is None:
            return None
        return is_location_effectively_active(loc)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        for field in ('activity_ref', 'contractor_ref', 'execution_location_ref'):
            if data.get(field) is not None:
                data[field] = str(data[field])
        readiness = _resolve_unit_row_readiness(instance, self.context)
        data.update(readiness)
        return data


class UnitReportActivitySectionSerializer(serializers.ModelSerializer):
    """Canonical unit-report §1 activity rows (feature 033, task T014).

    Enforces the §1 contract at the serializer layer: the recognized shift
    vocabulary with synonyms (no silent fallback), project-scoped activity and
    contractor references (fielded stable codes), and a strictly positive
    quantity when provided. `headcount` is derived and read-only; the model
    maintains it as foreman_count + worker_count in save().
    """

    row_number = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    # Not a ChoiceField: synonyms must resolve through validate_shift (no
    # silent fallback — anything unrecognized is refused, FR-003).
    shift = serializers.CharField(required=True, allow_blank=True)
    headcount = serializers.IntegerField(read_only=True)
    quantity = serializers.DecimalField(
        max_digits=18, decimal_places=4, required=False, allow_null=True,
    )
    activity_ref = serializers.PrimaryKeyRelatedField(
        queryset=Activity.objects.all(),
        required=True,
        allow_null=False,
    )
    activity_code = serializers.CharField(source='activity_ref.activity_code', read_only=True)
    activity_name = serializers.CharField(source='activity_ref.activity_name', read_only=True)
    contractor_ref = serializers.PrimaryKeyRelatedField(
        queryset=Stakeholder.objects.all(),
        required=False,
        allow_null=True,
    )
    contractor_name = serializers.CharField(source='contractor_ref.name', read_only=True)
    execution_location_ref = ExecutionLocationRelatedField(
        queryset=ExecutionLocation.objects.all(),
        required=False,
        allow_null=True,
    )
    execution_location_name = serializers.CharField(source='execution_location_ref.name', read_only=True)
    execution_location_code = serializers.CharField(source='execution_location_ref.code', read_only=True)
    execution_location_grid_axis = serializers.CharField(source='execution_location_ref.grid_axis', read_only=True)
    execution_location_elevation = serializers.CharField(source='execution_location_ref.elevation', read_only=True)
    execution_location_path = serializers.SerializerMethodField()
    execution_location_is_active = serializers.SerializerMethodField()
    foreman_count = serializers.IntegerField(required=False, allow_null=True, min_value=0)
    worker_count = serializers.IntegerField(required=False, allow_null=True, min_value=0)
    activity_description = serializers.CharField(required=False, allow_blank=True, default='')
    location_detail = serializers.CharField(
        max_length=120, required=False, allow_blank=True, allow_null=True,
    )
    notes = serializers.CharField(required=False, allow_blank=True, default='')
    achieved_milestones = serializers.ListField(required=False, allow_empty=True, default=list)
    shift_hours = serializers.DecimalField(
        max_digits=4, decimal_places=2, required=False, default=Decimal('8.00'),
    )

    class Meta:
        model = DisciplineSubReportActivity
        fields = [
            'id',
            'sync_revision',
            'row_number',
            'shift',
            'foreman_count',
            'worker_count',
            'headcount',
            'activity_ref',
            'activity_code',
            'activity_name',
            'activity_description',
            'contractor_ref',
            'contractor_name',
            'execution_location_ref',
            'execution_location_name',
            'execution_location_code',
            'execution_location_path',
            'execution_location_grid_axis',
            'execution_location_elevation',
            'execution_location_is_active',
            'parcel',
            'zone',
            'block',
            'floor',
            'location_detail',
            'quantity',
            'unit',
            'achieved_milestones',
            'shift_hours',
            'notes',
        ]

    def validate_location_detail(self, value):
        return '' if value is None else value

    def validate_shift(self, raw):
        resolved = resolve_shift(raw)
        if resolved is None:
            raise serializers.ValidationError(
                _('شناسه شیفت نامعتبر است؛ یکی از شیفت‌های ۱ تا ۳ را انتخاب کنید'),
                code='invalid_shift',
            )
        return resolved

    def validate_quantity(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError(
                _('مقدار فعالیت اجرایی نمی‌تواند منفی باشد (مقدار صفر یا بزرگ‌تر مجاز است)'),
                code='quantity_must_be_positive',
            )
        return value

    def validate(self, attrs):
        attrs = super().validate(attrs)
        if not (attrs.get('activity_description') or '').strip():
            act = attrs.get('activity_ref') or getattr(self.instance, 'activity_ref', None)
            if act is not None and getattr(act, 'activity_name', None):
                attrs['activity_description'] = act.activity_name

        # CR-040-01 (Workflow A2): Scoped strictly to Civil / Buildings unit
        # reports (`unit == 'buildings'`). Buildings rows may be saved once in
        # draft/rejected and formally submitted even without an approved
        # measurement method; final approval is gated atomically on both the
        # unit report and the consolidated DailyReport. Other specialty units
        # preserve synchronous create/update measurement validation.
        activity = attrs.get('activity_ref') or getattr(self.instance, 'activity_ref', None)
        if activity is not None:
            report = self.context.get('report') or getattr(self.instance, 'sub_report', None)
            if report is not None and (activity.is_deleted or str(activity.project_id) != str(report.project_id)):
                raise serializers.ValidationError({
                    'activity_ref': serializers.ErrorDetail(
                        'فعالیت به پروژه گزارش تعلق ندارد.', code='activity_not_in_project_scope',
                    ),
                })
            _validate_non_buildings_measurement_sync(
                report=report,
                activity=activity,
                quantity=attrs.get('quantity') if 'quantity' in attrs else getattr(self.instance, 'quantity', None),
                unit=attrs.get('unit') if 'unit' in attrs else getattr(self.instance, 'unit', None),
                instance=self.instance,
            )

        # Execution Location (LBS) validation & automatic spatial breakdown sync
        report = self.context.get('report') or getattr(self.instance, 'sub_report', None)
        attrs = validate_and_apply_execution_location(
            attrs,
            report=report,
            instance=self.instance,
            request=self.context.get('request'),
        )

        return attrs

    def get_execution_location_path(self, obj):
        return resolve_activity_location_path(obj)

    def get_execution_location_is_active(self, obj):
        loc = getattr(obj, 'execution_location_ref', None)
        if loc is None:
            return None
        return is_location_effectively_active(loc)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        for field in ('activity_ref', 'contractor_ref', 'execution_location_ref'):
            if data.get(field) is not None:
                data[field] = str(data[field])
        readiness = _resolve_unit_row_readiness(instance, self.context)
        data.update(readiness)
        return data


def _validate_non_buildings_measurement_sync(*, report, activity, quantity, unit, instance=None) -> None:
    """Enforce pre-CR-040-01 synchronous measurement checks for all non-buildings units.

    Workflow A2 (pending capture before measurement approval) is scoped strictly to
    ``SpecialtyUnit.BUILDINGS`` (گزارش ابنیه).
    """
    from common.reporting_units import SpecialtyUnit

    if report is not None and getattr(report, 'unit', None) == SpecialtyUnit.BUILDINGS:
        return

    from schedule.models import MeasurementMethod
    from schedule.services.measurement_service import (
        effective_total_quantity,
        exceeds_quantity_ceiling,
        get_current_approved_version,
        normalize_method,
    )
    from schedule.services.report_measurement_gate import convert_quantity_to_basis_unit
    from sub_reports.models import DisciplineSubReportActivity

    version = get_current_approved_version(activity)
    if version is None:
        raise serializers.ValidationError(
            serializers.ErrorDetail(
                'روش اندازه‌گیری این فعالیت هنوز تأیید نشده است.',
                code='measurement_not_approved',
            )
        )
    if normalize_method(version.method) == MeasurementMethod.QUANTITY_BASED and quantity is not None and quantity > 0:
        converted, expected_display = convert_quantity_to_basis_unit(
            Decimal(str(quantity)), unit, activity, version,
        )
        if converted is None:
            raise serializers.ValidationError(
                serializers.ErrorDetail(
                    f'واحد واردشده («{unit}») با واحد مصوب روش اندازه‌گیری («{expected_display}») سازگار نیست.',
                    code='measurement_unit_mismatch',
                )
            )
        total = effective_total_quantity(activity, version)
        if total is not None and total > 0:
            report_date = getattr(report, 'report_date', None)
            prior = DisciplineSubReportActivity.objects.filter(
                sub_report__project_id=activity.project_id,
                sub_report__is_current=True,
                sub_report__is_deleted=False,
                activity_ref=activity,
                is_deleted=False,
            ).filter(
                Q(sub_report__status='approved')
                | Q(sub_report__report_date=report_date),
            )
            if instance is not None:
                prior = prior.exclude(pk=instance.pk)
            existing = Decimal('0')
            for row in prior.only('quantity', 'unit'):
                if row.quantity is None:
                    continue
                conv, _ = convert_quantity_to_basis_unit(Decimal(str(row.quantity)), row.unit, activity, version)
                existing += conv if conv is not None else Decimal(str(row.quantity))
            if exceeds_quantity_ceiling(existing + converted, total):
                raise serializers.ValidationError(
                    serializers.ErrorDetail(
                        'مجموع پیشرفت نمی‌تواند از ۱۰۰٪ بیشتر شود؛ لطفاً مقادیر اصلاح شوند',
                        code='progress_exceeds_100',
                    )
                )


def _resolve_unit_row_readiness(instance, context: dict) -> dict:
    from schedule.services.report_measurement_gate import (
        evaluate_single_row_readiness,
        evaluate_unit_report_measurement_readiness,
    )

    readiness_map = context.get('_measurement_readiness_map')
    if readiness_map is None:
        report = context.get('report') or getattr(instance, 'sub_report', None)
        if report is not None:
            readiness_map, _ = evaluate_unit_report_measurement_readiness(report)
            context['_measurement_readiness_map'] = readiness_map
    row_key = str(getattr(instance, 'id', id(instance)))
    if readiness_map and row_key in readiness_map:
        return readiness_map[row_key]
    return evaluate_single_row_readiness(instance, scope='unit_report')


class SubReportLaborSerializer(serializers.ModelSerializer):
    class Meta:
        model = DisciplineSubReportLabor
        fields = ['id', 'labor_category', 'job_title', 'present_count', 'leave_count']
        read_only_fields = ['id']


class UnitReportLaborSectionSerializer(serializers.ModelSerializer):
    """Canonical unit-report §2 labor rows (feature 033, task T021).

    Resolves job titles against the effective project reporting configuration
    snapshot for the report date, enforces non-negative integer headcounts
    (`headcount_must_be_non_negative`), category consistency with the catalog
    title (`invalid_labor_category`), and optional project-scoped contractor.
    Man-hours are not stored on the unit row; aggregation computes them per the
    effective rule.
    """

    labor_category = serializers.CharField(required=True, allow_blank=True)
    job_title = serializers.CharField(max_length=120, required=False, allow_blank=True, default='')
    custom_title = serializers.CharField(
        max_length=120, required=False, allow_blank=True, default='', write_only=True,
    )
    present_count = serializers.IntegerField(required=False, default=0)
    leave_count = serializers.IntegerField(required=False, default=0)
    overtime_hours = serializers.DecimalField(
        max_digits=6, decimal_places=2, required=False, default=0,
    )
    contractor_ref = serializers.PrimaryKeyRelatedField(
        queryset=Stakeholder.objects.all(),
        required=False,
        allow_null=True,
    )
    contractor_name = serializers.CharField(source='contractor_ref.name', read_only=True)
    title_code = serializers.SerializerMethodField()
    display_order = serializers.SerializerMethodField()

    class Meta:
        model = DisciplineSubReportLabor
        fields = [
            'id',
            'sync_revision',
            'labor_category',
            'job_title',
            'custom_title',
            'present_count',
            'leave_count',
            'overtime_hours',
            'contractor_ref',
            'contractor_name',
            'title_code',
            'display_order',
        ]
        read_only_fields = ['id', 'contractor_name', 'title_code', 'display_order']

    def _effective_config(self, obj):
        cache = self.context.setdefault('_config_cache', {})
        report = self.context.get('report') or getattr(obj, 'sub_report', None)
        if report is None:
            return None
        key = (str(report.project_id), str(report.report_date))
        if key not in cache:
            from field_reports.services.daily_report_aggregation import (
                resolve_project_reporting_configuration,
            )

            cache[key] = resolve_project_reporting_configuration(
                report.project_id, report.report_date,
            )
        return cache[key]

    def _resolved_title(self, obj):
        config = self._effective_config(obj)
        if config is None:
            return None
        from project_templates.services import resolve_labor_title

        return resolve_labor_title(config, getattr(obj, 'job_title', '') or '')

    def get_title_code(self, obj) -> str:
        resolved = self._resolved_title(obj)
        return resolved.title_code if resolved else ''

    def get_display_order(self, obj) -> int:
        resolved = self._resolved_title(obj)
        return resolved.display_order if resolved else 0

    def validate_present_count(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError(
                _('تعداد نفرات حاضر نمی‌تواند منفی باشد'),
                code='headcount_must_be_non_negative',
            )
        return 0 if value is None else value

    def validate_leave_count(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError(
                _('تعداد نفرات مرخصی/غیبت نمی‌تواند منفی باشد'),
                code='headcount_must_be_non_negative',
            )
        return 0 if value is None else value

    def validate_overtime_hours(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError(
                _('ساعت اضافه‌کاری نمی‌تواند منفی باشد'),
                code='headcount_must_be_non_negative',
            )
        return 0 if value is None else value

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if data.get('contractor_ref') is not None:
            data['contractor_ref'] = str(data['contractor_ref'])
        return data


class UnitReportMachinerySectionSerializer(serializers.ModelSerializer):
    """Canonical unit-report §3 machinery rows (feature 033, task T028).

    Enforces non-negative status counts (`status_count_must_be_non_negative`),
    day-limit hours (`hours_exceed_day_limit`), and stoppage reason vocabulary
    (`stoppage_reason_required_when_stoppage_gt_zero`, `stoppage_reason_not_in_vocabulary`).
    """

    row_number = serializers.IntegerField(required=False, allow_null=True, min_value=1)
    equipment_type = serializers.CharField(max_length=120, required=True, allow_blank=False)
    equipment_ref = serializers.PrimaryKeyRelatedField(
        queryset=Equipment.objects.all(),
        required=False,
        allow_null=True,
    )
    equipment_code = serializers.CharField(source='equipment_ref.equipment_code', read_only=True)
    equipment_name = serializers.CharField(source='equipment_ref.equipment_name', read_only=True)
    status_total = serializers.IntegerField(required=False, default=0)
    status_active = serializers.IntegerField(required=False, default=0)
    status_ready = serializers.IntegerField(required=False, default=0)
    status_inactive = serializers.IntegerField(required=False, default=0)
    status_under_repair = serializers.IntegerField(required=False, default=0)
    operating_hours = serializers.DecimalField(
        max_digits=5, decimal_places=2, required=False, allow_null=True,
    )
    stoppage_hours = serializers.DecimalField(
        max_digits=5, decimal_places=2, required=False, allow_null=True,
    )
    repair_hours = serializers.DecimalField(
        max_digits=5, decimal_places=2, required=False, allow_null=True,
    )
    stoppage_reason_code = serializers.CharField(
        max_length=60, required=False, allow_blank=True, default='',
    )
    stoppage_reason_label = serializers.SerializerMethodField()
    stoppage_reason_label_fa = serializers.SerializerMethodField()

    class Meta:
        model = DisciplineSubReportMachinery
        fields = [
            'id',
            'sync_revision',
            'row_number',
            'equipment_type',
            'equipment_ref',
            'equipment_code',
            'equipment_name',
            'status_total',
            'status_active',
            'status_ready',
            'status_inactive',
            'status_under_repair',
            'operating_hours',
            'stoppage_hours',
            'repair_hours',
            'stoppage_reason_code',
            'stoppage_reason_label',
            'stoppage_reason_label_fa',
        ]
        read_only_fields = [
            'id',
            'equipment_code',
            'equipment_name',
            'stoppage_reason_label',
            'stoppage_reason_label_fa',
        ]

    def _vocabulary_map(self, obj):
        cache = self.context.setdefault('_stoppage_vocab_cache', {})
        report = self.context.get('report') or getattr(obj, 'sub_report', None)
        key = (
            (str(report.project_id), str(report.report_date))
            if report is not None
            else ('default', 'default')
        )
        if key not in cache:
            from sub_reports.services.section_validation import resolve_stoppage_vocabulary

            vocab = resolve_stoppage_vocabulary(report, context=self.context)
            cache[key] = {v['reason_code']: v for v in vocab}
        return cache[key]

    def get_stoppage_reason_label(self, obj):
        code = (getattr(obj, 'stoppage_reason_code', None) or '').strip()
        if not code:
            return None
        entry = self._vocabulary_map(obj).get(code)
        return entry['reason_label'] if entry else code

    def get_stoppage_reason_label_fa(self, obj):
        code = (getattr(obj, 'stoppage_reason_code', None) or '').strip()
        if not code:
            return None
        entry = self._vocabulary_map(obj).get(code)
        return entry['reason_label_fa'] if entry else code

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if data.get('equipment_ref') is not None:
            data['equipment_ref'] = str(data['equipment_ref'])
        return data


class UnitReportMaterialSectionSerializer(serializers.ModelSerializer):
    """Canonical unit-report §4 material rows (feature 033, task T035).

    Enforces transaction_type (`transaction_type_required`), positive quantity
    (`quantity_must_be_positive`), document reference on receipts
    (`receipt_requires_document_reference`), consumption location on consumption
    (`consumption_location_required_for_consumption`), and project-scoped
    material_ref (`reference_not_in_project_scope`). Receipt resolution is
    computed read-only from project warehouse documents (never client-stored).
    """

    transaction_type = serializers.CharField(required=True, allow_blank=True, allow_null=True)
    material_description = serializers.CharField(max_length=255, required=True, allow_blank=False)
    material_ref = serializers.PrimaryKeyRelatedField(
        queryset=Material.objects.all(),
        required=False,
        allow_null=True,
    )
    material_code = serializers.CharField(source='material_ref.material_code', read_only=True)
    material_name = serializers.CharField(source='material_ref.material_name', read_only=True)
    quantity = serializers.DecimalField(
        max_digits=18, decimal_places=4, required=False, allow_null=True,
    )
    unit = serializers.CharField(max_length=40, required=True, allow_blank=False)
    consumption_location = serializers.CharField(
        max_length=160, required=False, allow_blank=True, default='',
    )
    supplier = serializers.CharField(
        max_length=160, required=False, allow_blank=True, default='',
    )
    warehouse_document_reference = serializers.CharField(
        max_length=120, required=False, allow_blank=True, default='',
    )
    notes = serializers.CharField(required=False, allow_blank=True, default='')
    receipt_evidence = serializers.SerializerMethodField()
    receipt_resolved = serializers.SerializerMethodField()

    class Meta:
        model = DisciplineSubReportMaterial
        fields = [
            'id',
            'sync_revision',
            'transaction_type',
            'material_description',
            'material_ref',
            'material_code',
            'material_name',
            'quantity',
            'unit',
            'consumption_location',
            'supplier',
            'warehouse_document_reference',
            'notes',
            'receipt_evidence',
            'receipt_resolved',
        ]
        read_only_fields = [
            'id',
            'material_code',
            'material_name',
            'receipt_evidence',
            'receipt_resolved',
        ]

    def _is_receipt_resolved(self, obj) -> bool:
        tx_type = getattr(obj, 'transaction_type', None)
        if tx_type != 'receipt':
            return False
        report = self.context.get('report') or getattr(obj, 'sub_report', None)
        project_id = getattr(report, 'project_id', None) or self.context.get('project_id')
        if not project_id:
            return False
        from field_reports.services.material_reconciliation import evaluate_material_row

        return evaluate_material_row(project_id, obj).receipt_resolved

    def get_receipt_evidence(self, obj) -> str | None:
        tx_type = getattr(obj, 'transaction_type', None)
        if tx_type != 'receipt':
            return None
        return 'resolved' if self._is_receipt_resolved(obj) else 'unresolved_reference'

    def get_receipt_resolved(self, obj) -> bool:
        return self._is_receipt_resolved(obj)

    def validate_transaction_type(self, value):
        val = (value or '').strip()
        if val not in ('receipt', 'consumption', 'return', 'waste'):
            raise serializers.ValidationError(
                _('انتخاب نوع تراکنش مصالح الزامی است'),
                code='transaction_type_required',
            )
        return val

    def validate_quantity(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError(
                _('مقدار مصالح نمی‌تواند منفی باشد (مقدار صفر یا بزرگ‌تر مجاز است)'),
                code='quantity_must_be_positive',
            )
        return value

    def validate(self, attrs):
        tx_type = attrs.get(
            'transaction_type',
            getattr(self.instance, 'transaction_type', None) if self.instance else None,
        )
        tx_type = (tx_type or '').strip()
        if tx_type not in ('receipt', 'consumption', 'return', 'waste'):
            raise serializers.ValidationError({
                'transaction_type': serializers.ErrorDetail(
                    _('انتخاب نوع تراکنش مصالح الزامی است'),
                    code='transaction_type_required',
                )
            })
        attrs['transaction_type'] = tx_type

        if tx_type == 'receipt':
            doc_ref = (
                attrs.get(
                    'warehouse_document_reference',
                    getattr(self.instance, 'warehouse_document_reference', '')
                    if self.instance
                    else '',
                )
                or ''
            ).strip()
            if not doc_ref:
                raise serializers.ValidationError({
                    'warehouse_document_reference': serializers.ErrorDetail(
                        _('برای رسید انبار، شماره برگه/سند انبار الزامی است'),
                        code='receipt_requires_document_reference',
                    )
                })
            attrs['warehouse_document_reference'] = doc_ref
        elif tx_type == 'consumption':
            loc = (
                attrs.get(
                    'consumption_location',
                    getattr(self.instance, 'consumption_location', '')
                    if self.instance
                    else '',
                )
                or ''
            ).strip()
            if not loc:
                raise serializers.ValidationError({
                    'consumption_location': serializers.ErrorDetail(
                        _('برای مصرف مصالح، محل مصرف الزامی است'),
                        code='consumption_location_required_for_consumption',
                    )
                })
            attrs['consumption_location'] = loc

        mat_ref = attrs.get(
            'material_ref',
            getattr(self.instance, 'material_ref', None) if self.instance else None,
        )
        report = self.context.get('report') or getattr(self.instance, 'sub_report', None)
        project_id = getattr(report, 'project_id', None) or self.context.get('project_id')
        if mat_ref is not None:
            if getattr(mat_ref, 'is_deleted', False) or (
                project_id and str(mat_ref.project_id) != str(project_id)
            ):
                raise serializers.ValidationError({
                    'material_ref': serializers.ErrorDetail(
                        _('شناسه ارجاع‌شده متعلق به این پروژه نیست'),
                        code='reference_not_in_project_scope',
                    )
                })

        return attrs

    def create(self, validated_data):
        if 'sub_report' not in validated_data and self.context.get('report') is not None:
            validated_data['sub_report'] = self.context['report']
        return super().create(validated_data)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if data.get('material_ref') is not None:
            data['material_ref'] = str(data['material_ref'])
        return data


class SubReportMaterialSerializer(UnitReportMaterialSectionSerializer):
    """Alias/compat serializer enforcing the §4 materials contract."""
    pass


class UnitReportConcreteSectionSerializer(serializers.ModelSerializer):
    """§2.5 concrete pour contract (feature 033, T041)."""

    class Meta:
        model = DisciplineSubReportConcrete
        fields = [
            'id', 'sync_revision', 'concrete_description', 'volume_m3', 'zone', 'block', 'floor', 'notes',
            'structural_element', 'parcel', 'batching_plant', 'truck_delivery_note_number',
            'lab_sample_code', 'sampling_state', 'test_sheet_count', 'qc_inspection',
        ]
        read_only_fields = ['id', 'qc_inspection']

    def validate_volume_m3(self, value):
        if value is None or value <= 0:
            raise serializers.ValidationError(
                _('حجم بتن باید بزرگ‌تر از صفر باشد'),
                code='volume_must_be_positive',
            )
        return value


class SubReportConcreteSerializer(UnitReportConcreteSectionSerializer):
    """Nested compat serializer. QC linkage stays read-only."""


class SubReportGeneralActivitySerializer(serializers.ModelSerializer):
    class Meta:
        model = DisciplineSubReportGeneralActivity
        fields = [
            'id', 'activity_description', 'location', 'quantity', 'unit', 'notes',
        ]
        read_only_fields = ['id']


class SubReportNoteSerializer(serializers.ModelSerializer):
    class Meta:
        model = DisciplineSubReportNote
        fields = ['id', 'note_type', 'text', 'row_number']
        read_only_fields = ['id']


class DisciplineSubReportSerializer(serializers.ModelSerializer):
    """
    Serializer for DisciplineSubReport.
    Handles creation and modification of a sub-report and its nested activities.
    """
    report_date = JalaliDateField()
    activities = SubReportActivitySerializer(many=True, required=False)
    labor_entries = SubReportLaborSerializer(many=True, required=False)
    material_entries = SubReportMaterialSerializer(many=True, required=False)
    concrete_entries = SubReportConcreteSerializer(many=True, required=False)
    general_activities = SubReportGeneralActivitySerializer(many=True, required=False)
    notes = SubReportNoteSerializer(many=True, required=False)
    activity_count = serializers.SerializerMethodField()

    class Meta:
        model = DisciplineSubReport
        fields = [
            'id',
            'report_date',
            'discipline',
            'weather_condition',
            'site_status',
            'form_code',
            'revision_number',
            'status',
            'linked_daily_report',
            'activities',
            'labor_entries',
            'material_entries',
            'concrete_entries',
            'general_activities',
            'notes',
            'activity_count',
            'rejection_reason',
        ]
        read_only_fields = ['id', 'status']

    def get_activity_count(self, obj):
        # ⚡ Bolt: Use python iteration over prefetched collection to avoid N+1 queries from .filter()
        return sum(1 for activity in obj.activities.all() if not activity.is_deleted)

    def _create_nested(self, report, nested: dict):
        for row in nested.get('activities') or []:
            row_data = dict(row)
            row_data.pop('id', None)
            DisciplineSubReportActivity.objects.create(sub_report=report, **row_data)
        for row in nested.get('labor_entries') or []:
            DisciplineSubReportLabor.objects.create(sub_report=report, **row)
        for row in nested.get('material_entries') or []:
            DisciplineSubReportMaterial.objects.create(sub_report=report, **row)
        for row in nested.get('concrete_entries') or []:
            DisciplineSubReportConcrete.objects.create(sub_report=report, **row)
        for row in nested.get('general_activities') or []:
            DisciplineSubReportGeneralActivity.objects.create(sub_report=report, **row)
        for row in nested.get('notes') or []:
            DisciplineSubReportNote.objects.create(sub_report=report, **row)

    def create(self, validated_data):
        """
        Creates a DisciplineSubReport along with its associated DisciplineSubReportActivities.
        """
        nested_keys = (
            'activities', 'labor_entries', 'material_entries',
            'concrete_entries', 'general_activities', 'notes',
        )
        nested = {k: validated_data.pop(k, []) for k in nested_keys}
        report = DisciplineSubReport.objects.create(**validated_data)
        self._create_nested(report, nested)
        return report

    def update(self, instance, validated_data):
        """
        Updates a DisciplineSubReport instance. If new activities are provided,
        existing un-deleted activities are soft-deleted, and the new ones are created.
        """
        nested_keys = (
            'activities', 'labor_entries', 'material_entries',
            'concrete_entries', 'general_activities', 'notes',
        )
        nested = {k: validated_data.pop(k, None) for k in nested_keys}
        for attr, value in validated_data.items():
            setattr(instance, attr, value)
        instance.save()
        managers = {
            'activities': (instance.activities, DisciplineSubReportActivity),
            'labor_entries': (instance.labor_entries, DisciplineSubReportLabor),
            'material_entries': (instance.material_entries, DisciplineSubReportMaterial),
            'concrete_entries': (instance.concrete_entries, DisciplineSubReportConcrete),
            'general_activities': (instance.general_activities, DisciplineSubReportGeneralActivity),
            'notes': (instance.notes, DisciplineSubReportNote),
        }
        for key, rows in nested.items():
            if rows is None:
                continue
            manager, model = managers[key]
            manager.filter(is_deleted=False).update(is_deleted=True)
            for row in rows:
                row_data = dict(row)
                if key == 'activities':
                    row_data.pop('id', None)
                model.objects.create(sub_report=instance, **row_data)
        return instance
