"""Progress dashboard API views."""

from datetime import date, datetime
from decimal import Decimal
from zoneinfo import ZoneInfo

from django.core.cache import cache
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import extend_schema
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import SAFE_METHODS, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from common.cache_helpers import cache_key, get_cached_or_compute
from common.jalali import parse_jalali_or_gregorian
from permissions.project import HasProjectPermission, IsProjectMember, active_member_has_codename
from projects.lifecycle_service import assert_not_archived_mutable, lock_project, save_project
from projects.models import Activity, Project
from projects.progress_weights import (
    can_edit_progress_weights,
    localized_message,
    record_progress_weights_audit,
    validate_progress_weight_pair,
)
from schedule.services.evm_service import compute_evm
from schedule.services.evm_slice_service import build_evm_by_cbs, build_evm_by_phase
from schedule.services.measurement_service import ProgressValidationError, record_manual_progress
from schedule.services.progress_service import (
    _is_verified_org_observer,
    get_activity_progress_breakdown,
    get_progress_history,
    get_progress_snapshot,
    get_s_curve_data,
    invalidate_s_curve_cache,
)


def _parse_date(value: str | None, default: date | None = None) -> date | None:
    if not value:
        return default
    return parse_jalali_or_gregorian(value)


class ProgressBaseView(APIView):
    view_permission = 'view_dashboard'
    edit_permission = 'edit_activities'

    def get_permissions(self):
        return [IsAuthenticated(), IsProjectMember(), HasProjectPermission()]

    @property
    def required_permission(self):
        if getattr(self, 'action', None) == 'manual':
            return self.edit_permission
        return self.view_permission

    def get_project(self):
        return get_object_or_404(Project.objects.select_related('owning_unit'), pk=self.kwargs['project_pk'])

    def _assert_read_scope(self, request, project):
        """Enforce active membership or verified same-organization observation (Constitution I)."""
        if active_member_has_codename(request.user, project.id, self.required_permission):
            return
        if request.method in SAFE_METHODS and _is_verified_org_observer(request.user, project):
            return
        raise PermissionDenied()


def _can_edit_progress_weights(project, user):
    return can_edit_progress_weights(project, user)


class ProgressWeightsSerializer(serializers.Serializer):
    time_pct = serializers.DecimalField(max_digits=5, decimal_places=2, min_value=0, max_value=100, allow_null=True)
    cost_pct = serializers.DecimalField(
        max_digits=5, decimal_places=2, min_value=0, max_value=100, allow_null=True, required=False,
    )

    def validate(self, attrs):
        request = self.context.get('request')
        time_pct = attrs['time_pct']
        if 'cost_pct' in attrs:
            cost_pct = attrs['cost_pct']
        else:
            cost_pct = None if time_pct is None else (Decimal('100') - time_pct)
        time_val, cost_val = validate_progress_weight_pair(time_pct, cost_pct, request=request)
        attrs['time_pct'] = time_val
        attrs['cost_pct'] = cost_val
        return attrs


