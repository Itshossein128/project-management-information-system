"""Contract and IPC API views."""

import logging
from datetime import date, timedelta
from decimal import Decimal

from django.db import models
from django.db.models import Count, Sum
from django.shortcuts import get_object_or_404
from django.utils import timezone
from config.exceptions import CodedValidationError
from rest_framework import status, viewsets
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView
from drf_spectacular.utils import extend_schema

from common.viewsets import ProjectScopedViewSet
from common.jalali import parse_jalali_or_gregorian
from contracts.models import ChangeOrder, ChangeOrderStatus, Contract, ContractItem, IPC, IPCDeduction, IPCItem, IPCStatus
from contracts.serializers import (
    ChangeOrderSerializer,
    ContractDetailSerializer,
    ContractItemSerializer,
    ContractListSerializer,
    ContractWriteSerializer,
    IPCCreateSerializer,
    IPCDeductionSerializer,
    IPCDetailSerializer,
    IPCItemSerializer,
    IPCListSerializer,
)
from contracts.services.contract_service import bulk_upsert_contract_items, approve_change_order, reject_change_order, create_change_order
from contracts.services.ipc_service import (
    create_ipc,
    update_ipc,
    apply_deductions,
    auto_populate_ipc,
    next_change_number,
    next_ipc_number,
    submit_ipc,
    approve_ipc,
    pay_ipc,
    reject_ipc,
    update_ipc_item,
    add_manual_deduction,
    update_manual_deduction,
    delete_manual_deduction,
    MANUAL_DEDUCTION_TYPES
)
from permissions.project import HasProjectPermission, IsProjectMember
from contracts.financial_visibility import require_costs, visible_money

logger = logging.getLogger(__name__)


class ContractScopedViewSet(ProjectScopedViewSet):
    queryset = Contract.objects.filter(is_deleted=False)
    view_permission = 'view_contracts'
    edit_permission = 'edit_contracts'


class ContractViewSet(ContractScopedViewSet):
    def get_serializer_class(self):
        if self.action == 'retrieve':
            return ContractDetailSerializer
        if self.action in ('create', 'update', 'partial_update'):
            return ContractWriteSerializer
        return ContractListSerializer

    def list(self, request, *args, **kwargs):
        qs = self.filter_queryset(self.get_queryset())
        for param in ('contract_type', 'status', 'counterparty'):
            val = request.query_params.get(param)
            if val:
                qs = qs.filter(**{f'{param}__icontains' if param == 'counterparty' else param: val})

        ipc_agg = IPC.objects.filter(is_deleted=False).values('contract_id').annotate(
            total=Count('id'),
            paid=Count('id', filter=models.Q(status=IPCStatus.PAID)),
            billed=Sum('gross_amount', filter=models.Q(status__in=[IPCStatus.APPROVED, IPCStatus.PAID])),
            paid_amount=Sum('net_amount', filter=models.Q(status=IPCStatus.PAID)),
        )
        stats_map = {
            row['contract_id']: {
                'total': row['total'],
                'paid': row['paid'],
            'billed': row['billed'] or Decimal('0'),
            'paid_amount': row['paid_amount'] or Decimal('0'),
            }
            for row in ipc_agg
        }
        contracts = list(qs)
        for c in contracts:
            c._ipc_stats = stats_map.get(c.id)

        serializer = ContractListSerializer(contracts, many=True)
        return Response({'results': visible_money(serializer.data, request.user, self.get_project_id())})

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        return Response(visible_money(ContractDetailSerializer(instance).data, request.user, self.get_project_id()))

    def create(self, request, *args, **kwargs):
        serializer = ContractWriteSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        contract = serializer.save(
            project_id=self.get_project_id(),
            created_by=request.user,
            updated_by=request.user,
        )
        if contract.adjusted_amount is None:
            contract.adjusted_amount = contract.original_amount
            contract.save(update_fields=['adjusted_amount'])
        return Response(visible_money(ContractDetailSerializer(contract).data, request.user, self.get_project_id()), status=201)

    def partial_update(self, request, *args, **kwargs):
        instance = self.get_object()
        serializer = ContractWriteSerializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save(updated_by=request.user)
        return Response(visible_money(ContractDetailSerializer(instance).data, request.user, self.get_project_id()))


