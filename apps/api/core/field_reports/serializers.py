from decimal import Decimal

from django.utils.translation import gettext as _
from django.utils.timezone import is_naive
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import transaction
from django.db.models import Q
from rest_framework import serializers
from rest_framework.exceptions import ErrorDetail

from common.jalali import persian_day_of_week
from common.serializers import JalaliDateField
from field_reports.models import (
    DailyReport,
    DailyReportActivity,
    DailyReportConcreteLog,
    DailyReportCorrectionRequest,
    DailyReportEquipment,
    DailyReportGeneralActivity,
    DailyReportIncident,
    DailyReportLabor,
    DailyReportLaborCamp,
    DailyReportMachineryRow,
    DailyReportMaterial,
    DailyReportVisit,
    DailyReportWorkedShift,
    LaborJobTitle,
    SiteStatus,
    WeatherCondition,
    WeatherLog,
)


# ---------------------------------------------------------------------------
# Weather logs (existing)
# ---------------------------------------------------------------------------


class WeatherLogSerializer(serializers.ModelSerializer):
    log_date = JalaliDateField()
    day_of_week = serializers.CharField(read_only=True)
    weather_condition_label = serializers.CharField(
        source='get_weather_condition_display',
        read_only=True,
    )
    site_status_label = serializers.CharField(
        source='get_site_status_display',
        read_only=True,
    )

    class Meta:
        model = WeatherLog
        fields = [
            'id',
            'log_date',
            'day_of_week',
            'temp_max',
            'temp_min',
            'weather_condition',
            'weather_condition_label',
            'site_status',
            'site_status_label',
            'wind_speed',
            'soil_condition',
            'created_at',
            'updated_at',
        ]
        read_only_fields = ['id', 'day_of_week', 'created_at', 'updated_at']

    def validate(self, attrs):
        temp_min = attrs.get('temp_min', getattr(self.instance, 'temp_min', None))
        temp_max = attrs.get('temp_max', getattr(self.instance, 'temp_max', None))
        if temp_min is not None and temp_max is not None and temp_max < temp_min:
            raise serializers.ValidationError(
                {'temp_max': [ErrorDetail('حداکثر دما باید بزرگتر یا مساوی حداقل دما باشد.', code='temp_max_must_be_gte_temp_min')]},
            )
        log_date = attrs.get('log_date', getattr(self.instance, 'log_date', None))
        if log_date:
            attrs['day_of_week'] = persian_day_of_week(log_date)
        return attrs


class WeatherLogCreateSerializer(WeatherLogSerializer):
    class Meta(WeatherLogSerializer.Meta):
        pass


# ---------------------------------------------------------------------------
# Labor reference titles
# ---------------------------------------------------------------------------


class LaborJobTitleSerializer(serializers.ModelSerializer):
    class Meta:
        model = LaborJobTitle
        fields = ['id', 'category', 'title', 'display_order']


# ---------------------------------------------------------------------------
# Daily report child rows
# ---------------------------------------------------------------------------


def _build_provenance_list(obj, derived_kind, context, *, allow_source_report=False):
    if not getattr(obj, 'is_derived', False) and not (
        allow_source_report and getattr(obj, 'source_report_id', None)
    ):
        return []
    from field_reports.models import DailyReportDerivedSource

    report_id = getattr(obj, 'report_id', None)
    cache = context.get('_provenance_cache') if isinstance(context, dict) else None
    if cache is not None and report_id is not None and str(report_id) in cache:
        sources = cache[str(report_id)].get((derived_kind, str(obj.id)), [])
    else:
        sources = list(
            DailyReportDerivedSource.objects.filter(
                daily_report_id=report_id,
                derived_kind=derived_kind,
                derived_row_id=str(obj.id),
            ).order_by('ordinal', 'id')
        )

    request = context.get('request') if context else None
    user = getattr(request, 'user', None) if request else None
    can_view = False
    if user and user.is_authenticated:
        from permissions.project import has_scoped_observation, member_has_codename
        proj_id = getattr(obj, 'project_id', None)
        if not proj_id and getattr(obj, 'report', None):
            proj_id = getattr(obj.report, 'project_id', None)
        if not proj_id and getattr(request, 'project_id', None):
            proj_id = request.project_id
        if proj_id:
            flags = context.setdefault('_can_view_report_source', {})
            key = str(proj_id)
            if key not in flags:
                flags[key] = member_has_codename(user, proj_id, 'view_reports') or has_scoped_observation(user, proj_id)
            can_view = flags[key]

    return [
        {
            'unit': s.source_unit,
            'report_id': str(s.source_report_id_snapshot),
            'report_version': s.source_report_version,
            'source_row_kind': s.source_row_kind,
            'source_row_id': s.source_row_id,
            'contribution_value': str(s.contribution_value) if s.contribution_value is not None else None,
            'can_view_source': can_view,
        }
        for s in sources
    ]


