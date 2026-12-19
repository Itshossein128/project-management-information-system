"""Serializers for supplier quotes (RFQ comparison) and multi-item purchase orders."""
from __future__ import annotations

from decimal import Decimal

from django.db import transaction
from rest_framework import serializers

from common.jalali import parse_jalali_or_gregorian
from procurement.models import (
    PurchaseOrder,
    PurchaseOrderItem,
    RequisitionHeader,
    RequisitionItem,
    SupplierQuote,
    SupplierQuoteItem,
)
from procurement.services.sourcing_service import compute_po_remaining


def _parse_optional_date(val):
    if val in (None, ''):
        return None
    if hasattr(val, 'isoformat'):
        return val
    return parse_jalali_or_gregorian(str(val))


class SupplierQuoteItemSerializer(serializers.ModelSerializer):
    material_code = serializers.CharField(source='requisition_item.material.material_code', read_only=True)
    material_name = serializers.CharField(source='requisition_item.material.material_name', read_only=True)
    line_number = serializers.IntegerField(source='requisition_item.line_number', read_only=True)
    line_total = serializers.DecimalField(max_digits=18, decimal_places=2, read_only=True)

    class Meta:
        model = SupplierQuoteItem
        fields = [
            'id', 'requisition_item', 'line_number', 'material_code', 'material_name',
            'offered_qty', 'unit_price', 'line_total', 'lead_time_days', 'notes',
        ]
        read_only_fields = ['id', 'line_number', 'material_code', 'material_name', 'line_total']


class SupplierQuoteSerializer(serializers.ModelSerializer):
    supplier_name = serializers.CharField(source='supplier.supplier_name', read_only=True)
    requisition_number = serializers.CharField(source='requisition.requisition_number', read_only=True)
    status_display = serializers.CharField(source='get_status_display', read_only=True)
    total_amount = serializers.SerializerMethodField()
    items = SupplierQuoteItemSerializer(many=True, required=False)

    class Meta:
        model = SupplierQuote
        fields = [
            'id', 'project', 'requisition', 'requisition_number',
            'supplier', 'supplier_name', 'quote_number', 'quote_date', 'valid_until',
            'currency', 'payment_terms', 'expected_delivery_date',
            'status', 'status_display', 'is_selected', 'selected_by', 'selected_at',
            'total_amount', 'notes', 'items', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'project', 'requisition_number', 'supplier_name', 'status',
            'status_display', 'is_selected', 'selected_by', 'selected_at',
            'total_amount', 'created_at', 'updated_at',
        ]

    def get_total_amount(self, obj) -> str:
        return str(obj.total_amount)

    def _project_id(self) -> str:
        view = self.context.get('view')
        return str(view.get_project_id())

    def validate(self, attrs):
        project_id = self._project_id()
        requisition = attrs.get('requisition', getattr(self.instance, 'requisition', None))
        supplier = attrs.get('supplier', getattr(self.instance, 'supplier', None))
        items = attrs.get('items', [])

        if requisition and str(requisition.project_id) != project_id:
            raise serializers.ValidationError({'requisition': 'Requisition must belong to this project.'})
        if supplier and supplier.project_id is not None and str(supplier.project_id) != project_id:
            raise serializers.ValidationError({'supplier': 'Supplier must belong to this project.'})
        for entry in items:
            req_item = entry['requisition_item']
            if requisition and str(req_item.header_id) != str(requisition.id):
                raise serializers.ValidationError(
                    {'items': 'Every quote item must reference a line item of this requisition.'}
                )
        return attrs

    @transaction.atomic
    def create(self, validated_data):
        items_data = validated_data.pop('items', [])
        user = self.context['request'].user
        quote = SupplierQuote.objects.create(
            created_by=user,
            updated_by=user,
            **validated_data,
        )
        for item_data in items_data:
            SupplierQuoteItem.objects.create(
                quote=quote,
                created_by=user,
                updated_by=user,
                **item_data,
            )
        return quote

    @transaction.atomic
    def update(self, instance, validated_data):
        items_data = validated_data.pop('items', None)
        user = self.context['request'].user
        for attr, val in validated_data.items():
            setattr(instance, attr, val)
        instance.updated_by = user
        instance.save()
        if items_data is not None:
            instance.items.filter(is_deleted=False).update(is_deleted=True, updated_by=user)
            for item_data in items_data:
                SupplierQuoteItem.objects.create(
                    quote=instance,
                    created_by=user,
                    updated_by=user,
                    **item_data,
                )
        return instance


class PurchaseOrderItemSerializer(serializers.ModelSerializer):
    material_code = serializers.CharField(source='material.material_code', read_only=True)
    material_name = serializers.CharField(source='material.material_name', read_only=True)
    wbs_code = serializers.CharField(source='wbs_node.wbs_code', read_only=True, default=None)
    activity_code = serializers.CharField(source='activity.activity_code', read_only=True, default=None)
    activity_name = serializers.CharField(source='activity.activity_name', read_only=True, default=None)
    activity_needed_date = serializers.SerializerMethodField()
    delivery_status_display = serializers.CharField(source='get_delivery_status_display', read_only=True)
    line_total = serializers.DecimalField(max_digits=18, decimal_places=2, read_only=True)
    delay_days = serializers.SerializerMethodField()

    class Meta:
        model = PurchaseOrderItem
        fields = [
            'id', 'requisition_item', 'material', 'material_code', 'material_name',
            'wbs_node', 'wbs_code', 'activity', 'activity_code', 'activity_name',
            'activity_needed_date', 'ordered_qty', 'delivered_qty', 'unit_price',
            'line_total', 'expected_delivery_date', 'actual_delivery_date',
            'delay_days', 'delivery_status', 'delivery_status_display',
            'delay_reason', 'notes',
        ]
        read_only_fields = [
            'id', 'delivered_qty', 'material_code', 'material_name',
            'wbs_code', 'activity_code', 'activity_name', 'activity_needed_date',
            'delivery_status', 'delivery_status_display', 'line_total', 'delay_days',
        ]

    def get_activity_needed_date(self, obj):
        if not obj.activity_id:
            return None
        d = obj.activity.forecast_start or obj.activity.planned_start
        return d.isoformat() if d else None

    def get_delay_days(self, obj) -> int:
        from django.utils import timezone

        if not obj.expected_delivery_date:
            return 0
        ref = obj.actual_delivery_date or (
            timezone.localdate() if obj.delivered_qty < obj.ordered_qty else None
        )
        if not ref:
            return 0
        diff = (ref - obj.expected_delivery_date).days
        return diff if diff > 0 else 0