class ContractItemsBulkView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'edit_contracts'

    @extend_schema(summary='Bulk upsert contract BoQ items', tags=['Contracts'])
    def post(self, request, project_pk=None, pk=None):
        contract = get_object_or_404(Contract, pk=pk, project_id=project_pk, is_deleted=False)
        rows = request.data if isinstance(request.data, list) else request.data.get('items', [])
        saved = bulk_upsert_contract_items(contract, rows, request.user)
        return Response(visible_money(
            ContractItemSerializer(saved, many=True).data, request.user, project_pk,
        ))


class ChangeOrderView(APIView):
    permission_classes = [IsAuthenticated, HasProjectPermission]
    required_permission = 'edit_contracts'

    @extend_schema(summary='Create change order', tags=['Contracts'])
    def post(self, request, project_pk=None, pk=None):
        contract = get_object_or_404(Contract, pk=pk, project_id=project_pk, is_deleted=False)
        co = create_change_order(
            contract,
            request.data.get('description', ''),
            request.data.get('amount_change', 0),
            request.user,
        )
        return Response(visible_money(ChangeOrderSerializer(co).data, request.user, project_pk), status=201)


class ChangeOrderDetailView(APIView):
    permission_classes = [IsAuthenticated, HasProjectPermission]
    required_permission = 'edit_contracts'

    def patch(self, request, project_pk=None, pk=None, chid=None):
        co = get_object_or_404(
            ChangeOrder, pk=chid, contract_id=pk, contract__project_id=project_pk, is_deleted=False
        )
        serializer = ChangeOrderSerializer(co, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save(updated_by=request.user)
        return Response(visible_money(serializer.data, request.user, project_pk))


class ChangeOrderApproveView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'approve_contracts'

    @extend_schema(summary='Approve change order', tags=['Contracts'])
    def post(self, request, project_pk=None, pk=None, chid=None):
        co = get_object_or_404(
            ChangeOrder, pk=chid, contract_id=pk, contract__project_id=project_pk, is_deleted=False
        )
        try:
            reason = (request.data or {}).get('break_glass_reason')
            co = approve_change_order(co, request.user, break_glass_reason=reason)
            return Response(visible_money(ChangeOrderSerializer(co).data, request.user, project_pk))
        except CodedValidationError as e:
            return Response(
                {'code': e.default_code, 'detail': e.detail},
                status=status.HTTP_400_BAD_REQUEST,
            )
        except ValueError as e:
            return Response(
                {'detail': str(e)},
                status=status.HTTP_400_BAD_REQUEST,
            )


class ChangeOrderRejectView(APIView):
    permission_classes = [IsAuthenticated, HasProjectPermission]
    required_permission = 'edit_contracts'

    @extend_schema(summary='Reject change order', tags=['Contracts'])
    def post(self, request, project_pk=None, pk=None, chid=None):
        co = get_object_or_404(
            ChangeOrder, pk=chid, contract_id=pk, contract__project_id=project_pk, is_deleted=False
        )
        co = reject_change_order(co, request.user)
        return Response(visible_money(ChangeOrderSerializer(co).data, request.user, project_pk))


class IPCViewSet(viewsets.ViewSet):
    view_permission = 'view_ipcs'
    edit_permission = 'edit_ipcs'
    approve_permission = 'approve_ipcs'

    def get_permissions(self):
        return [IsAuthenticated(), IsProjectMember(), HasProjectPermission()]

    @property
    def required_permission(self):
        action = getattr(self, 'action', None)
        if action in ('approve', 'pay', 'reject'):
            return self.approve_permission
        if action in ('list', 'retrieve'):
            return self.view_permission
        return self.edit_permission

    def list(self, request, project_pk=None):
        self.action = 'list'
        require_costs(request.user, project_pk)
        qs = IPC.objects.filter(project_id=project_pk, is_deleted=False).select_related('contract')
        if request.query_params.get('contract_id'):
            qs = qs.filter(contract_id=request.query_params['contract_id'])
        if request.query_params.get('status'):
            qs = qs.filter(status=request.query_params['status'])
        if request.query_params.get('overdue') == 'true':
            qs = qs.filter(
                status=IPCStatus.APPROVED,
                planned_payment_date__lt=date.today(),
                actual_payment_date__isnull=True,
            )
        return Response({'results': IPCListSerializer(qs.order_by('-ipc_number'), many=True).data})

    def retrieve(self, request, project_pk=None, pk=None):
        self.action = 'retrieve'
        require_costs(request.user, project_pk)
        ipc = get_object_or_404(IPC.objects.prefetch_related('items', 'deductions', 'collections'), pk=pk, project_id=project_pk, is_deleted=False)
        return Response(visible_money(IPCDetailSerializer(ipc).data, request.user, project_pk))

    def create(self, request, project_pk=None):
        self.action = 'create'
        ser = IPCCreateSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        contract = get_object_or_404(
            Contract, pk=ser.validated_data['contract_id'], project_id=project_pk, is_deleted=False
        )
        ipc = create_ipc(project_pk, contract, ser.validated_data, request.user)
        return Response(visible_money(IPCDetailSerializer(ipc).data, request.user, project_pk), status=201)

    def partial_update(self, request, project_pk=None, pk=None):
        self.action = 'partial_update'
        ipc = get_object_or_404(IPC, pk=pk, project_id=project_pk, is_deleted=False)
        ser = IPCDetailSerializer(ipc, data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ipc = update_ipc(ipc, ser.validated_data, request.user)
        return Response(visible_money(IPCDetailSerializer(ipc).data, request.user, project_pk))


class IPCPopulateView(APIView):
    permission_classes = [IsAuthenticated, HasProjectPermission]
    required_permission = 'edit_ipcs'

    @extend_schema(summary='Auto-populate IPC items', tags=['Contracts'])
    def post(self, request, project_pk=None, pk=None):
        ipc = get_object_or_404(IPC, pk=pk, project_id=project_pk, is_deleted=False)
        auto_populate_ipc(ipc.id)
        apply_deductions(ipc.id)
        ipc.refresh_from_db()
        return Response(visible_money(IPCDetailSerializer(ipc).data, request.user, project_pk))


class IPCItemUpdateView(APIView):
    permission_classes = [IsAuthenticated, HasProjectPermission]
    required_permission = 'edit_ipcs'

    def patch(self, request, project_pk=None, pk=None, itemid=None):
        ipc = get_object_or_404(IPC, pk=pk, project_id=project_pk, is_deleted=False)
        item = get_object_or_404(IPCItem, pk=itemid, ipc=ipc, is_deleted=False)
        qty_current = request.data.get('qty_current', item.qty_current)
        ipc = update_ipc_item(ipc, item, qty_current, request.user)
        return Response(visible_money(IPCDetailSerializer(ipc).data, request.user, project_pk))


class IPCSubmitView(APIView):
    permission_classes = [IsAuthenticated, HasProjectPermission]
    required_permission = 'edit_ipcs'

    def post(self, request, project_pk=None, pk=None):
        ipc = get_object_or_404(IPC, pk=pk, project_id=project_pk, is_deleted=False)
        try:
            ipc = submit_ipc(ipc, request.user)
            return Response(visible_money(IPCDetailSerializer(ipc).data, request.user, project_pk))
        except ValueError as e:
            return Response({'detail': str(e)}, status=400)


class IPCReceivablesReportView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'view_contracts'

    @extend_schema(summary='Overdue and near-due IPC receivables report', tags=['Contracts'])
    def get(self, request, project_pk=None):
        require_costs(request.user, project_pk)
        from contracts.services.receivables_service import build_receivables_report

        try:
            near_due_days = int(request.query_params.get('near_due_days', 7))
        except (TypeError, ValueError):
            near_due_days = 7
        contract_id = request.query_params.get('contract_id') or None
        report = build_receivables_report(
            project_id=project_pk,
            near_due_days=near_due_days,
            contract_id=contract_id,
        )
        return Response(report)


class IPCDeductionListView(APIView):
    permission_classes = [IsAuthenticated, HasProjectPermission]
    required_permission = 'edit_ipcs'

    @extend_schema(summary='Add manual IPC deduction', tags=['Contracts'])
    def post(self, request, project_pk=None, pk=None):
        ipc = get_object_or_404(IPC, pk=pk, project_id=project_pk, is_deleted=False)
        deduction_type = request.data.get('deduction_type', '')
        amount = request.data.get('amount')
        if amount is None:
            return Response({'detail': 'amount is required.'}, status=400)
        try:
            ipc = add_manual_deduction(
                ipc,
                deduction_type,
                amount,
                request.data.get('description', ''),
                request.user
            )
            return Response(visible_money(IPCDetailSerializer(ipc).data, request.user, project_pk), status=201)
        except ValueError as e:
            return Response({'detail': str(e)}, status=400)


class IPCDeductionDetailView(APIView):
    permission_classes = [IsAuthenticated, HasProjectPermission]
    required_permission = 'edit_ipcs'

    def patch(self, request, project_pk=None, pk=None, did=None):
        ipc = get_object_or_404(IPC, pk=pk, project_id=project_pk, is_deleted=False)
        deduction = get_object_or_404(
            IPCDeduction, pk=did, ipc=ipc, is_deleted=False, deduction_type__in=MANUAL_DEDUCTION_TYPES
        )
        try:
            ipc = update_manual_deduction(
                ipc,
                deduction,
                request.data.get('amount'),
                request.data.get('description'),
                request.user
            )
            return Response(visible_money(IPCDetailSerializer(ipc).data, request.user, project_pk))
        except ValueError as e:
            return Response({'detail': str(e)}, status=400)

    def delete(self, request, project_pk=None, pk=None, did=None):
        ipc = get_object_or_404(IPC, pk=pk, project_id=project_pk, is_deleted=False)
        deduction = get_object_or_404(
            IPCDeduction, pk=did, ipc=ipc, is_deleted=False, deduction_type__in=MANUAL_DEDUCTION_TYPES
        )
        try:
            ipc = delete_manual_deduction(ipc, deduction, request.user)
            return Response(visible_money(IPCDetailSerializer(ipc).data, request.user, project_pk))
        except ValueError as e:
            return Response({'detail': str(e)}, status=400)


class IPCApproveView(APIView):
    permission_classes = [IsAuthenticated, HasProjectPermission]
    required_permission = 'approve_ipcs'

    @extend_schema(summary='Approve IPC with optional approved_amount', tags=['Contracts'])
    def post(self, request, project_pk=None, pk=None):
        ipc = get_object_or_404(IPC, pk=pk, project_id=project_pk, is_deleted=False)
        data = request.data or {}
        approved_amount = data.get('approved_amount', None)
        note = data.get('approval_variance_note', '')
        planned_raw = data.get('planned_payment_date')
        planned = parse_jalali_or_gregorian(planned_raw) if planned_raw else None
        ipc = approve_ipc(
            ipc,
            request.user,
            approved_amount=approved_amount,
            approval_variance_note=note,
            planned_payment_date=planned,
        )
        return Response(visible_money(IPCDetailSerializer(ipc).data, request.user, project_pk))


class IPCPayView(APIView):
    permission_classes = [IsAuthenticated, HasProjectPermission]
    required_permission = 'approve_ipcs'

    def post(self, request, project_pk=None, pk=None):
        from datetime import date
        ipc = get_object_or_404(IPC, pk=pk, project_id=project_pk, is_deleted=False)
        payment_date_raw = request.data.get('actual_payment_date')
        payment_date = parse_jalali_or_gregorian(payment_date_raw) if payment_date_raw else date.today()
        ipc = pay_ipc(ipc, request.user, payment_date)
        return Response(visible_money(IPCDetailSerializer(ipc).data, request.user, project_pk))


class IPCRejectView(APIView):
    permission_classes = [IsAuthenticated, HasProjectPermission]
    required_permission = 'approve_ipcs'

    def post(self, request, project_pk=None, pk=None):
        ipc = get_object_or_404(IPC, pk=pk, project_id=project_pk, is_deleted=False)
        ipc = reject_ipc(ipc, request.user, request.data.get('reason', ''))
        return Response(visible_money(IPCDetailSerializer(ipc).data, request.user, project_pk))


class IPCPdfView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'view_ipcs'

    @extend_schema(summary='Export IPC as PDF', tags=['Contracts'])
    def get(self, request, project_pk=None, pk=None):
        require_costs(request.user, project_pk)
        from contracts.pdf import render_ipc_pdf
        from django.http import HttpResponse

        ipc = get_object_or_404(IPC, pk=pk, project_id=project_pk, is_deleted=False)
        pdf_bytes = render_ipc_pdf(ipc)
        response = HttpResponse(pdf_bytes, content_type='application/pdf')
        response["Content-Disposition"] = f"attachment; filename=\"ipc-{ipc.ipc_number}.pdf\""
        return response
