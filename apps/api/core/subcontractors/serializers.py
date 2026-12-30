from decimal import Decimal

from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied

from common.serializers import JalaliDateField
from subcontractors.models import (
    DossierItemStatus,
    DossierSection,
    Subcontractor,
    SubcontractorDossierItem,
    SubcontractorDossierItemVersion,
    SubcontractorPerformanceScore,
    SubcontractorWarning,
)
from subcontractors.services.contract_links import contract_state
from subcontractors.services.dossier_service import effective_item_status
from subcontractors.services.xlsx_export import request_language
from subcontractors.services.risk_service import (
    SCORE_REASON,
    average_overall_score,
    financial_summary,
    latest_score_record,
    localize_risk_reasons,
    score_trend,
)

SCORE_FIELDS = (
    'progress_score',
    'quality_score',
    'hse_score',
    'payment_compliance_score',
    'cooperation_score',
)

SCORE_RANGE_MESSAGES = {
    'fa': '{field} باید بین 0 و 10 باشد',
    'en': '{field} must be between 0 and 10',
}
COMPANY_NAME_REQUIRED = {
    'fa': 'نام شرکت الزامی است',
    'en': 'Company name is required',
}
RESOLVED_DATE_REQUIRED = {
    'fa': 'تاریخ رفع اخطار الزامی است',
    'en': 'Resolution date is required',
}
DEFICIENCY_REASON_REQUIRED = {
    'fa': 'ذکر علت نقص برای ثبت وضعیت «دارای نقص» الزامی است',
    'en': 'A deficiency reason is required when marking an item deficient',
}
DOSSIER_TITLE_REQUIRED = {
    'fa': 'عنوان قلم پرونده الزامی است',
    'en': 'Dossier item title is required',
}


def _serializer_language(serializer) -> str:
    request = serializer.context.get('request') if hasattr(serializer, 'context') else None
    return request_language(request)


def _validate_score_range(value, field_name, language: str = 'fa'):
    if value is not None and (Decimal(value) < 0 or Decimal(value) > 10):
        lang = 'en' if str(language).lower().startswith('en') else 'fa'
        raise serializers.ValidationError(
            SCORE_RANGE_MESSAGES[lang].format(field=field_name),
        )
    return value


def _money(value):
    if value is None:
        return None
    return format(value, 'f')


class SubcontractorWriteSerializer(serializers.ModelSerializer):
    # allow_blank so whitespace-only values reach validate_company_name.
    company_name = serializers.CharField(max_length=120, allow_blank=True)

    class Meta:
        model = Subcontractor
        fields = ['company_name', 'discipline', 'responsible_person', 'phone', 'status']

    def validate_company_name(self, value):
        if value is None or not str(value).strip():
            lang = _serializer_language(self)
            raise serializers.ValidationError(COMPANY_NAME_REQUIRED[lang])
        return str(value).strip()


class SubcontractorSerializer(serializers.ModelSerializer):
    contract = serializers.SerializerMethodField()
    contract_state = serializers.SerializerMethodField()
    latest_score = serializers.SerializerMethodField()
    latest_score_date = serializers.SerializerMethodField()
    financial_summary = serializers.SerializerMethodField()
    risk_flag = serializers.SerializerMethodField()
    risk_reasons = serializers.SerializerMethodField()
    warning_count = serializers.SerializerMethodField()
    active_warning_types = serializers.SerializerMethodField()

    class Meta:
        model = Subcontractor
        fields = [
            'id', 'company_name', 'contract', 'contract_state', 'discipline',
            'responsible_person', 'phone', 'status', 'latest_score', 'latest_score_date',
            'financial_summary', 'risk_flag', 'risk_reasons', 'warning_count',
            'active_warning_types',
        ]
        read_only_fields = ['id']

    def _flags(self):
        return {
            'contacts': bool(self.context.get('show_contacts')),
            'costs': bool(self.context.get('show_costs')),
            'evaluations': bool(self.context.get('show_evaluations')),
        }

    def _risk(self, obj):
        if not hasattr(obj, '_risk_cache'):
            from subcontractors.services.risk_service import compute_risk_flag
            obj._risk_cache = compute_risk_flag(obj)
        return obj._risk_cache

    def get_contract(self, obj):
        state = getattr(obj, '_contract_state', None) or contract_state(obj)
        obj._contract_state = state
        if state != 'linked':
            return None
        return str(obj.contract_id)

    def get_contract_state(self, obj):
        state = getattr(obj, '_contract_state', None) or contract_state(obj)
        obj._contract_state = state
        return state

    def get_latest_score(self, obj):
        if not self._flags()['evaluations']:
            return None
        latest = latest_score_record(obj)
        if latest is None or latest.overall_score is None:
            return None
        return latest.overall_score

    def get_latest_score_date(self, obj):
        if not self._flags()['evaluations']:
            return None
        latest = latest_score_record(obj)
        if latest is None:
            return None
        return latest.score_date.isoformat()

    def get_financial_summary(self, obj):
        if not self._flags()['costs']:
            return None
        summary = financial_summary(obj)
        if summary is None:
            return None
        return {
            'outstanding': _money(summary['outstanding']),
            'retention_held': _money(summary['retention_held']),
        }

    def get_risk_flag(self, obj):
        return self._risk(obj)[0]

    def get_risk_reasons(self, obj):
        reasons = list(self._risk(obj)[1])
        if not self._flags()['evaluations']:
            reasons = [reason for reason in reasons if reason != SCORE_REASON]
        language = request_language(self.context.get('request'))
        return localize_risk_reasons(reasons, language)

    def get_warning_count(self, obj):
        return sum(1 for warning in obj.warnings.all() if not warning.is_deleted and not warning.resolved)

    def get_active_warning_types(self, obj):
        return list({
            warning.warning_type
            for warning in obj.warnings.all()
            if not warning.is_deleted and not warning.resolved
        })

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if not self._flags()['contacts']:
            data['responsible_person'] = None
            data['phone'] = None
        return data