class DailyReportActivitySerializer(serializers.ModelSerializer):
    activity_code = serializers.CharField(source='activity_ref.activity_code', read_only=True)
    quantity = serializers.DecimalField(
        max_digits=18,
        decimal_places=4,
        required=False,
        allow_null=True,
    )
    provenance = serializers.SerializerMethodField()
    # Contract daily-summary-sections-api.md §1.1: contractor label and crew
    # name are separate columns (never merged); `location` maps the zone and
    # keeps unknown (null) distinct from empty ('').
    contractor = serializers.SerializerMethodField()
    location = serializers.SerializerMethodField()

    class Meta:
        model = DailyReportActivity
        fields = [
            'id',
            'activity_ref',
            'activity_code',
            'activity_description',
            'shift',
            'subcontractor_name',
            'subcontractor_ref',
            'contractor_ref',
            'contractor',
            'crew_name',
            'headcount',
            'foreman_count',
            'worker_count',
            'parcel',
            'zone',
            'block',
            'floor',
            'location',
            'location_detail',
            'quantity',
            'quantity_measured',
            'unit',
            'execution_percentage',
            'achieved_milestones',
            'responsible_user',
            'responsible_name',
            'notes',
            'photo_file',
            'source_sub_report',
            'source_discipline',
            'is_derived',
            'provenance',
        ]
        read_only_fields = ['id', 'source_sub_report', 'source_discipline', 'is_derived', 'provenance']

    def get_contractor(self, obj):
        ref = getattr(obj, 'contractor_ref', None)
        return ref.name if ref else None

    def get_location(self, obj):
        return obj.zone

    def get_provenance(self, obj):
        return _build_provenance_list(obj, 'activity', self.context)

    def validate_quantity(self, value):
        from common.unset import coerce_optional_decimal

        if value == '':
            return None
        return coerce_optional_decimal(value) if value is not None else None

    def validate(self, attrs):
        measured = attrs.get(
            'quantity_measured',
            getattr(self.instance, 'quantity_measured', True),
        )
        if 'quantity' in attrs:
            quantity = attrs['quantity']
        elif self.instance is not None:
            quantity = self.instance.quantity
        else:
            quantity = None
        if not measured:
            attrs['quantity'] = None

        from django.core.exceptions import ValidationError as DjangoValidationError
        from projects.contractor_utils import resolve_active_contractor

        report = getattr(self.instance, 'report', None)
        if report is None:
            report = self.context.get('report')
        project_id = getattr(report, 'project_id', None) or self.context.get('project_id')

        contractor = attrs.get('contractor_ref', serializers.empty)
        if contractor is not serializers.empty and contractor is not None and project_id:
            try:
                stakeholder = resolve_active_contractor(
                    project_id=project_id, contractor_id=getattr(contractor, 'pk', contractor)
                )
            except DjangoValidationError as exc:
                raise serializers.ValidationError(
                    getattr(exc, 'message_dict', {'contractor_ref': list(exc.messages)})
                ) from exc
            attrs['contractor_ref'] = stakeholder
            attrs['subcontractor_name'] = stakeholder.name
        else:
            name = ''
            if 'subcontractor_name' in attrs:
                name = str(attrs.get('subcontractor_name') or '').strip()
            elif self.instance is not None:
                name = str(getattr(self.instance, 'subcontractor_name', '') or '').strip()

            clearing_ref = contractor is None
            existing_ref = getattr(self.instance, 'contractor_ref_id', None) if self.instance else None
            if name and (clearing_ref or (contractor is serializers.empty and not existing_ref)):
                if project_id:
                    try:
                        stakeholder = resolve_active_contractor(project_id=project_id, name=name)
                    except DjangoValidationError as exc:
                        raise serializers.ValidationError(
                            {
                                'contractor_ref': _(
                                    'Select a valid active contractor. Register the contractor on '
                                    'stakeholders (ذینفعان) first.'
                                )
                            }
                        ) from exc
                    attrs['contractor_ref'] = stakeholder
                    attrs['subcontractor_name'] = stakeholder.name
                else:
                    raise serializers.ValidationError(
                        {
                            'contractor_ref': _(
                                'Select a valid active contractor. Register the contractor on '
                                'stakeholders (ذینفعان) first.'
                            )
                        }
                    )

        # Synchronous physical progress measurement validation (FR-007, FR-008, FR-009, FR-010)
        activity = attrs.get('activity_ref')
        if activity is None and self.instance:
            activity = self.instance.activity_ref

        if activity is not None:
            resolved_project_id = project_id or getattr(activity, 'project_id', None)
            from schedule.models import MeasurementMethod
            from schedule.services.measurement_service import (
                effective_total_quantity,
                exceeds_quantity_ceiling,
                get_current_approved_version,
                normalize_method,
            )
            from schedule.services.report_measurement_gate import (
                convert_quantity_to_basis_unit,
            )

            version = get_current_approved_version(activity)
            if version is None:
                raise serializers.ValidationError(
                    serializers.ErrorDetail(
                        'روش اندازه‌گیری این فعالیت هنوز تأیید نشده است.',
                        code='measurement_not_approved',
                    )
                )

            qty = attrs.get('quantity')
            if qty is None and self.instance:
                qty = self.instance.quantity
            row_unit = attrs.get('unit') if 'unit' in attrs else getattr(self.instance, 'unit', None)

            if normalize_method(version.method) == MeasurementMethod.QUANTITY_BASED:
                qty_dec = Decimal(str(qty)) if qty is not None else Decimal('0')
                converted_qty, expected_display = convert_quantity_to_basis_unit(
                    qty_dec, row_unit, activity, version,
                )
                if converted_qty is None:
                    raise serializers.ValidationError(
                        serializers.ErrorDetail(
                            f'واحد واردشده («{row_unit}») با واحد مصوب روش اندازه‌گیری '
                            f'(«{expected_display}») سازگار نیست.',
                            code='measurement_unit_mismatch',
                        )
                    )
                if converted_qty > 0:
                    effective = effective_total_quantity(activity, version)
                    if effective is not None and effective > 0:
                        from field_reports.models import DailyReportActivity, ReportStatus

                        current_report_date = getattr(report, 'report_date', None)
                        scope_filter = Q(report__status=ReportStatus.APPROVED)
                        if report is not None:
                            scope_filter |= Q(report=report)
                        elif current_report_date is not None:
                            scope_filter |= Q(report__report_date=current_report_date)

                        prior_qs = DailyReportActivity.objects.filter(
                            report__project_id=resolved_project_id,
                            report__is_deleted=False,
                            report__is_current=True,
                            activity_ref=activity,
                            is_deleted=False,
                            quantity_measured=True,
                        ).filter(scope_filter)
                        if self.instance and self.instance.pk:
                            prior_qs = prior_qs.exclude(pk=self.instance.pk)

                        existing_cum = Decimal('0')
                        for prior_row in prior_qs.only('quantity', 'unit'):
                            if prior_row.quantity is None:
                                continue
                            prior_conv, _expected_unit = convert_quantity_to_basis_unit(
                                Decimal(str(prior_row.quantity)), prior_row.unit, activity, version,
                            )
                            existing_cum += prior_conv if prior_conv is not None else Decimal(str(prior_row.quantity))
                        proposed_cum = existing_cum + converted_qty
                        if exceeds_quantity_ceiling(proposed_cum, effective):
                            raise serializers.ValidationError(
                                serializers.ErrorDetail(
                                    'مجموع پیشرفت نمی‌تواند از ۱۰۰٪ بیشتر شود؛ لطفاً مقادیر اصلاح شوند',
                                    code='progress_exceeds_100',
                                )
                            )

        return attrs

    def to_representation(self, instance):
        data = super().to_representation(instance)
        from schedule.services.report_measurement_gate import (
            evaluate_daily_report_measurement_readiness,
            evaluate_single_row_readiness,
        )

        readiness_map = self.context.get('_daily_measurement_readiness_map')
        if readiness_map is None:
            report = self.context.get('report') or getattr(instance, 'report', None)
            if report is not None:
                readiness_map, _ = evaluate_daily_report_measurement_readiness(report)
                self.context['_daily_measurement_readiness_map'] = readiness_map
        row_key = str(getattr(instance, 'id', id(instance)))
        readiness = (
            readiness_map[row_key]
            if readiness_map and row_key in readiness_map
            else evaluate_single_row_readiness(instance, scope='daily_report')
        )
        data.update(readiness)
        return data


def _redact_wage_fields(instance, data, context, field_names):
    """Strip wage/rate fields unless caller has explicit project ``view_wage``."""
    from permissions.project import member_has_codename

    request = context.get('request') if context else None
    user = getattr(request, 'user', None)
    if getattr(user, 'is_authenticated', False):
        project_id = getattr(instance, 'project_id', None)
        if project_id is None and getattr(instance, 'report_id', None):
            project_id = instance.report.project_id
        if project_id is not None:
            flags = context.setdefault('_can_view_report_wages', {})
            if project_id not in flags:
                flags[project_id] = member_has_codename(user, project_id, 'view_wage')
            if flags[project_id]:
                return data

    for field in field_names:
        data.pop(field, None)
    return data


