"""API views for supplier quotes (RFQ comparison) and multi-item purchase orders."""
from __future__ import annotations

from django.utils import timezone
from rest_framework import status, viewsets
from rest_framework.generics import get_object_or_404
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from common.jalali import parse_jalali_or_gregorian
from cost_control.serializers import CommitmentSerializer
from permissions.project import HasProjectPermission, IsProjectMember
from procurement.models import (
    PurchaseOrder,
    RequisitionHeader,
    RequisitionItem,
    SupplierQuote,
)
from procurement.serializers.sourcing_serializers import (
    CreatePOInputSerializer,
    PurchaseOrderSerializer,
    RecordPODeliveryInputSerializer,
    SupplierQuoteSerializer,
)
from procurement.services.sourcing_service import (
    compare_requisition_quotes,
    create_commitment_from_po,
    create_po_from_quote,
    create_purchase_order,
    record_po_delivery,
    select_supplier_quote,
)
from projects.models import Activity, Project, WBS
from resources.models import Material, Supplier


def _parse_date(val):
    if val in (None, ''):
        return None
    if hasattr(val, 'isoformat'):
        return val
    return parse_jalali_or_gregorian(str(val))


class SupplierQuoteViewSet(viewsets.ModelViewSet):
    """CRUD for supplier quotes (RFQ responses) scoped to a project."""

    serializer_class = SupplierQuoteSerializer
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    view_permission = 'view_procurement'
    edit_permission = 'edit_procurement'

    @property
    def required_permission(self) -> str:
        if getattr(self, 'request', None) and self.request.method in ('GET', 'HEAD', 'OPTIONS'):
            return self.view_permission
        return self.edit_permission

    def get_project_id(self):
        return self.kwargs.get('project_pk')

    def get_queryset(self):
        project_id = self.get_project_id()
        qs = (
            SupplierQuote.objects.filter(project_id=project_id, is_deleted=False)
            .select_related('supplier', 'requisition')
            .prefetch_related('items__requisition_item__material')
        )
        req_id = self.request.query_params.get('requisition')
        if req_id:
            qs = qs.filter(requisition_id=req_id)
        supplier_id = self.request.query_params.get('supplier')
        if supplier_id:
            qs = qs.filter(supplier_id=supplier_id)
        return qs

    def perform_create(self, serializer):
        project = get_object_or_404(Project, pk=self.get_project_id())
        serializer.save(project=project)

    def perform_destroy(self, instance):
        instance.is_deleted = True
        instance.updated_by = self.request.user
        instance.save(update_fields=['is_deleted', 'updated_by', 'updated_at'])


class QuoteCompareView(APIView):
    """Side-by-side supplier quote comparison for a requisition."""

    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'view_procurement'

    def get(self, request, project_pk=None):
        req_id = request.query_params.get('requisition') or request.query_params.get('requisition_id')
        if not req_id:
            return Response({'requisition': 'Query parameter requisition is required.'}, status=400)
        requisition = get_object_or_404(
            RequisitionHeader, pk=req_id, project_id=project_pk, is_deleted=False
        )
        return Response(compare_requisition_quotes(requisition))


class QuoteSelectView(APIView):
    """Select the winning supplier quote for a requisition."""

    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'edit_procurement'

    def post(self, request, project_pk=None, pk=None):
        quote = get_object_or_404(
            SupplierQuote, pk=pk, project_id=project_pk, is_deleted=False
        )
        updated = select_supplier_quote(quote, request.user)
        return Response(SupplierQuoteSerializer(updated, context={'request': request, 'view': self}).data)


class QuoteCreatePOView(APIView):
    """Convert a supplier quote directly into a multi-item PurchaseOrder."""

    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'edit_procurement'

    def post(self, request, project_pk=None, pk=None):
        quote = get_object_or_404(
            SupplierQuote, pk=pk, project_id=project_pk, is_deleted=False
        )
        order_date = _parse_date(request.data.get('order_date')) or timezone.localdate()
        expected = _parse_date(request.data.get('expected_delivery_date'))
        contract = None
        if request.data.get('contract'):
            from contracts.models import Contract

            contract = get_object_or_404(
                Contract, pk=request.data['contract'], project_id=project_pk, is_deleted=False
            )
        po = create_po_from_quote(
            quote,
            request.user,
            order_date=order_date,
            expected_delivery_date=expected,
            contract=contract,
            notes=request.data.get('notes', ''),
        )
        return Response(PurchaseOrderSerializer(po).data, status=status.HTTP_201_CREATED)