class SubcontractorDetailSerializer(SubcontractorSerializer):
    contract_summary = serializers.SerializerMethodField()
    financial_status = serializers.SerializerMethodField()
    performance_history = serializers.SerializerMethodField()
    warnings = serializers.SerializerMethodField()
    recent_activities = serializers.SerializerMethodField()
    average_overall = serializers.SerializerMethodField()
    trend = serializers.SerializerMethodField()

    class Meta(SubcontractorSerializer.Meta):
        fields = SubcontractorSerializer.Meta.fields + [
            'contract_summary',
            'financial_status',
            'performance_history',
            'warnings',
            'recent_activities',
            'average_overall',
            'trend',
        ]

    def get_financial_summary(self, obj):
        return self.get_financial_status(obj)

    def get_contract_summary(self, obj):
        if self.get_contract_state(obj) != 'linked':
            return None
        contract = obj.contract
        summary = {
            'id': str(contract.id),
            'contract_number': contract.contract_number,
            'counterparty': contract.counterparty,
            'contract_type': contract.contract_type,
            'status': contract.status,
        }
        if self._flags()['costs']:
            from subcontractors.services.risk_service import contract_effective_amount
            effective = contract_effective_amount(contract)
            summary['original_amount'] = _money(contract.original_amount)
            summary['adjusted_amount'] = _money(contract.adjusted_amount)
            summary['effective_amount'] = _money(effective)
        else:
            summary['original_amount'] = None
            summary['adjusted_amount'] = None
            summary['effective_amount'] = None
        return summary

    def get_financial_status(self, obj):
        if not self._flags()['costs']:
            return None
        summary = financial_summary(obj)
        if summary is None:
            return None
        return {key: _money(summary[key]) for key in summary}

    def get_performance_history(self, obj):
        if not self._flags()['evaluations']:
            return []
        scores = [row for row in obj.scores.all() if not row.is_deleted]
        scores.sort(key=lambda row: (row.score_date, row.created_at, row.id), reverse=True)
        return PerformanceScoreSerializer(scores[:10], many=True).data

    def get_warnings(self, obj):
        warnings = [row for row in obj.warnings.all() if not row.is_deleted]
        return WarningSerializer(warnings, many=True).data

    def get_recent_activities(self, obj):
        from subcontractors.services.listing import current_report_activities

        qs = (
            current_report_activities(obj)
            .only(
                'id',
                'report_id',
                'shift',
                'zone',
                'block',
                'floor',
                'activity_description',
                'headcount',
                'quantity',
                'unit',
                'report__report_date',
            )[:20]
        )
        return [
            {
                'id': str(row.id),
                'report_id': str(row.report_id),
                'report_date': row.report.report_date.isoformat(),
                'shift': row.shift,
                'zone': row.zone,
                'block': row.block,
                'floor': row.floor,
                'activity_description': row.activity_description,
                'headcount': row.headcount,
                'quantity': row.quantity if row.quantity is not None else None,
                'unit': row.unit,
            }
            for row in qs
        ]

    def get_average_overall(self, obj):
        if not self._flags()['evaluations']:
            return None
        return average_overall_score(obj)

    def get_trend(self, obj):
        if not self._flags()['evaluations']:
            return None
        return score_trend(obj)


class PerformanceScoreSerializer(serializers.ModelSerializer):
    score_date = JalaliDateField()

    class Meta:
        model = SubcontractorPerformanceScore
        fields = [
            'id', 'score_date', 'progress_score', 'quality_score', 'hse_score',
            'payment_compliance_score', 'cooperation_score', 'overall_score',
            'evaluator', 'notes',
        ]
        read_only_fields = ['id', 'overall_score', 'evaluator']

    def validate(self, attrs):
        language = _serializer_language(self)
        errors = {}
        for field in SCORE_FIELDS:
            if field not in attrs:
                continue
            try:
                _validate_score_range(attrs[field], field, language=language)
            except serializers.ValidationError as exc:
                errors[field] = exc.detail
        if errors:
            raise serializers.ValidationError(errors)
        return attrs