class DailyReportLaborSerializer(serializers.ModelSerializer):
    total_count = serializers.IntegerField(read_only=True)
    present_count = serializers.IntegerField(source='total_count', read_only=True)
    leave_count = serializers.SerializerMethodField()
    man_hours = serializers.SerializerMethodField()
    man_hours_unknown = serializers.SerializerMethodField()
    title_code = serializers.SerializerMethodField()
    display_order = serializers.SerializerMethodField()
    source_count = serializers.SerializerMethodField()
    has_multiple_sources = serializers.SerializerMethodField()
    per_unit_breakdown = serializers.SerializerMethodField()
    provenance = serializers.SerializerMethodField()

    class Meta:
        model = DailyReportLabor
        fields = [
            'id',
            'labor_category',
            'job_title',
            'custom_title',
            'contractor_ref',
            'contractor_name',
            'title_code',
            'display_order',
            'present_count',
            'leave_count',
            'shift_1_count',
            'shift_2_count',
            'shift_3_count',
            'total_count',
            'work_hours',
            'overtime_hours',
            'man_hours',
            'man_hours_unknown',
            'daily_rate',
            'absence_count',
            'source_set_complete',
            'source_count',
            'has_multiple_sources',
            'per_unit_breakdown',
            'source_sub_report',
            'source_discipline',
            'is_derived',
            'provenance',
        ]
        read_only_fields = [
            'id',
            'title_code',
            'display_order',
            'present_count',
            'leave_count',
            'total_count',
            'man_hours',
            'man_hours_unknown',
            'source_set_complete',
            'source_count',
            'has_multiple_sources',
            'per_unit_breakdown',
            'source_sub_report',
            'source_discipline',
            'is_derived',
            'provenance',
        ]
        extra_kwargs = {'absence_count': {'required': False, 'allow_null': True}}

    def _effective_config(self, obj):
        cache = self.context.setdefault('_labor_config_cache', {})
        project_id = getattr(obj, 'project_id', None) or (
            getattr(obj.report, 'project_id', None) if getattr(obj, 'report_id', None) else None
        )
        report_date = getattr(obj, 'report_date', None) or (
            getattr(obj.report, 'report_date', None) if getattr(obj, 'report_id', None) else None
        )
        if not project_id or not report_date:
            return None
        key = (str(project_id), str(report_date))
        if key not in cache:
            report = getattr(obj, 'report', None)
            if report is not None and getattr(report, 'reporting_configuration_id', None):
                cache[key] = report.reporting_configuration
            else:
                from field_reports.services.daily_report_aggregation import (
                    resolve_project_reporting_configuration,
                )

                cache[key] = resolve_project_reporting_configuration(project_id, report_date)
        return cache[key]

    def _resolved_title(self, obj):
        config = self._effective_config(obj)
        if config is None:
            return None
        from project_templates.services import get_labor_title_resolution, match_labor_title

        cache = self.context.setdefault('_labor_title_resolution', {})
        if config.pk not in cache:
            cache[config.pk] = get_labor_title_resolution(config, initialize=False)
        titles, project_codes = cache[config.pk]
        return match_labor_title(titles, project_codes, obj.job_title)

    def get_leave_count(self, obj) -> int:
        return int(obj.absence_count or 0)

    def get_title_code(self, obj) -> str:
        resolved = self._resolved_title(obj)
        return resolved.title_code if resolved else ''

    def get_display_order(self, obj) -> int:
        resolved = self._resolved_title(obj)
        return resolved.display_order if resolved else 0

    def _worked_shifts(self, obj):
        report = getattr(obj, 'report', None)
        if report is None:
            return []
        cache = self.context.setdefault('_worked_shifts_cache', {})
        key = str(report.id)
        if key not in cache:
            cache[key] = list(report.worked_shifts.all())
        return cache[key]

    def get_man_hours(self, obj) -> str | None:
        from field_reports.services.man_hours import compute_report_labor_man_hours

        val = compute_report_labor_man_hours(
            getattr(obj, 'report', None),
            shift_1_count=obj.shift_1_count or 0,
            shift_2_count=obj.shift_2_count or 0,
            shift_3_count=obj.shift_3_count or 0,
            total_count=getattr(obj, 'total_count', None),
            overtime_hours=obj.overtime_hours,
            worked_shifts=self._worked_shifts(obj),
        )
        return f"{val:.2f}" if val is not None else None

    def get_man_hours_unknown(self, obj) -> bool:
        return self.get_man_hours(obj) is None

    def _sources(self, obj):
        from field_reports.models import DailyReportDerivedSource

        if not obj.report_id:
            return []
        cache = self.context.get('_provenance_cache', {})
        if str(obj.report_id) in cache:
            return cache[str(obj.report_id)].get(('labor', str(obj.id)), [])
        row_cache = self.context.setdefault('_labor_sources_cache', {})
        key = str(obj.id)
        if key not in row_cache:
            row_cache[key] = list(DailyReportDerivedSource.objects.filter(
                daily_report_id=obj.report_id, derived_kind='labor', derived_row_id=key,
            ).order_by('ordinal', 'id'))
        return row_cache[key]

    def get_source_count(self, obj) -> int:
        return len(self._sources(obj))

    def get_has_multiple_sources(self, obj) -> bool:
        return len(self._sources(obj)) > 1

    def get_per_unit_breakdown(self, obj) -> list[dict]:
        from field_reports.services.daily_report_aggregation import _shift_counts_for_derived_attendance
        from field_reports.services.man_hours import compute_report_labor_man_hours

        sources = self._sources(obj)
        if not sources:
            return []
        worked_shifts = self._worked_shifts(obj)
        report = obj.report
        breakdown = []
        for source in sources:
            snapshot = source.contribution_snapshot
            present = int(source.contribution_value) if source.contribution_value is not None else None
            overtime = snapshot.get('overtime_hours')
            hours = None
            if present is not None and overtime is not None:
                s1, s2, s3 = _shift_counts_for_derived_attendance(present, worked_shifts)
                hours = compute_report_labor_man_hours(
                    report,
                    shift_1_count=s1,
                    shift_2_count=s2,
                    shift_3_count=s3,
                    total_count=present,
                    overtime_hours=overtime,
                    worked_shifts=worked_shifts,
                )
            breakdown.append({
                'source_unit': source.source_unit,
                'source_report_id': str(source.source_report_id_snapshot),
                'source_report_version': source.source_report_version,
                'source_row_id': source.source_row_id,
                'present_count': present,
                'leave_count': snapshot.get('leave_count'),
                'overtime_hours': overtime,
                'man_hours': f"{hours:.2f}" if hours is not None else None,
                'man_hours_unknown': hours is None,
                'contractor_ref': snapshot.get('contractor_ref'),
                'contractor_name': snapshot.get('contractor_name'),
            })
        return breakdown

    def get_provenance(self, obj):
        return _build_provenance_list(obj, 'labor', self.context)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        return _redact_wage_fields(instance, data, self.context, ('daily_rate',))


class BaseEquipmentEntrySerializer(serializers.ModelSerializer):
    class Meta:
        fields = [
            'id',
            'equipment',
            'equipment_name',
            'equipment_ref',
            'shift',
            'status',
            'ownership_type',
            'work_start',
            'work_end',
            'repair_hours',
            'idle_hours',
            'idle_reason',
            'productive_hours',
            'hourly_rate',
            'fuel_cost',
            'activity_ref',
            'notes',
        ]
        read_only_fields = ['id']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        return _redact_wage_fields(
            instance, data, self.context, ('hourly_rate', 'fuel_cost'),
        )


class DailyReportEquipmentSerializer(BaseEquipmentEntrySerializer):
    class Meta(BaseEquipmentEntrySerializer.Meta):
        model = DailyReportEquipment


class DailyReportMachineryRowSerializer(serializers.ModelSerializer):
    equipment_code = serializers.SerializerMethodField()
    equipment_name = serializers.SerializerMethodField()
    stoppage_reason = serializers.SerializerMethodField()
    stoppage_reason_label = serializers.SerializerMethodField()
    stoppage_reason_label_fa = serializers.SerializerMethodField()
    has_conflict = serializers.SerializerMethodField()
    provenance = serializers.SerializerMethodField()

    class Meta:
        model = DailyReportMachineryRow
        fields = [
            'id',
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
            'stoppage_reason',
            'stoppage_reason_label',
            'stoppage_reason_label_fa',
            'conflict_flags',
            'has_conflict',
            'source_sub_report',
            'source_discipline',
            'is_derived',
            'provenance',
        ]
        read_only_fields = fields

    def get_has_conflict(self, obj) -> bool:
        return bool(getattr(obj, 'conflict_flags', None))

    def get_equipment_code(self, obj) -> str | None:
        ref = getattr(obj, 'equipment_ref', None)
        report = getattr(obj, 'report', None)
        if ref is None or (report is not None and getattr(ref, 'project_id', None) not in (report.project_id, None)):
            return None
        return getattr(ref, 'equipment_code', None)

    def get_equipment_name(self, obj) -> str | None:
        ref = getattr(obj, 'equipment_ref', None)
        report = getattr(obj, 'report', None)
        if ref is None or (report is not None and getattr(ref, 'project_id', None) not in (report.project_id, None)):
            return None
        return getattr(ref, 'equipment_name', None)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        report = getattr(instance, 'report', None)
        if report is not None:
            ref = getattr(instance, 'equipment_ref', None)
            if ref is not None and getattr(ref, 'project_id', None) not in (report.project_id, None):
                data['equipment_ref'] = None
        return data

    def _effective_config(self, obj):
        cache = self.context.setdefault('_machinery_config_cache', {})
        report = getattr(obj, 'report', None)
        if report is None:
            return None
        key = str(report.id)
        if key not in cache:
            if getattr(report, 'reporting_configuration_id', None):
                cache[key] = report.reporting_configuration
            else:
                from field_reports.services.daily_report_aggregation import (
                    resolve_project_reporting_configuration,
                )

                cache[key] = resolve_project_reporting_configuration(
                    report.project_id, report.report_date,
                )
        return cache[key]

    def _resolve_reason(self, obj):
        code = (getattr(obj, 'stoppage_reason_code', None) or '').strip()
        if not code:
            return None
        config = self._effective_config(obj)
        entry = None
        if config is not None:
            catalogs = self.context.setdefault('_machinery_stoppage_reasons', {})
            if config.pk not in catalogs:
                catalogs[config.pk] = {
                    reason.reason_code: reason for reason in config.stoppage_reasons.all()
                }
            entry = catalogs[config.pk].get(code)
        if entry is not None:
            return {
                'code': entry.reason_code,
                'label': entry.reason_label or entry.reason_code,
                'label_fa': entry.reason_label_fa or entry.reason_label or entry.reason_code,
            }
        return {
            'code': code,
            'label': code,
            'label_fa': code,
        }

    def get_stoppage_reason(self, obj) -> dict | None:
        return self._resolve_reason(obj)

    def get_stoppage_reason_label(self, obj) -> str:
        resolved = self._resolve_reason(obj)
        return resolved['label'] if resolved else ''

    def get_stoppage_reason_label_fa(self, obj) -> str:
        resolved = self._resolve_reason(obj)
        return resolved['label_fa'] if resolved else ''

    def get_provenance(self, obj):
        return _build_provenance_list(obj, 'machinery', self.context)



