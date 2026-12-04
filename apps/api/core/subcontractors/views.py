from django.db import transaction
from django.db.models import Prefetch
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import status
from rest_framework.permissions import SAFE_METHODS, BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from common.cache_utils import invalidate_project_caches
from common.viewsets import ProjectScopedViewSet
from permissions.project import active_member_has_codename
from subcontractors.models import Subcontractor, SubcontractorPerformanceScore, SubcontractorWarning
from subcontractors.serializers import (
    PerformanceScoreSerializer,
    SubcontractorDetailSerializer,
    SubcontractorSerializer,
    WarningSerializer,
)
from subcontractors.services.access import (
    can_edit,
    can_export,
    can_read_operational,
    can_view_evaluations,
    permission_flags,
)
from subcontractors.services.contract_links import apply_subcontractor_write, contract_state, eligible_contract_options
from subcontractors.services.listing import collect_subcontractors
from subcontractors.services.performance import SubcontractorPerformanceService
from subcontractors.services.risk_service import (
    SCORE_REASON,
    average_overall_score,
    batch_financial_summaries,
    compute_risk_flag,
    localize_risk_reasons,
    precalculate_risk_flags,
    score_trend,
)
from subcontractors.services.xlsx_export import render_workbook, request_language


class SubcontractorReadPermission(BasePermission):
    def has_permission(self, request, view):
        return can_read_operational(request.user, view.kwargs.get('project_pk'))


class SubcontractorEditPermission(BasePermission):
    def has_permission(self, request, view):
        return can_edit(request.user, view.kwargs.get('project_pk'))


class SubcontractorExportPermission(BasePermission):
    def has_permission(self, request, view):
        return can_export(request.user, view.kwargs.get('project_pk'))


def _scoped_queryset(project_id):
    return Subcontractor.objects.filter(project_id=project_id, is_deleted=False).select_related('contract').prefetch_related(
        Prefetch(
            'scores',
            queryset=SubcontractorPerformanceScore.objects.filter(is_deleted=False).order_by('-score_date', '-created_at', '-id'),
        ),
        Prefetch(
            'warnings',
            queryset=SubcontractorWarning.objects.filter(is_deleted=False).order_by('-warning_date'),
        ),
    )


def _present(instance, request, project_id, *, detail=False):
    if not hasattr(instance, '_risk_cache'):
        instance._risk_cache = compute_risk_flag(instance)
    flags = permission_flags(request.user, project_id)
    serializer_class = SubcontractorDetailSerializer if detail else SubcontractorSerializer
    return serializer_class(instance, context={'request': request, **flags}).data


def _xlsx_response(content: bytes, filename: str) -> HttpResponse:
    response = HttpResponse(
        content,
        content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    )
    response['Content-Disposition'] = f'attachment; filename="{filename}"'
    response['Cache-Control'] = 'private, no-store'
    return response


class SubScopedViewSet(ProjectScopedViewSet):
    view_permission = 'view_contracts'
    edit_permission = 'edit_contracts'

    def get_permissions(self):
        if self.request.method in ('GET', 'HEAD', 'OPTIONS'):
            return [IsAuthenticated(), SubcontractorReadPermission()]
        return [IsAuthenticated(), SubcontractorEditPermission()]

    def get_queryset(self):
        return _scoped_queryset(self.get_project_id())