class ProjectProgressSnapshotView(ProgressBaseView):
    @property
    def required_permission(self):
        if getattr(self, 'request', None) is not None and self.request.method == 'PATCH':
            return self.edit_permission
        return super().required_permission

    @extend_schema(summary='Project progress snapshot', tags=['Progress'])
    def get(self, request, project_pk):
        project = self.get_project()
        self._assert_read_scope(request, project)
        reconciliation_requested = request.query_params.get('reconciliation', '').lower() in ('true', '1')
        default_date = (
            datetime.now(ZoneInfo('Asia/Tehran')).date()
            if reconciliation_requested
            else timezone.localdate()
        )
        try:
            as_of = _parse_date(request.query_params.get('as_of'), default_date)
        except (ValueError, TypeError):
            return Response(
                {
                    'error': {
                        'code': 'invalid_report_date',
                        'message': localized_message(
                            request,
                            fa='تاریخ گزارش نامعتبر است. از قالب معتبر میلادی (YYYY-MM-DD) یا هجری شمسی (YYYY/MM/DD) استفاده کنید.',
                            en='Invalid report date. Use a valid Gregorian (YYYY-MM-DD) or Solar Hijri (YYYY/MM/DD) date.',
                        ),
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )
        data = get_progress_snapshot(project.id, as_of)
        if reconciliation_requested:
            from schedule.services.progress_service import calculate_reconciled_progress
            data['reconciliation'] = calculate_reconciled_progress(project.id, as_of, user=request.user)
            data['can_edit_progress_weights'] = _can_edit_progress_weights(project, request.user)
        return Response(data)

    @extend_schema(summary='Set physical progress weights', request=ProgressWeightsSerializer, tags=['Progress'])
    def patch(self, request, project_pk):
        with transaction.atomic():
            project = lock_project(self.get_project())
            if not _can_edit_progress_weights(project, request.user):
                raise PermissionDenied()
            assert_not_archived_mutable(project, request.user)
            serializer = ProgressWeightsSerializer(data=request.data, context={'request': request})
            serializer.is_valid(raise_exception=True)
            before_time = project.progress_time_weight_override
            before_cost = project.progress_cost_weight_override
            project.progress_time_weight_override = serializer.validated_data['time_pct']
            project.progress_cost_weight_override = serializer.validated_data['cost_pct']
            save_project(project, ('progress_time_weight_override', 'progress_cost_weight_override'))
            record_progress_weights_audit(
                project,
                request.user,
                before_time=before_time,
                before_cost=before_cost,
                after_time=project.progress_time_weight_override,
                after_cost=project.progress_cost_weight_override,
                path=request.path,
                http_method=request.method,
                request=request,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)


class ProjectSCurveView(ProgressBaseView):
    @extend_schema(summary='S-curve progress data', tags=['Progress'])
    def get(self, request, project_pk):
        project = self.get_project()
        today = timezone.localdate()
        date_from = _parse_date(
            request.query_params.get('date_from'),
            project.start_date or today,
        )
        date_to = _parse_date(request.query_params.get('date_to'), today)
        interval = request.query_params.get('interval', 'daily')
        if interval not in ('daily', 'weekly', 'monthly'):
            interval = 'daily'
        force_refresh = request.query_params.get('force_refresh', '').lower() in ('1', 'true', 'yes')

        data, warning = get_s_curve_data(
            project.id,
            date_from,
            date_to,
            interval,
            force_refresh=force_refresh,
        )
        payload = {'results': data}
        if warning:
            payload['warning'] = warning
        return Response(payload)


class ProjectActivityProgressView(ProgressBaseView):
    @extend_schema(summary='Per-activity progress breakdown', tags=['Progress'])
    def get(self, request, project_pk):
        project = self.get_project()
        as_of = _parse_date(request.query_params.get('as_of'), timezone.localdate())
        is_behind_raw = request.query_params.get('is_behind')
        is_behind = None
        if is_behind_raw is not None:
            is_behind = is_behind_raw.lower() in ('1', 'true', 'yes')
        rows = get_activity_progress_breakdown(
            project.id,
            as_of,
            wbs_id=request.query_params.get('wbs_id'),
            status=request.query_params.get('status'),
            is_behind=is_behind,
            period_start=_parse_date(request.query_params.get('period_start')),
            period_end=_parse_date(request.query_params.get('period_end')),
        )
        return Response(rows)


class ProjectProgressKpisView(ProgressBaseView):
    # Queries: before optimization=12, after=3 (cached EVM aggregates)
    @extend_schema(summary='EVM KPIs', tags=['Progress'])
    def get(self, request, project_pk):
        project = self.get_project()
        as_of = _parse_date(request.query_params.get('as_of'), timezone.localdate())
        force = request.query_params.get('force_refresh', '').lower() in ('1', 'true', 'yes')
        key = cache_key('kpis', project.id, as_of.isoformat())
        if force:
            cache.delete(key)
        return Response(
            get_cached_or_compute(key, 1800, lambda: compute_evm(project.id, as_of))
        )


class ProjectEvmByPhaseView(ProgressBaseView):
    @extend_schema(summary='EVM by phase (WBS)', tags=['Progress'])
    def get(self, request, project_pk):
        project = self.get_project()
        as_of = _parse_date(request.query_params.get('as_of'), timezone.localdate())
        force = request.query_params.get('force_refresh', '').lower() in ('1', 'true', 'yes')
        key = cache_key('evm_phase', project.id, as_of.isoformat())
        if force:
            cache.delete(key)
        return Response(
            get_cached_or_compute(key, 1800, lambda: build_evm_by_phase(project.id, as_of))
        )


class ProjectEvmByCbsView(ProgressBaseView):
    @extend_schema(summary='EVM by cost center (CBS)', tags=['Progress'])
    def get(self, request, project_pk):
        project = self.get_project()
        as_of = _parse_date(request.query_params.get('as_of'), timezone.localdate())
        force = request.query_params.get('force_refresh', '').lower() in ('1', 'true', 'yes')
        root_id = request.query_params.get('root_id')
        key = cache_key('evm_cbs', project.id, as_of.isoformat(), root_id or 'all')
        if force:
            cache.delete(key)
        return Response(
            get_cached_or_compute(
                key,
                1800,
                lambda: build_evm_by_cbs(project.id, as_of, root_id=root_id),
            )
        )


class ProjectProgressHistoryView(ProgressBaseView):
    @extend_schema(summary='Progress history by approved report', tags=['Progress'])
    def get(self, request, project_pk):
        project = self.get_project()
        return Response(get_progress_history(project.id))


class ProjectManualProgressView(ProgressBaseView):
    @property
    def required_permission(self):
        return self.edit_permission

    @extend_schema(summary='Manual activity progress entry', tags=['Progress'])
    def post(self, request, project_pk):
        project = self.get_project()
        activity_id = request.data.get('activity_id')
        report_date_raw = request.data.get('report_date')
        actual_progress_raw = request.data.get('actual_progress')
        cumulative_quantity = request.data.get('cumulative_quantity')
        notes = request.data.get('notes', '')

        if not activity_id or not report_date_raw or actual_progress_raw is None:
            return Response(
                {'error': {'message': 'activity_id، report_date و actual_progress الزامی هستند.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )

        activity = get_object_or_404(Activity, pk=activity_id, project_id=project.id, is_deleted=False)
        report_date = parse_jalali_or_gregorian(report_date_raw)
        try:
            actual_progress = float(actual_progress_raw)
        except (TypeError, ValueError):
            return Response(
                {'error': {'code': 'invalid_progress', 'message': 'actual_progress نامعتبر است.'}},
                status=status.HTTP_400_BAD_REQUEST,
            )
        # Inputs > 1 are percent values (e.g. 40 → 0.4). No clamping: >100% is rejected.
        if actual_progress > 1:
            actual_progress = actual_progress / 100.0

        evidence_refs = request.data.get('evidence_refs')
        try:
            progress = record_manual_progress(
                activity,
                report_date,
                actual_progress,
                request.user,
                cumulative_quantity=cumulative_quantity,
                notes=notes,
                evidence_refs=evidence_refs if isinstance(evidence_refs, dict) else None,
            )
        except ProgressValidationError as exc:
            return Response(exc.as_response(), status=exc.http_status)

        invalidate_s_curve_cache(project.id)

        return Response({
            'id': str(progress.id),
            'activity_id': str(activity.id),
            'report_date': report_date.strftime('%Y-%m-%d'),
            'actual_progress': float(progress.actual_progress),
            'cumulative_progress': float(progress.actual_progress),
            'period_progress': (
                float(progress.period_progress) if progress.period_progress is not None else None
            ),
            'approved_progress': (
                float(progress.approved_progress) if progress.approved_progress is not None else None
            ),
            'measurement_version_id': (
                str(progress.measurement_version_id) if progress.measurement_version_id else None
            ),
            'source': progress.source,
        }, status=status.HTTP_201_CREATED)