class DailyReportMaterialSerializer(serializers.ModelSerializer):
    quantity = serializers.DecimalField(max_digits=18, decimal_places=4, required=False, allow_null=True)
    material_code = serializers.SerializerMethodField()
    material_name = serializers.SerializerMethodField()
    receipt_evidence = serializers.SerializerMethodField()
    quantity_is_unknown = serializers.SerializerMethodField()
    provenance = serializers.SerializerMethodField()

    class Meta:
        model = DailyReportMaterial
        fields = [
            'id',
            'material_ref',
            'material_code',
            'material_name',
            'material_description',
            'quantity',
            'quantity_is_unknown',
            'unit_cost',
            'unit',
            'transaction_type',
            'consumption_location',
            'supplier',
            'warehouse_document_reference',
            'receipt_resolved',
            'receipt_evidence',
            'reconciliation_status',
            'reconciliation_reason',
            'reconciliation_document_id',
            'reconciliation_document_quantity',
            'reconciliation_document_unit',
            'reconciliation_checked_at',
            'activity_ref',
            'notes',
            'source_sub_report',
            'source_discipline',
            'is_derived',
            'provenance',
        ]
        read_only_fields = [
            'id',
            'material_code',
            'material_name',
            'quantity_is_unknown',
            'receipt_resolved',
            'receipt_evidence',
            'reconciliation_status',
            'reconciliation_reason',
            'reconciliation_document_id',
            'reconciliation_document_quantity',
            'reconciliation_document_unit',
            'reconciliation_checked_at',
            'source_sub_report',
            'source_discipline',
            'is_derived',
            'provenance',
        ]

    def get_quantity_is_unknown(self, obj) -> bool:
        return getattr(obj, 'quantity', None) is None

    def _scoped_report_material_cache(self, report):
        cache = self.context.setdefault('_scoped_material_cache', {})
        key = str(report.id)
        if key not in cache:
            entries = list(report.material_entries.all())
            mat_ids = {r.material_ref_id for r in entries if r.material_ref_id}
            act_ids = {r.activity_ref_id for r in entries if r.activity_ref_id}
            sub_ids = {r.source_sub_report_id for r in entries if r.source_sub_report_id}
            from field_reports.services.material_reconciliation import scoped_warehouse_snapshot_document_ids

            sub_ids.update(
                report.derived_sources.filter(derived_kind='material').values_list(
                    'source_report_id_snapshot', flat=True,
                )
            )

            valid_mats = {}
            if mat_ids:
                from django.db.models import Q
                from resources.models import Material

                for m in Material.objects.filter(
                    Q(project_id=report.project_id) | Q(project_id__isnull=True),
                    id__in=mat_ids,
                ):
                    valid_mats[str(m.id)] = m

            valid_acts = set()
            if act_ids:
                from projects.models import Activity

                valid_acts = {
                    str(pk)
                    for pk in Activity.objects.filter(
                        id__in=act_ids, project_id=report.project_id,
                    ).values_list('id', flat=True)
                }

            valid_subs = set()
            if sub_ids:
                from sub_reports.models import DisciplineSubReport

                valid_subs = {
                    str(pk)
                    for pk in DisciplineSubReport.all_objects.filter(
                        id__in=sub_ids, project_id=report.project_id,
                    ).values_list('id', flat=True)
                }

            cache[key] = {
                'mats': valid_mats,
                'acts': valid_acts,
                'subs': valid_subs,
                'docs': scoped_warehouse_snapshot_document_ids(report.project_id, entries),
            }
        return cache[key]

    def _scoped_material_ref(self, obj):
        if not getattr(obj, 'material_ref_id', None):
            return None
        report = getattr(obj, 'report', None)
        if report is not None:
            return self._scoped_report_material_cache(report)['mats'].get(str(obj.material_ref_id))
        return getattr(obj, 'material_ref', None)

    def get_material_code(self, obj) -> str | None:
        ref = self._scoped_material_ref(obj)
        return getattr(ref, 'material_code', None) if ref is not None else None

    def get_material_name(self, obj) -> str | None:
        ref = self._scoped_material_ref(obj)
        return getattr(ref, 'material_name', None) if ref is not None else None

    def to_representation(self, instance):
        data = super().to_representation(instance)
        report = getattr(instance, 'report', None)
        if report is not None:
            scoped = self._scoped_report_material_cache(report)
            if getattr(instance, 'material_ref_id', None) and str(instance.material_ref_id) not in scoped['mats']:
                data['material_ref'] = None
            if getattr(instance, 'activity_ref_id', None) and str(instance.activity_ref_id) not in scoped['acts']:
                data['activity_ref'] = None
            if getattr(instance, 'source_sub_report_id', None) and str(instance.source_sub_report_id) not in scoped['subs']:
                data['source_sub_report'] = None
                data['source_discipline'] = ''
            from field_reports.services.material_reconciliation import stored_warehouse_evidence

            evidence = stored_warehouse_evidence(instance, scoped['docs'])
            data.update({
                'reconciliation_status': evidence.status,
                'reconciliation_reason': evidence.reason,
                'reconciliation_document_id': evidence.document_id,
                'reconciliation_document_quantity': (
                    f'{evidence.document_qty:.4f}' if evidence.document_qty is not None else None
                ),
                'reconciliation_document_unit': evidence.document_unit or '',
                'receipt_resolved': evidence.receipt_resolved,
            })
            if evidence.receipt_resolved is False and data['transaction_type'] == 'receipt':
                data['receipt_evidence'] = 'unresolved_reference'
        return data

    def get_receipt_evidence(self, obj) -> str | None:
        if getattr(obj, 'transaction_type', None) != 'receipt':
            return None
        return 'resolved' if getattr(obj, 'receipt_resolved', None) is True else 'unresolved_reference'

    def get_provenance(self, obj):
        sources = _build_provenance_list(obj, 'material', self.context)
        if not sources or not obj.report_id:
            return sources
        scoped_sources = self._scoped_report_material_cache(obj.report)['subs']
        return [source for source in sources if source['report_id'] in scoped_sources]

    def validate_quantity(self, value):
        if value is not None and value < 0:
            raise serializers.ValidationError(
                'مقدار مصالح نمی‌تواند منفی باشد (مقدار صفر یا بزرگ‌تر مجاز است)',
                code='quantity_must_be_positive',
            )
        return value


class DailyReportConcreteLogSerializer(serializers.ModelSerializer):
    provenance = serializers.SerializerMethodField()
    qc_details = serializers.SerializerMethodField()

    class Meta:
        model = DailyReportConcreteLog
        fields = [
            'id',
            'concrete_description',
            'volume_m3',
            'activity_ref',
            'zone',
            'block',
            'floor',
            'notes',
            'structural_element',
            'parcel',
            'batching_plant',
            'truck_delivery_note_number',
            'lab_sample_code',
            'sampling_state',
            'test_sheet_count',
            'qc_inspection',
            'qc_link',
            'qc_details',
            'source_sub_report',
            'source_discipline',
            'is_derived',
            'provenance',
        ]
        read_only_fields = [
            'id', 'source_sub_report', 'source_discipline', 'is_derived', 'provenance', 'qc_link',
        ]
        extra_kwargs = {'volume_m3': {'min_value': Decimal('0.001')}}

    qc_link = serializers.SerializerMethodField()

    def get_qc_link(self, obj):
        if not obj.qc_inspection_id or not self._may_view_qc(obj):
            return None
        inspection = obj.qc_inspection
        if inspection.is_deleted or inspection.project_id != obj.report.project_id:
            return None
        return {
            'id': str(obj.qc_inspection_id),
            'href': f'/api/v1/projects/{obj.report.project_id}/inspections/{obj.qc_inspection_id}/',
        }

    def _may_view_qc(self, obj):
        from permissions.project import active_member_has_codename

        request = self.context.get('request')
        project_id = obj.report.project_id
        flags = self.context.setdefault('_can_view_report_qc', {})
        if project_id not in flags:
            flags[project_id] = active_member_has_codename(getattr(request, 'user', None), project_id, 'view_reports')
        return flags[project_id]

    def get_qc_details(self, obj):
        if not self._may_view_qc(obj):
            return None
        root = f'/api/v1/projects/{obj.report.project_id}/daily-reports/{obj.report_id}/'
        return {
            'batching_plant': obj.batching_plant or None,
            'truck_mixer': None,
            'lab_sheet_number': None,
            'slump': None,
            'result_28_day_href': None,
            'detail_href': root,
            'source_href': f'{root}provenance/concrete/{obj.pk}/' if obj.is_derived else None,
            'omission_reason': 'detail_only_or_no_verified_source',
        }

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if data['qc_link'] is None:
            data['qc_inspection'] = None
        if data['qc_details'] is None:
            data['batching_plant'] = ''
        return data

    def get_provenance(self, obj):
        return _build_provenance_list(obj, 'concrete', self.context)