class SubcontractorViewSet(SubScopedViewSet):
    def get_serializer_class(self):
        if self.action == 'retrieve':
            return SubcontractorDetailSerializer
        return SubcontractorSerializer

    def list(self, request, *args, **kwargs):
        flags = permission_flags(request.user, self.get_project_id())
        rows, count = collect_subcontractors(
            self.get_queryset(),
            request,
            include_contact_name=flags['show_contacts'],
            include_financial=flags['show_costs'],
        )
        data = SubcontractorSerializer(rows, many=True, context={'request': request, **flags}).data
        return Response({'results': data, 'count': count})

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        return Response(_present(instance, request, self.get_project_id(), detail=True))

    def create(self, request, *args, **kwargs):
        saved = apply_subcontractor_write(
            project_id=self.get_project_id(),
            user=request.user,
            data=request.data,
            request=request,
        )
        saved = self.get_queryset().get(pk=saved.pk)
        return Response(_present(saved, request, self.get_project_id()), status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        instance = self.get_object()
        saved = apply_subcontractor_write(
            project_id=self.get_project_id(),
            user=request.user,
            data=request.data,
            instance=instance,
            request=request,
        )
        saved = self.get_queryset().get(pk=saved.pk)
        return Response(_present(saved, request, self.get_project_id(), detail=True))


class ContractOptionsView(APIView):
    permission_classes = [IsAuthenticated, SubcontractorEditPermission]

    @extend_schema(summary='Eligible subcontract options', tags=['Subcontractors'])
    def get(self, request, project_pk=None):
        rows = [
            {
                'id': str(row.id),
                'contract_number': row.contract_number,
                'counterparty': row.counterparty,
                'status': row.status,
            }
            for row in eligible_contract_options(project_pk)
        ]
        return Response({'results': rows})


class SubcontractorExportListView(APIView):
    permission_classes = [IsAuthenticated, SubcontractorExportPermission]

    def get(self, request, project_pk=None):
        flags = permission_flags(request.user, project_pk)
        rows, _count = collect_subcontractors(
            _scoped_queryset(project_pk),
            request,
            include_contact_name=flags['show_contacts'],
            include_financial=flags['show_costs'],
        )
        content = render_workbook(
            rows,
            kind='list',
            flags=flags,
            language=request_language(request),
        )
        return _xlsx_response(content, 'subcontractors.xlsx')


class SubcontractorExportDetailView(APIView):
    permission_classes = [IsAuthenticated, SubcontractorExportPermission]

    def get(self, request, project_pk=None, pk=None):
        row = get_object_or_404(_scoped_queryset(project_pk), pk=pk)
        row._contract_state = contract_state(row)
        row._risk_cache = compute_risk_flag(row)
        flags = permission_flags(request.user, project_pk)
        if flags['show_costs']:
            batch_financial_summaries([row])
        content = render_workbook(
            [row],
            kind='dossier',
            flags=flags,
            language=request_language(request),
        )
        return _xlsx_response(content, f'subcontractor-{row.id}.xlsx')


def _can_read_scores(user, project_id):
    return active_member_has_codename(user, project_id, 'view_contracts') and can_view_evaluations(user, project_id)


class SubcontractorScoreReadPermission(BasePermission):
    def has_permission(self, request, view):
        return _can_read_scores(request.user, view.kwargs.get('project_pk'))


class ScoreListCreateView(APIView):
    def get_permissions(self):
        if self.request.method in SAFE_METHODS:
            return [IsAuthenticated(), SubcontractorScoreReadPermission()]
        return [IsAuthenticated(), SubcontractorEditPermission()]

    @extend_schema(summary='List performance scores', tags=['Subcontractors'])
    def get(self, request, project_pk=None, pk=None):
        sub = get_object_or_404(_scoped_queryset(project_pk), pk=pk)
        scores = [row for row in sub.scores.all() if not row.is_deleted]
        scores.sort(key=lambda row: (row.score_date, row.created_at, row.id), reverse=True)
        return Response({
            'results': PerformanceScoreSerializer(scores, many=True).data,
            'average_overall': average_overall_score(sub),
            'trend': score_trend(sub),
        })

    @extend_schema(summary='Create performance score', tags=['Subcontractors'])
    def post(self, request, project_pk=None, pk=None):
        sub = get_object_or_404(Subcontractor, pk=pk, project_id=project_pk, is_deleted=False)
        ser = PerformanceScoreSerializer(data=request.data, context={'request': request})
        ser.is_valid(raise_exception=True)
        score = SubcontractorPerformanceService().create_score(sub, ser.validated_data, request.user)
        transaction.on_commit(lambda: invalidate_project_caches(project_pk))
        if not _can_read_scores(request.user, project_pk):
            return Response({'id': str(score.id)}, status=201)
        return Response(PerformanceScoreSerializer(score).data, status=201)


class ScoreDetailView(APIView):
    permission_classes = [IsAuthenticated, SubcontractorEditPermission]

    def patch(self, request, project_pk=None, pk=None, scid=None):
        score = get_object_or_404(
            SubcontractorPerformanceScore,
            pk=scid,
            subcontractor_id=pk,
            subcontractor__project_id=project_pk,
            subcontractor__is_deleted=False,
            is_deleted=False,
        )
        ser = PerformanceScoreSerializer(score, data=request.data, partial=True, context={'request': request})
        ser.is_valid(raise_exception=True)
        score = SubcontractorPerformanceService().update_score(score, ser.validated_data, request.user)
        transaction.on_commit(lambda: invalidate_project_caches(project_pk))
        if not _can_read_scores(request.user, project_pk):
            return Response({'id': str(score.id)})
        return Response(PerformanceScoreSerializer(score).data)

    def delete(self, request, project_pk=None, pk=None, scid=None):
        score = get_object_or_404(
            SubcontractorPerformanceScore,
            pk=scid,
            subcontractor_id=pk,
            subcontractor__project_id=project_pk,
            subcontractor__is_deleted=False,
            is_deleted=False,
        )
        score.soft_delete(user=request.user)
        transaction.on_commit(lambda: invalidate_project_caches(project_pk))
        return Response(status=status.HTTP_204_NO_CONTENT)


class WarningListCreateView(APIView):
    def get_permissions(self):
        if self.request.method == 'GET':
            return [IsAuthenticated(), SubcontractorReadPermission()]
        return [IsAuthenticated(), SubcontractorEditPermission()]

    def get(self, request, project_pk=None, pk=None):
        sub = get_object_or_404(Subcontractor, pk=pk, project_id=project_pk, is_deleted=False)
        warnings = sub.warnings.filter(is_deleted=False).order_by('-warning_date')
        return Response({'results': WarningSerializer(warnings, many=True).data})

    def post(self, request, project_pk=None, pk=None):
        sub = get_object_or_404(Subcontractor, pk=pk, project_id=project_pk, is_deleted=False)
        ser = WarningSerializer(data=request.data, context={'request': request})
        ser.is_valid(raise_exception=True)
        warning = SubcontractorPerformanceService().create_warning(sub, ser.validated_data, request.user)
        transaction.on_commit(lambda: invalidate_project_caches(project_pk))
        return Response(WarningSerializer(warning).data, status=201)


class WarningPatchView(APIView):
    permission_classes = [IsAuthenticated, SubcontractorEditPermission]

    def patch(self, request, project_pk=None, pk=None, wid=None):
        warning = get_object_or_404(
            SubcontractorWarning,
            pk=wid,
            subcontractor_id=pk,
            subcontractor__project_id=project_pk,
            subcontractor__is_deleted=False,
            is_deleted=False,
        )
        ser = WarningSerializer(warning, data=request.data, partial=True, context={'request': request})
        ser.is_valid(raise_exception=True)
        warning = SubcontractorPerformanceService().update_warning(warning, ser.validated_data, request.user)
        transaction.on_commit(lambda: invalidate_project_caches(project_pk))
        return Response(WarningSerializer(warning).data)


class RiskSummaryView(APIView):
    permission_classes = [IsAuthenticated, SubcontractorReadPermission]

    @extend_schema(summary='At-risk subcontractors', tags=['Subcontractors'])
    def get(self, request, project_pk=None):
        subs = list(_scoped_queryset(project_pk))
        risk_map = precalculate_risk_flags(subs)
        show_eval = can_view_evaluations(request.user, project_pk)
        results = []
        for sub in subs:
            flag, reasons = risk_map.get(sub.id, (False, []))
            if not flag:
                continue
            if not show_eval:
                reasons = [reason for reason in reasons if reason != SCORE_REASON]
            results.append({
                'id': str(sub.id),
                'company_name': sub.company_name,
                'risk_flag': True,
                'risk_reasons': localize_risk_reasons(reasons, request_language(request)),
            })
        return Response({'results': results})