class WarningSerializer(serializers.ModelSerializer):
    warning_date = JalaliDateField()
    resolved_date = JalaliDateField(required=False, allow_null=True)

    class Meta:
        model = SubcontractorWarning
        fields = [
            'id', 'warning_date', 'warning_type', 'reason',
            'issued_by', 'resolved', 'resolved_date', 'resolution_notes',
        ]
        read_only_fields = ['id', 'issued_by']

    def validate(self, attrs):
        resolved = attrs.get('resolved', getattr(self.instance, 'resolved', False))
        resolved_date = attrs.get('resolved_date', getattr(self.instance, 'resolved_date', None))
        if resolved and not resolved_date:
            lang = _serializer_language(self)
            raise serializers.ValidationError(
                {'resolved_date': RESOLVED_DATE_REQUIRED[lang]},
            )
        return attrs


class DossierItemVersionSerializer(serializers.ModelSerializer):
    reviewed_by_name = serializers.SerializerMethodField()
    archived_by_name = serializers.SerializerMethodField()

    class Meta:
        model = SubcontractorDossierItemVersion
        fields = [
            'id', 'version', 'status', 'document_ref', 'evidence_url',
            'expiry_date', 'deficiency_reason', 'notes',
            'reviewed_by_name', 'reviewed_at', 'archived_by_name', 'archived_at',
        ]

    def get_reviewed_by_name(self, obj):
        if not obj.reviewed_by_id or not obj.reviewed_by:
            return None
        return obj.reviewed_by.get_full_name() or obj.reviewed_by.username

    def get_archived_by_name(self, obj):
        if not obj.archived_by_id or not obj.archived_by:
            return None
        return obj.archived_by.get_full_name() or obj.archived_by.username

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if self.context.get('redact_commercial'):
            data['document_ref'] = None
            data['evidence_url'] = None
            data['notes'] = ''
        return data


class DossierItemSerializer(serializers.ModelSerializer):
    title = serializers.CharField(max_length=160, allow_blank=True)
    expiry_date = JalaliDateField(required=False, allow_null=True)
    effective_status = serializers.SerializerMethodField()
    reviewed_by_name = serializers.SerializerMethodField()
    versions = serializers.SerializerMethodField()
    replace_version = serializers.BooleanField(write_only=True, required=False, default=False)

    class Meta:
        model = SubcontractorDossierItem
        fields = [
            'id', 'section', 'stage', 'item_code', 'title', 'is_required',
            'owner_unit', 'status', 'effective_status', 'version', 'expiry_date',
            'document_ref', 'evidence_url', 'deficiency_reason', 'notes',
            'reviewed_by', 'reviewed_by_name', 'reviewed_at', 'versions',
            'replace_version',
        ]
        read_only_fields = ['id', 'version', 'reviewed_by', 'reviewed_at']

    def validate_title(self, value):
        if value is None or not str(value).strip():
            lang = _serializer_language(self)
            raise serializers.ValidationError(DOSSIER_TITLE_REQUIRED[lang])
        return str(value).strip()

    def validate(self, attrs):
        previous_section = getattr(self.instance, 'section', None)
        section = attrs.get('section', previous_section)
        # Versions inherit their visibility from the parent, including archived evidence.
        if previous_section == DossierSection.COMMERCIAL and section != previous_section:
            raise serializers.ValidationError({'section': 'Commercial history must remain restricted.'})
        if section == DossierSection.COMMERCIAL and not self.context.get('show_costs'):
            if {'document_ref', 'evidence_url', 'notes'} & attrs.keys():
                raise PermissionDenied()
        status_val = attrs.get('status', getattr(self.instance, 'status', DossierItemStatus.MISSING))
        reason = attrs.get('deficiency_reason', getattr(self.instance, 'deficiency_reason', ''))
        if status_val == DossierItemStatus.DEFICIENT and not str(reason or '').strip():
            lang = _serializer_language(self)
            raise serializers.ValidationError(
                {'deficiency_reason': DEFICIENCY_REASON_REQUIRED[lang]},
            )
        return attrs

    def get_effective_status(self, obj):
        return effective_item_status(obj)

    def get_reviewed_by_name(self, obj):
        if not obj.reviewed_by_id or not obj.reviewed_by:
            return None
        return obj.reviewed_by.get_full_name() or obj.reviewed_by.username

    def _should_redact_commercial(self, obj) -> bool:
        return obj.section == DossierSection.COMMERCIAL and not bool(self.context.get('show_costs'))

    def get_versions(self, obj):
        redact = self._should_redact_commercial(obj)
        return DossierItemVersionSerializer(
            obj.versions.all(),
            many=True,
            context={**self.context, 'redact_commercial': redact},
        ).data

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if self._should_redact_commercial(instance):
            data['document_ref'] = None
            data['evidence_url'] = None
            data['notes'] = ''
        return data