class BaseLaborCampEntrySerializer(serializers.ModelSerializer):
    class Meta:
        fields = [
            'id',
            'connex_number',
            'subcontractor_name',
            'contractor_ref',
            'total_residents',
            'present_count',
            'on_leave_count',
            'capacity',
        ]
        read_only_fields = ['id']
        extra_kwargs = {
            'subcontractor_name': {'required': False, 'allow_blank': True},
            'contractor_ref': {'required': False, 'allow_null': True},
        }

    def validate(self, attrs):
        attrs = super().validate(attrs)
        from django.core.exceptions import ValidationError as DjangoValidationError
        from projects.contractor_utils import resolve_active_contractor

        report = getattr(self.instance, 'report', None)
        if report is None:
            report = self.context.get('report')
        project_id = (
            getattr(report, 'project_id', None)
            or getattr(self.instance, 'project_id', None)
            or self.context.get('project_id')
        )

        contractor = attrs.get('contractor_ref', serializers.empty)
        if contractor is not serializers.empty and contractor is not None and project_id:
            try:
                stakeholder = resolve_active_contractor(
                    project_id=project_id,
                    contractor_id=getattr(contractor, 'pk', contractor),
                )
            except DjangoValidationError as exc:
                raise serializers.ValidationError(
                    getattr(
                        exc,
                        'message_dict',
                        {'contractor_ref': list(exc.messages)},
                    )
                ) from exc
            attrs['contractor_ref'] = stakeholder
            attrs['subcontractor_name'] = stakeholder.name
            return attrs

        name = ''
        if 'subcontractor_name' in attrs:
            name = str(attrs.get('subcontractor_name') or '').strip()
        elif self.instance is not None:
            name = str(getattr(self.instance, 'subcontractor_name', '') or '').strip()

        clearing_ref = contractor is None
        existing_ref = getattr(self.instance, 'contractor_ref_id', None) if self.instance else None
        needs_resolve = clearing_ref or (
            contractor is serializers.empty and not existing_ref
        )

        if needs_resolve:
            if name and project_id:
                try:
                    stakeholder = resolve_active_contractor(
                        project_id=project_id, name=name
                    )
                except DjangoValidationError as exc:
                    raise serializers.ValidationError(
                        {
                            'contractor_ref': _(
                                'Select a valid active contractor. Register the contractor on '
                                'stakeholders (ذینفعان) first.'
                            )
                        }
                    ) from exc
                attrs['contractor_ref'] = stakeholder
                attrs['subcontractor_name'] = stakeholder.name
                return attrs
            if self.instance is None:
                raise serializers.ValidationError(
                    {'contractor_ref': _('This field is required.')}
                )
            if name:
                raise serializers.ValidationError(
                    {
                        'contractor_ref': _(
                            'Select a valid active contractor. Register the contractor on '
                            'stakeholders (ذینفعان) first.'
                        )
                    }
                )

        if name:
            attrs['subcontractor_name'] = name
        return attrs


class DailyReportLaborCampSerializer(BaseLaborCampEntrySerializer):
    class Meta(BaseLaborCampEntrySerializer.Meta):
        model = DailyReportLaborCamp


class DailyReportGeneralActivitySerializer(serializers.ModelSerializer):
    provenance = serializers.SerializerMethodField()

    class Meta:
        model = DailyReportGeneralActivity
        fields = [
            'id', 'row_number', 'activity_description', 'location', 'quantity',
            'unit', 'notes', 'source_sub_report', 'source_discipline',
            'is_derived', 'provenance',
        ]
        read_only_fields = fields

    def get_provenance(self, obj):
        return _build_provenance_list(obj, 'general_activity', self.context)


class DailyReportVisitSerializer(serializers.ModelSerializer):
    provenance = serializers.SerializerMethodField()

    class Meta:
        model = DailyReportVisit
        fields = [
            'id', 'row_number', 'text', 'source_sub_report', 'source_discipline',
            'is_derived', 'provenance',
        ]
        read_only_fields = fields

    def get_provenance(self, obj):
        return _build_provenance_list(obj, 'visit', self.context)


class DailyReportIncidentSerializer(serializers.ModelSerializer):
    due_date = JalaliDateField(required=False, allow_null=True)
    provenance = serializers.SerializerMethodField()

    class Meta:
        model = DailyReportIncident
        fields = [
            'id',
            'incident_type',
            'description',
            'corrective_action',
            'follow_up_owner_user',
            'follow_up_owner_name',
            'due_date',
            'severity',
            'notification_id',
            'row_number',
            'source_report',
            'source_row_id',
            'provenance',
        ]
        read_only_fields = [
            'id', 'notification_id', 'row_number', 'source_report', 'source_row_id',
            'provenance',
        ]

    def get_provenance(self, obj):
        # Incident rows predate the generic ``is_derived`` flag; their source
        # report is the authoritative marker for summary-derived form.
        kind = 'hse_incident' if obj.incident_type == 'safety' else 'issue'
        return _build_provenance_list(
            obj, kind, self.context, allow_source_report=True,
        )


# ---------------------------------------------------------------------------
# Daily report header / detail
# ---------------------------------------------------------------------------


def _user_name(user):
    if not user:
        return None
    full = getattr(user, 'get_full_name', lambda: '')() or ''
    return full or getattr(user, 'username', None)


class ObservedShiftDateTimeField(serializers.DateTimeField):
    def enforce_timezone(self, value):
        if is_naive(value):
            raise serializers.ValidationError(_('Include the UTC offset for an observed shift timestamp.'))
        return super().enforce_timezone(value)


class WorkedShiftInputSerializer(serializers.Serializer):
    shift_id = serializers.ChoiceField(choices=(1, 2, 3))
    actual_start_at = ObservedShiftDateTimeField(required=False, allow_null=True, default=None)
    actual_end_at = ObservedShiftDateTimeField(required=False, allow_null=True, default=None)
    actual_duration_hours = serializers.DecimalField(
        max_digits=5, decimal_places=2, required=False, allow_null=True, default=None,
        validators=[MinValueValidator(Decimal('0.01')), MaxValueValidator(24)],
    )

    def validate(self, attrs):
        start = attrs.get('actual_start_at')
        end = attrs.get('actual_end_at')
        if start is not None and end is not None and end < start:
            raise serializers.ValidationError({'actual_end_at': _('The observed end must be at or after the observed start.')})
        return attrs