class PurchaseOrderViewSet(viewsets.ModelViewSet):
    """List, create, retrieve, and cancel multi-item procurement purchase orders."""

    serializer_class = PurchaseOrderSerializer
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    view_permission = 'view_procurement'
    edit_permission = 'edit_procurement'

    @property
    def required_permission(self) -> str:
        if getattr(self, 'request', None) and self.request.method in ('GET', 'HEAD', 'OPTIONS'):
            return self.view_permission
        return self.edit_permission

    def get_project_id(self):
        return self.kwargs.get('project_pk')

    def get_queryset(self):
        project_id = self.get_project_id()
        qs = (
            PurchaseOrder.objects.filter(project_id=project_id, is_deleted=False)
            .select_related('supplier', 'requisition', 'selected_quote', 'commitment')
            .prefetch_related(
                'items__material',
                'items__wbs_node',
                'items__activity',
            )
        )
        delivery_status = self.request.query_params.get('delivery_status')
        if delivery_status:
            qs = qs.filter(delivery_status=delivery_status)
        supplier_id = self.request.query_params.get('supplier')
        if supplier_id:
            qs = qs.filter(supplier_id=supplier_id)
        req_id = self.request.query_params.get('requisition')
        if req_id:
            qs = qs.filter(requisition_id=req_id)
        return qs

    def create(self, request, *args, **kwargs):
        project = get_object_or_404(Project, pk=self.get_project_id())
        serializer = CreatePOInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        dates = serializer.parse_dates(data)

        supplier = get_object_or_404(Supplier, pk=data['supplier'], is_deleted=False)
        requisition = (
            get_object_or_404(RequisitionHeader, pk=data['requisition'], project=project, is_deleted=False)
            if data.get('requisition')
            else None
        )
        quote = (
            get_object_or_404(SupplierQuote, pk=data['selected_quote'], project=project, is_deleted=False)
            if data.get('selected_quote')
            else None
        )
        contract = None
        if data.get('contract'):
            from contracts.models import Contract

            contract = get_object_or_404(Contract, pk=data['contract'], project=project, is_deleted=False)

        items_data = []
        for entry in data['items']:
            req_item = (
                get_object_or_404(
                    RequisitionItem,
                    pk=entry['requisition_item'],
                    header__project=project,
                    is_deleted=False,
                )
                if entry.get('requisition_item')
                else None
            )
            material = (
                get_object_or_404(Material, pk=entry['material'])
                if entry.get('material')
                else None
            )
            wbs_node = (
                get_object_or_404(WBS, pk=entry['wbs_node'], project=project)
                if entry.get('wbs_node')
                else None
            )
            activity = (
                get_object_or_404(Activity, pk=entry['activity'], project=project)
                if entry.get('activity')
                else None
            )
            items_data.append({
                'requisition_item': req_item,
                'material': material,
                'wbs_node': wbs_node,
                'activity': activity,
                'ordered_qty': entry['ordered_qty'],
                'unit_price': entry['unit_price'],
                'expected_delivery_date': _parse_date(entry.get('expected_delivery_date')),
                'notes': entry.get('notes', ''),
            })

        po = create_purchase_order(
            project=project,
            user=request.user,
            supplier=supplier,
            requisition=requisition,
            selected_quote=quote,
            contract=contract,
            order_date=dates['order_date'] or timezone.localdate(),
            expected_delivery_date=dates['expected_delivery_date'],
            currency=data.get('currency', 'IRR'),
            payment_terms=data.get('payment_terms', ''),
            notes=data.get('notes', ''),
            items_data=items_data,
        )
        return Response(PurchaseOrderSerializer(po).data, status=status.HTTP_201_CREATED)

    def perform_destroy(self, instance):
        instance.is_deleted = True
        instance.updated_by = self.request.user
        instance.save(update_fields=['is_deleted', 'updated_by', 'updated_at'])


class PurchaseOrderDeliveryView(APIView):
    """Record partial or full delivery for a multi-item PO, tracking delay and optionally posting GRN."""

    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'edit_procurement'

    def post(self, request, project_pk=None, pk=None):
        po = get_object_or_404(PurchaseOrder, pk=pk, project_id=project_pk, is_deleted=False)
        serializer = RecordPODeliveryInputSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        deliveries = []
        for entry in data['deliveries']:
            deliveries.append({
                'po_item_id': entry['po_item_id'],
                'delivered_qty': entry['delivered_qty'],
                'actual_delivery_date': _parse_date(entry.get('actual_delivery_date')),
                'delay_reason': entry.get('delay_reason', ''),
            })

        updated = record_po_delivery(
            po,
            request.user,
            deliveries=deliveries,
            actual_delivery_date=_parse_date(data.get('actual_delivery_date')),
            delay_reason=data.get('delay_reason', ''),
            post_grn=data.get('post_grn', True),
        )
        return Response(PurchaseOrderSerializer(updated).data)


class PurchaseOrderCreateCommitmentView(APIView):
    """Create a cost_control.Commitment linked to a multi-item PO (Spec 012 FR-CST-001)."""

    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'edit_costs'

    def post(self, request, project_pk=None, pk=None):
        po = get_object_or_404(PurchaseOrder, pk=pk, project_id=project_pk, is_deleted=False)
        commitment_number = (request.data.get('commitment_number') or '').strip()
        if not commitment_number:
            return Response({'commitment_number': 'Required.'}, status=400)
        commitment_date = _parse_date(request.data.get('commitment_date')) or timezone.localdate()
        commitment = create_commitment_from_po(
            po,
            request.user,
            commitment_number=commitment_number,
            commitment_date=commitment_date,
            cbs_id=request.data.get('cbs'),
            wbs_id=request.data.get('wbs'),
            description=request.data.get('description', ''),
            document_ref=request.data.get('document_ref', ''),
        )
        return Response(CommitmentSerializer(commitment).data, status=status.HTTP_201_CREATED)