class PurchaseOrderSerializer(serializers.ModelSerializer):
    supplier_name = serializers.CharField(source='supplier.supplier_name', read_only=True)
    requisition_number = serializers.CharField(source='requisition.requisition_number', read_only=True, default=None)
    quote_number = serializers.CharField(source='selected_quote.quote_number', read_only=True, default=None)
    delivery_status_display = serializers.CharField(source='get_delivery_status_display', read_only=True)
    payment_status_display = serializers.CharField(source='get_payment_status_display', read_only=True)
    items = PurchaseOrderItemSerializer(many=True, read_only=True)
    financials = serializers.SerializerMethodField()
    delay_days = serializers.SerializerMethodField()

    class Meta:
        model = PurchaseOrder
        fields = [
            'id', 'project', 'po_number', 'requisition', 'requisition_number',
            'supplier', 'supplier_name', 'selected_quote', 'quote_number',
            'contract', 'commitment', 'order_date', 'expected_delivery_date',
            'actual_delivery_date', 'delay_days', 'currency', 'payment_terms',
            'total_amount', 'payment_status', 'payment_status_display',
            'delivery_status', 'delivery_status_display', 'delay_reason',
            'notes', 'financials', 'items', 'created_at', 'updated_at',
        ]
        read_only_fields = [
            'id', 'project', 'po_number', 'total_amount', 'commitment',
            'payment_status', 'payment_status_display', 'delivery_status',
            'delivery_status_display', 'financials', 'delay_days', 'created_at', 'updated_at',
        ]

    def get_financials(self, obj) -> dict:
        return compute_po_remaining(obj)

    def get_delay_days(self, obj) -> int:
        from django.utils import timezone
        from procurement.models import PODeliveryStatus

        if not obj.expected_delivery_date:
            return 0
        if obj.actual_delivery_date:
            diff = (obj.actual_delivery_date - obj.expected_delivery_date).days
            return diff if diff > 0 else 0
        if obj.delivery_status in (PODeliveryStatus.ORDERED, PODeliveryStatus.PARTIALLY_DELIVERED):
            diff = (timezone.localdate() - obj.expected_delivery_date).days
            return diff if diff > 0 else 0
        return 0


class CreatePOItemInputSerializer(serializers.Serializer):
    requisition_item = serializers.UUIDField(required=False, allow_null=True)
    material = serializers.UUIDField(required=False, allow_null=True)
    wbs_node = serializers.UUIDField(required=False, allow_null=True)
    activity = serializers.UUIDField(required=False, allow_null=True)
    ordered_qty = serializers.DecimalField(max_digits=18, decimal_places=4, min_value=Decimal('0.0001'))
    unit_price = serializers.DecimalField(max_digits=18, decimal_places=2, min_value=Decimal('0'), default=Decimal('0'))
    expected_delivery_date = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    notes = serializers.CharField(required=False, allow_blank=True, default='')


class CreatePOInputSerializer(serializers.Serializer):
    supplier = serializers.UUIDField()
    requisition = serializers.UUIDField(required=False, allow_null=True)
    selected_quote = serializers.UUIDField(required=False, allow_null=True)
    contract = serializers.UUIDField(required=False, allow_null=True)
    order_date = serializers.CharField()
    expected_delivery_date = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    currency = serializers.CharField(max_length=3, required=False, default='IRR')
    payment_terms = serializers.CharField(required=False, allow_blank=True, default='')
    notes = serializers.CharField(required=False, allow_blank=True, default='')
    items = CreatePOItemInputSerializer(many=True, min_length=1)

    def parse_dates(self, validated):
        return {
            'order_date': _parse_optional_date(validated['order_date']),
            'expected_delivery_date': _parse_optional_date(validated.get('expected_delivery_date')),
        }


class RecordPODeliveryInputSerializer(serializers.Serializer):
    class DeliveryItemSerializer(serializers.Serializer):
        po_item_id = serializers.UUIDField()
        delivered_qty = serializers.DecimalField(max_digits=18, decimal_places=4, min_value=Decimal('0.0001'))
        actual_delivery_date = serializers.CharField(required=False, allow_null=True, allow_blank=True)
        delay_reason = serializers.CharField(required=False, allow_blank=True, default='')

    actual_delivery_date = serializers.CharField(required=False, allow_null=True, allow_blank=True)
    delay_reason = serializers.CharField(required=False, allow_blank=True, default='')
    post_grn = serializers.BooleanField(required=False, default=True)
    deliveries = DeliveryItemSerializer(many=True, min_length=1)