class DailyReportHeaderSerializer(serializers.ModelSerializer):
    """Create / update of header fields only."""

    report_id = serializers.UUIDField(source='id', read_only=True)
    report_date = JalaliDateField()
    worked_shifts = WorkedShiftInputSerializer(many=True, required=False, write_only=True, max_length=3)

    class Meta:
        model = DailyReport
        fields = [
            'report_id',
            'report_date',
            'shift',
            'worked_shifts',
            'work_front',
            'location_notes',
            'weather_condition',
            'temp_max',
            'temp_min',
            'site_status',
            'inactivity_reason',
            'weather_impact_notes',
            'general_notes',
            'management_opinion',
            'weather_override',
            'site_status_override',
            'local_id',
            'synced_from_offline',
        ]

    def validate_worked_shifts(self, entries):
        if len({item['shift_id'] for item in entries}) != len(entries):
            raise serializers.ValidationError(_('Each worked shift may be recorded only once.'))
        return entries

    @transaction.atomic
    def update(self, instance, validated_data):
        shifts = validated_data.pop('worked_shifts', None)
        instance = super().update(instance, validated_data)
        if shifts is not None:
            instance.worked_shifts.exclude(shift_id__in=[entry['shift_id'] for entry in shifts]).delete()
            for entry in shifts:
                values = {field: entry.get(field) for field in (
                    'actual_start_at', 'actual_end_at', 'actual_duration_hours',
                )}
                DailyReportWorkedShift.objects.update_or_create(
                    report=instance, shift_id=entry['shift_id'], defaults=values,
                )
            from field_reports.services.daily_report_aggregation import sync_derived_labor_work_hours
            sync_derived_labor_work_hours(instance)
        return instance

    def validate(self, attrs):
        temp_min = attrs.get('temp_min', getattr(self.instance, 'temp_min', None))
        temp_max = attrs.get('temp_max', getattr(self.instance, 'temp_max', None))
        if temp_min is not None and temp_max is not None and temp_max < temp_min:
            raise serializers.ValidationError(
                {'temp_max': [ErrorDetail('حداکثر دما باید بزرگتر یا مساوی حداقل دما باشد.', code='temp_max_must_be_gte_temp_min')]},
            )
        site_status = attrs.get('site_status', getattr(self.instance, 'site_status', None))
        inactivity_reason = attrs.get('inactivity_reason', getattr(self.instance, 'inactivity_reason', ''))
        if site_status == 'inactive' and not inactivity_reason:
            raise serializers.ValidationError(
                {'inactivity_reason': [ErrorDetail('در صورت تعطیلی کارگاه، انتخاب علت الزامی است.', code='inactivity_reason_required')]},
            )
        if site_status == 'active':
            attrs['inactivity_reason'] = ''
        return attrs


class DailyReportDetailSerializer(serializers.ModelSerializer):
    report_id = serializers.UUIDField(source='id', read_only=True)
    report_date = JalaliDateField()
    day_of_week = serializers.SerializerMethodField()
    weather_condition_label = serializers.SerializerMethodField()
    site_status_label = serializers.CharField(source='get_site_status_display', read_only=True)
    inactivity_reason_label = serializers.SerializerMethodField()
    status_label = serializers.SerializerMethodField()
    is_locked = serializers.BooleanField(read_only=True)
    pending_correction_report_id = serializers.SerializerMethodField()
    status_label_key = serializers.SerializerMethodField()
    prepared_by_name = serializers.SerializerMethodField()
    submitted_by_name = serializers.SerializerMethodField()
    reviewed_by_name = serializers.SerializerMethodField()
    approved_by_name = serializers.SerializerMethodField()
    supersedes = serializers.UUIDField(source='supersedes_id', read_only=True, allow_null=True)

    activities = serializers.SerializerMethodField()
    labor = serializers.SerializerMethodField()
    labor_summary = serializers.SerializerMethodField()
    equipment = serializers.SerializerMethodField()
    machinery_rows = serializers.SerializerMethodField()
    machinery = serializers.SerializerMethodField()
    materials = serializers.SerializerMethodField()
    materials_summary = serializers.SerializerMethodField()
    concrete_logs = serializers.SerializerMethodField()
    labor_camp = serializers.SerializerMethodField()
    incidents = serializers.SerializerMethodField()
    general_activities = serializers.SerializerMethodField()
    visits = serializers.SerializerMethodField()
    issues = serializers.SerializerMethodField()
    hse_incidents = serializers.SerializerMethodField()
    attachment_counts = serializers.SerializerMethodField()
    aggregation = serializers.SerializerMethodField()
    measurement_approval_blockers = serializers.SerializerMethodField()

    class Meta:
        model = DailyReport
        fields = [
            'report_id',
            'report_date',
            'day_of_week',
            'shift',
            'work_front',
            'location_notes',
            'weather_condition',
            'weather_condition_label',
            'temp_max',
            'temp_min',
            'site_status',
            'site_status_label',
            'inactivity_reason',
            'inactivity_reason_label',
            'weather_impact_notes',
            'general_notes',
            'management_opinion',
            'weather_override',
            'site_status_override',
            'is_auto_summary',
            'aggregated_at',
            'aggregation',
            'status',
            'status_label',
            'is_locked',
            'status_label_key',
            'lineage_id',
            'version_number',
            'supersedes',
            'is_current',
            'pending_correction_report_id',
            'prepared_by',
            'prepared_by_name',
            'submitted_by',
            'submitted_by_name',
            'reviewed_by',
            'reviewed_by_name',
            'approved_by',
            'approved_by_name',
            'submitted_at',
            'reviewed_at',
            'approved_at',
            'rejection_reason',
            'synced_from_offline',
            'local_id',
            'created_at',
            'updated_at',
            'activities',
            'labor',
            'labor_summary',
            'equipment',
            'machinery_rows',
            'machinery',
            'materials',
            'materials_summary',
            'concrete_logs',
            'labor_camp',
            'incidents',
            'general_activities',
            'visits',
            'issues',
            'hse_incidents',
            'attachment_counts',
            'measurement_approval_blockers',
        ]

    def get_measurement_approval_blockers(self, obj):
        from schedule.services.report_measurement_gate import (
            evaluate_daily_report_measurement_readiness,
        )

        readiness_map, blockers = evaluate_daily_report_measurement_readiness(obj)
        self.context['_daily_measurement_readiness_map'] = readiness_map
        return blockers

    def get_pending_correction_report_id(self, obj):
        from field_reports.models import DailyReportCorrectionRequest, ReportStatus
        from field_reports.services.correction_service import OPEN_CORRECTION_STATUSES
        from permissions.project import active_member_has_codename

        request = self.context.get('request')
        if (
            request is None or obj.status != ReportStatus.APPROVED or obj.is_current
            or not active_member_has_codename(request.user, obj.project_id, 'edit_reports')
        ):
            return None
        pending_id = DailyReportCorrectionRequest.objects.filter(
            project_id=obj.project_id, source_report=obj, status__in=OPEN_CORRECTION_STATUSES,
            is_deleted=False, result_report__is_current=True, result_report__is_deleted=False,
        ).values_list('result_report_id', flat=True).first()
        return str(pending_id) if pending_id else None

    def get_aggregation(self, obj):
        from field_reports.services.daily_report_aggregation import build_aggregation_meta

        return build_aggregation_meta(obj.project_id, obj.report_date, report=obj)

    def get_status_label(self, obj):
        if obj.status == 'approved':
            return 'قفل‌شده'
        return obj.get_status_display()

    def get_status_label_key(self, obj):
        if obj.status == 'approved':
            return 'dailyReport.status.locked'
        return f'dailyReport.status.{obj.status}'

    def get_day_of_week(self, obj):
        return persian_day_of_week(obj.report_date) if obj.report_date else ''

    def get_weather_condition_label(self, obj):
        if not obj.weather_condition:
            return None
        try:
            return WeatherCondition(obj.weather_condition).label
        except (ValueError, KeyError):
            return obj.weather_condition

    def get_inactivity_reason_label(self, obj):
        if not getattr(obj, 'inactivity_reason', None):
            return None
        try:
            from field_reports.models import InactivityReason
            return InactivityReason(obj.inactivity_reason).label
        except (ValueError, KeyError):
            return obj.inactivity_reason

    def get_prepared_by_name(self, obj):
        return _user_name(obj.prepared_by)

    def get_submitted_by_name(self, obj):
        return _user_name(obj.submitted_by)

    def get_reviewed_by_name(self, obj):
        return _user_name(obj.reviewed_by)

    def get_approved_by_name(self, obj):
        return _user_name(obj.approved_by)

    def _active(self, manager):
        return [item for item in manager.all() if not item.is_deleted]

    def to_representation(self, instance):
        # Batch-preload all DailyReportDerivedSource links for this report in a
        # single query so child row serializers avoid N+1 provenance queries (T060).
        from field_reports.models import DailyReportDerivedSource

        cache = self.context.setdefault('_provenance_cache', {})
        rid = str(instance.pk)
        if rid not in cache:
            by_row: dict[tuple[str, str], list] = {}
            for src in DailyReportDerivedSource.objects.filter(
                daily_report_id=instance.pk,
            ).order_by('ordinal', 'id'):
                by_row.setdefault((src.derived_kind, str(src.derived_row_id)), []).append(src)
            cache[rid] = by_row
        return super().to_representation(instance)

    def get_activities(self, obj):
        return DailyReportActivitySerializer(self._active(obj.activities), many=True, context=self.context).data

    def get_labor(self, obj):
        return DailyReportLaborSerializer(self._active(obj.labor_entries), many=True, context=self.context).data

    def get_labor_summary(self, obj):
        from decimal import Decimal

        rows = DailyReportLaborSerializer(
            self._active(obj.labor_entries), many=True, context=self.context,
        ).data
        sorted_rows = sorted(
            rows,
            key=lambda r: (
                0 if r.get('labor_category') == 'indirect' else 1,
                r.get('display_order') or 0,
                r.get('job_title') or '',
            ),
        )
        indirect_summary = [r for r in sorted_rows if r.get('labor_category') == 'indirect']
        direct_summary = [r for r in sorted_rows if r.get('labor_category') == 'direct']
        overall_summary = indirect_summary + direct_summary

        indirect_total_count = sum(int(r.get('present_count') or 0) for r in indirect_summary)
        direct_total_count = sum(int(r.get('present_count') or 0) for r in direct_summary)
        overall_total_count = indirect_total_count + direct_total_count

        indirect_leave_count = sum(int(r.get('leave_count') or 0) for r in indirect_summary)
        direct_leave_count = sum(int(r.get('leave_count') or 0) for r in direct_summary)
        overall_leave_count = indirect_leave_count + direct_leave_count

        indirect_overtime = sum(
            (Decimal(str(r.get('overtime_hours') or 0)) for r in indirect_summary),
            Decimal('0.00'),
        )
        direct_overtime = sum(
            (Decimal(str(r.get('overtime_hours') or 0)) for r in direct_summary),
            Decimal('0.00'),
        )
        overall_overtime = indirect_overtime + direct_overtime

        worked_shifts = list(obj.worked_shifts.all())
        shifts_complete = bool(
            worked_shifts
            and all(getattr(ws, 'actual_duration_hours', None) is not None for ws in worked_shifts)
        )

        def _sum_man_hours(summary_rows: list[dict]) -> Decimal | None:
            if not summary_rows:
                return Decimal('0.00') if shifts_complete else None
            if any(r.get('man_hours') is None for r in summary_rows):
                return None
            return sum(
                (Decimal(str(r['man_hours'])) for r in summary_rows),
                Decimal('0.00'),
            )

        indirect_mh = _sum_man_hours(indirect_summary)
        direct_mh = _sum_man_hours(direct_summary)
        if not overall_summary:
            overall_mh = Decimal('0.00') if shifts_complete else None
        elif indirect_mh is None or direct_mh is None:
            overall_mh = None
        else:
            overall_mh = indirect_mh + direct_mh

        all_provenance = [
            p for r in overall_summary for p in (r.get('provenance') or [])
        ]

        return {
            'indirect_summary': indirect_summary,
            'direct_summary': direct_summary,
            'overall_summary': overall_summary,
            'totals': {
                'counting_basis': 'row_headcount_sum',
                'indirect_total_count': indirect_total_count,
                'direct_total_count': direct_total_count,
                'overall_total_count': overall_total_count,
                'indirect_leave_count': indirect_leave_count,
                'direct_leave_count': direct_leave_count,
                'overall_leave_count': overall_leave_count,
                'indirect_overtime_hours': f"{indirect_overtime:.2f}",
                'direct_overtime_hours': f"{direct_overtime:.2f}",
                'overall_overtime_hours': f"{overall_overtime:.2f}",
                'indirect_man_hours': f"{indirect_mh:.2f}" if indirect_mh is not None else None,
                'direct_man_hours': f"{direct_mh:.2f}" if direct_mh is not None else None,
                'overall_man_hours': f"{overall_mh:.2f}" if overall_mh is not None else None,
                'man_hours_unknown': overall_mh is None,
                'source_count': len(all_provenance),
                'has_multiple_sources': len(all_provenance) > 1,
                'provenance': all_provenance,
                'indirect': {
                    'present_count': indirect_total_count,
                    'leave_count': indirect_leave_count,
                    'overtime_hours': f"{indirect_overtime:.2f}",
                    'man_hours': f"{indirect_mh:.2f}" if indirect_mh is not None else None,
                    'man_hours_unknown': indirect_mh is None,
                },
                'direct': {
                    'present_count': direct_total_count,
                    'leave_count': direct_leave_count,
                    'overtime_hours': f"{direct_overtime:.2f}",
                    'man_hours': f"{direct_mh:.2f}" if direct_mh is not None else None,
                    'man_hours_unknown': direct_mh is None,
                },
                'overall': {
                    'present_count': overall_total_count,
                    'leave_count': overall_leave_count,
                    'overtime_hours': f"{overall_overtime:.2f}",
                    'man_hours': f"{overall_mh:.2f}" if overall_mh is not None else None,
                    'man_hours_unknown': overall_mh is None,
                },
            },
        }

    def get_equipment(self, obj):
        return DailyReportEquipmentSerializer(self._active(obj.equipment_entries), many=True, context=self.context).data

    def get_machinery_rows(self, obj):
        return DailyReportMachineryRowSerializer(
            self._active(obj.machinery_rows), many=True, context=self.context,
        ).data

    def get_machinery(self, obj):
        rows = self.get_machinery_rows(obj)
        config = getattr(obj, 'reporting_configuration', None)
        if config is None and getattr(obj, 'project_id', None) and getattr(obj, 'report_date', None):
            from field_reports.services.daily_report_aggregation import (
                resolve_project_reporting_configuration,
            )

            config = resolve_project_reporting_configuration(obj.project_id, obj.report_date)
        marker = ''
        if config is not None:
            marker = f"{config.id}:{getattr(config, 'snapshot_revision_marker', '') or config.effective_from}"

        # Type-level presentation rows per contract daily-summary-sections-api.md §1.3
        type_summaries_map = {}
        for r in rows:
            eq_type = r.get('equipment_type') or ''
            if eq_type not in type_summaries_map:
                type_summaries_map[eq_type] = {
                    'equipment_type': eq_type,
                    'status_total': 0,
                    'status_active': 0,
                    'status_ready': 0,
                    'status_inactive': 0,
                    'status_under_repair': 0,
                    'operating_hours': Decimal('0.00'),
                    'stoppage_hours': Decimal('0.00'),
                    'repair_hours': Decimal('0.00'),
                    'has_unknown_operating': False,
                    'has_unknown_stoppage': False,
                    'has_unknown_repair': False,
                    'has_conflict': False,
                }
            ts = type_summaries_map[eq_type]
            ts['status_total'] += r.get('status_total') or 0
            ts['status_active'] += r.get('status_active') or 0
            ts['status_ready'] += r.get('status_ready') or 0
            ts['status_inactive'] += r.get('status_inactive') or 0
            ts['status_under_repair'] += r.get('status_under_repair') or 0
            if r.get('has_conflict') or (r.get('conflict_flags') or []):
                ts['has_conflict'] = True

            if r.get('operating_hours') is None:
                ts['has_unknown_operating'] = True
            else:
                ts['operating_hours'] += Decimal(str(r['operating_hours']))

            if r.get('stoppage_hours') is None:
                ts['has_unknown_stoppage'] = True
            else:
                ts['stoppage_hours'] += Decimal(str(r['stoppage_hours']))

            if r.get('repair_hours') is None:
                ts['has_unknown_repair'] = True
            else:
                ts['repair_hours'] += Decimal(str(r['repair_hours']))

        type_summaries = [
            {
                'equipment_type': eq_type,
                'status_total': ts['status_total'],
                'status_active': ts['status_active'],
                'status_ready': ts['status_ready'],
                'status_inactive': ts['status_inactive'],
                'status_under_repair': ts['status_under_repair'],
                'operating_hours': None if ts['has_unknown_operating'] else f"{ts['operating_hours']:.2f}",
                'stoppage_hours': None if ts['has_unknown_stoppage'] else f"{ts['stoppage_hours']:.2f}",
                'repair_hours': None if ts['has_unknown_repair'] else f"{ts['repair_hours']:.2f}",
                'hours_incomplete': (
                    ts['has_unknown_operating']
                    or ts['has_unknown_stoppage']
                    or ts['has_unknown_repair']
                ),
                'has_conflict': ts['has_conflict'],
            }
            for eq_type, ts in sorted(type_summaries_map.items())
        ]

        return {
            'rows': rows,
            'type_summaries': type_summaries,
            'vocabulary_revision_marker': marker,
        }

    def get_materials(self, obj):
        cache = self.context.setdefault('_serialized_materials', {})
        key = str(obj.id)
        if key not in cache:
            prefetched = getattr(obj, '_prefetched_objects_cache', None) or {}
            if 'material_entries' in prefetched:
                qs = [row for row in prefetched['material_entries'] if not row.is_deleted]
            else:
                qs = list(obj.material_entries.filter(is_deleted=False).select_related('material_ref'))
            cache[key] = DailyReportMaterialSerializer(qs, many=True, context=self.context).data
        return cache[key]

    def get_materials_summary(self, obj):
        rows = self.get_materials(obj)
        main_table = [
            r for r in rows
            if r.get('transaction_type') == 'receipt' and r.get('receipt_resolved') is True
        ]
        details = [
            r for r in rows
            if not (r.get('transaction_type') == 'receipt' and r.get('receipt_resolved') is True)
        ]

        from field_reports.services.material_reconciliation import group_material_quantities

        return {
            'main_table': main_table,
            'details': details,
            'grouped_summary': group_material_quantities(rows),
        }

    def get_concrete_logs(self, obj):
        rows = obj.concrete_logs.filter(is_deleted=False).select_related('qc_inspection', 'report')
        return DailyReportConcreteLogSerializer(rows, many=True, context=self.context).data

    def get_labor_camp(self, obj):
        return DailyReportLaborCampSerializer(self._active(obj.labor_camp_entries), many=True).data

    def get_incidents(self, obj):
        return DailyReportIncidentSerializer(self._active(obj.incidents), many=True, context=self.context).data

    def get_general_activities(self, obj):
        return DailyReportGeneralActivitySerializer(
            self._active(obj.general_activities), many=True, context=self.context,
        ).data

    def get_visits(self, obj):
        return DailyReportVisitSerializer(self._active(obj.visits), many=True, context=self.context).data

    def get_issues(self, obj):
        rows = [
            row for row in self._active(obj.incidents)
            if row.incident_type in {'issue', 'barrier'}
        ]
        return DailyReportIncidentSerializer(rows, many=True, context=self.context).data

    def get_hse_incidents(self, obj):
        rows = [row for row in self._active(obj.incidents) if row.incident_type == 'safety']
        return DailyReportIncidentSerializer(rows, many=True, context=self.context).data

    def get_attachment_counts(self, obj):
        """Expose counts for eligible source versions, never storage URLs.

        Attachment bytes are MinIO-backed and may not be available locally. The
        only links emitted here point at the permission-checked source attachment
        collection, so clients can navigate to metadata without treating a
        storage key as a public file URL.
        """
        from permissions.project import active_member_has_codename
        from sub_reports.models import UnitReportAttachment
        from sub_reports.services.attachments import attachment_download_href
        from field_reports.services.daily_report_aggregation import contributing_sub_reports

        source_ids = obj.derived_sources.filter(
            source_report__project_id=obj.project_id,
        ).values('source_report_id')
        if obj.is_current and obj.status != 'approved' and not source_ids.exists():
            source_ids = contributing_sub_reports(obj.project_id, obj.report_date).values('id')
        rows = UnitReportAttachment.objects.filter(
            sub_report_id__in=source_ids, sub_report__project_id=obj.project_id,
            sub_report__is_deleted=False, is_deleted=False,
        ).select_related('sub_report').order_by('row_kind', 'id')

        request = self.context.get('request')
        user = getattr(request, 'user', None)
        allowed = active_member_has_codename(user, obj.project_id, 'view_reports')

        grouped = {}
        for row in rows:
            section = row.row_kind or 'activity'
            payload = grouped.setdefault(section, {'section': section, 'count': 0, 'first_links': []})
            payload['count'] += 1
            if allowed and len(payload['first_links']) < 3:
                payload['first_links'].append(
                    attachment_download_href(row) if row.uploaded_at else
                    f'/api/v1/projects/{obj.project_id}/units/{row.sub_report.unit}/'
                    f'daily-reports/{row.sub_report_id}/attachments/#attachment-{row.id}'
                )
        return list(grouped.values())


class DailyReportListSerializer(serializers.ModelSerializer):
    report_id = serializers.UUIDField(source='id', read_only=True)
    report_date = JalaliDateField(read_only=True)
    day_of_week = serializers.SerializerMethodField()
    weather_condition_label = serializers.SerializerMethodField()
    site_status_label = serializers.CharField(source='get_site_status_display', read_only=True)
    inactivity_reason_label = serializers.SerializerMethodField()
    status_label = serializers.SerializerMethodField()
    is_locked = serializers.BooleanField(read_only=True)
    prepared_by_name = serializers.SerializerMethodField()
    approved_by_name = serializers.SerializerMethodField()
    activity_count = serializers.SerializerMethodField()
    labor_total = serializers.SerializerMethodField()
    equipment_count = serializers.SerializerMethodField()
    has_incidents = serializers.SerializerMethodField()

    class Meta:
        model = DailyReport
        fields = [
            'report_id',
            'report_date',
            'day_of_week',
            'work_front',
            'site_status',
            'site_status_label',
            'inactivity_reason',
            'inactivity_reason_label',
            'weather_condition',
            'weather_condition_label',
            'status',
            'status_label',
            'is_locked',
            'is_current',
            'version_number',
            'prepared_by_name',
            'approved_by_name',
            'activity_count',
            'labor_total',
            'equipment_count',
            'has_incidents',
        ]

    def get_status_label(self, obj):
        if obj.status == 'approved':
            return 'قفل‌شده'
        return obj.get_status_display()

    def get_day_of_week(self, obj):
        return persian_day_of_week(obj.report_date) if obj.report_date else ''

    def get_weather_condition_label(self, obj):
        if not obj.weather_condition:
            return None
        try:
            return WeatherCondition(obj.weather_condition).label
        except (ValueError, KeyError):
            return obj.weather_condition

    def get_inactivity_reason_label(self, obj):
        if not getattr(obj, 'inactivity_reason', None):
            return None
        try:
            from field_reports.models import InactivityReason
            return InactivityReason(obj.inactivity_reason).label
        except (ValueError, KeyError):
            return obj.inactivity_reason

    def get_prepared_by_name(self, obj):
        return _user_name(obj.prepared_by)

    def get_approved_by_name(self, obj):
        return _user_name(obj.approved_by)

    def get_activity_count(self, obj):
        return sum(1 for activity in obj.activities.all() if not activity.is_deleted)

    def get_labor_total(self, obj):
        return sum(
            row.total_count for row in obj.labor_entries.all() if not row.is_deleted
        )

    def get_equipment_count(self, obj):
        return sum(1 for equipment in obj.equipment_entries.all() if not equipment.is_deleted)

    def get_has_incidents(self, obj):
        return any(not incident.is_deleted for incident in obj.incidents.all())


class DailyReportCorrectionRequestSerializer(serializers.ModelSerializer):
    source_report_id = serializers.UUIDField(read_only=True)
    result_report_id = serializers.UUIDField(read_only=True, allow_null=True)

    class Meta:
        model = DailyReportCorrectionRequest
        fields = [
            'id',
            'source_report_id',
            'result_report_id',
            'reason',
            'status',
            'requested_by',
            'requested_at',
            'decided_by',
            'decided_at',
            'decision_notes',
            'created_at',
        ]
        read_only_fields = fields


class DailyReportVersionSerializer(serializers.ModelSerializer):
    report_id = serializers.UUIDField(source='id', read_only=True)
    report_date = JalaliDateField(read_only=True)
    is_locked = serializers.BooleanField(read_only=True)
    modifier_name = serializers.SerializerMethodField()
    correction_reason = serializers.SerializerMethodField()

    def get_modifier_name(self, obj):
        return _user_name(obj.updated_by or obj.created_by)

    def get_correction_reason(self, obj):
        request = next(
            (
                item for item in obj.correction_requests_as_result.all()
                if not item.is_deleted
            ),
            None,
        )
        return request.reason if request else None

    class Meta:
        model = DailyReport
        fields = [
            'report_id',
            'report_date',
            'shift',
            'version_number',
            'is_current',
            'status',
            'is_locked',
            'modifier_name',
            'correction_reason',
            'approved_at',
            'created_at',
        ]
