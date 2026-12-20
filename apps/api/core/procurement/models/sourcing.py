"""Supplier quotes (RFQ comparison) and multi-item purchase orders for procurement."""
from __future__ import annotations

from decimal import Decimal

from django.conf import settings
from django.db import models

from common.models import AuditSoftDeleteModel


class QuoteStatus(models.TextChoices):
    RECEIVED = 'received', 'دریافت‌شده'
    SHORTLISTED = 'shortlisted', 'فهرست کوتاه'
    SELECTED = 'selected', 'منتخب'
    REJECTED = 'rejected', 'ردشده'


class PODeliveryStatus(models.TextChoices):
    DRAFT = 'draft', 'پیش‌نویس'
    ORDERED = 'ordered', 'سفارش‌داده‌شده'
    PARTIALLY_DELIVERED = 'partially_delivered', 'تحویل جزئی'
    DELIVERED = 'delivered', 'تحویل کامل'
    CANCELLED = 'cancelled', 'لغوشده'


class POPaymentStatus(models.TextChoices):
    UNPAID = 'unpaid', 'پرداخت‌نشده'
    PARTIAL = 'partial', 'پرداخت جزئی'
    PAID = 'paid', 'پرداخت کامل'


class SupplierQuote(AuditSoftDeleteModel):
    """Supplier price quotation submitted for a requisition (RFQ / comparison)."""

    project = models.ForeignKey(
        'projects.Project',
        on_delete=models.CASCADE,
        related_name='supplier_quotes',
    )
    requisition = models.ForeignKey(
        'procurement.RequisitionHeader',
        on_delete=models.CASCADE,
        related_name='quotes',
    )
    supplier = models.ForeignKey(
        'resources.Supplier',
        on_delete=models.PROTECT,
        related_name='procurement_quotes',
    )
    quote_number = models.CharField(max_length=60, blank=True, default='')
    quote_date = models.DateField()
    valid_until = models.DateField(null=True, blank=True)
    currency = models.CharField(max_length=3, default='IRR')
    payment_terms = models.TextField(blank=True, default='')
    expected_delivery_date = models.DateField(null=True, blank=True)
    status = models.CharField(
        max_length=20,
        choices=QuoteStatus.choices,
        default=QuoteStatus.RECEIVED,
    )
    is_selected = models.BooleanField(default=False)
    selected_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='selected_supplier_quotes',
    )
    selected_at = models.DateTimeField(null=True, blank=True)
    notes = models.TextField(blank=True, default='')

    class Meta:
        db_table = 'procurement_supplier_quotes'
        ordering = ['-quote_date', '-created_at']
        indexes = [
            models.Index(fields=['project', 'requisition'], name='quote_proj_req_idx'),
            models.Index(fields=['project', 'supplier'], name='quote_proj_supplier_idx'),
        ]

    @property
    def total_amount(self) -> Decimal:
        total = Decimal('0')
        for item in self.items.all():
            if not item.is_deleted:
                total += item.line_total
        return total

    def __str__(self) -> str:
        label = self.quote_number or str(self.id)[:8]
        return f'Quote {label} — {self.supplier}'


class SupplierQuoteItem(AuditSoftDeleteModel):
    """Per-item unit price and lead time offered by a supplier."""

    quote = models.ForeignKey(
        SupplierQuote,
        on_delete=models.CASCADE,
        related_name='items',
    )
    requisition_item = models.ForeignKey(
        'procurement.RequisitionItem',
        on_delete=models.CASCADE,
        related_name='quote_items',
    )
    offered_qty = models.DecimalField(max_digits=18, decimal_places=4)
    unit_price = models.DecimalField(max_digits=18, decimal_places=2)
    lead_time_days = models.PositiveIntegerField(null=True, blank=True)
    notes = models.TextField(blank=True, default='')

    class Meta:
        db_table = 'procurement_supplier_quote_items'
        constraints = [
            models.UniqueConstraint(
                fields=['quote', 'requisition_item'],
                condition=models.Q(is_deleted=False),
                name='uniq_quote_req_item',
            ),
            models.CheckConstraint(
                check=models.Q(offered_qty__gt=0),
                name='quote_item_qty_gt_0',
            ),
            models.CheckConstraint(
                check=models.Q(unit_price__gte=0),
                name='quote_item_price_gte_0',
            ),
        ]

    @property
    def line_total(self) -> Decimal:
        return (self.offered_qty or Decimal('0')) * (self.unit_price or Decimal('0'))

    def __str__(self) -> str:
        return f'{self.quote_id} / Item {self.requisition_item_id}'


class PurchaseOrder(AuditSoftDeleteModel):
    """Multi-item purchase order linked to requisition, supplier, quote, and cost commitment."""

    project = models.ForeignKey(
        'projects.Project',
        on_delete=models.CASCADE,
        related_name='procurement_purchase_orders',
    )
    requisition = models.ForeignKey(
        'procurement.RequisitionHeader',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='purchase_orders',
    )
    supplier = models.ForeignKey(
        'resources.Supplier',
        on_delete=models.PROTECT,
        related_name='procurement_purchase_orders',
    )
    selected_quote = models.ForeignKey(
        SupplierQuote,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='purchase_orders',
    )
    contract = models.ForeignKey(
        'contracts.Contract',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='procurement_purchase_orders',
    )
    commitment = models.OneToOneField(
        'cost_control.Commitment',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='procurement_purchase_order',
    )
    po_number = models.CharField(max_length=40, editable=False)
    order_date = models.DateField()
    expected_delivery_date = models.DateField(null=True, blank=True)
    actual_delivery_date = models.DateField(null=True, blank=True)
    currency = models.CharField(max_length=3, default='IRR')
    payment_terms = models.TextField(blank=True, default='')
    total_amount = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0'))
    payment_status = models.CharField(
        max_length=20,
        choices=POPaymentStatus.choices,
        default=POPaymentStatus.UNPAID,
    )
    delivery_status = models.CharField(
        max_length=25,
        choices=PODeliveryStatus.choices,
        default=PODeliveryStatus.ORDERED,
    )
    delay_reason = models.TextField(blank=True, default='')
    notes = models.TextField(blank=True, default='')

    class Meta:
        db_table = 'procurement_purchase_orders'
        ordering = ['-order_date', '-created_at']
        constraints = [
            models.UniqueConstraint(
                fields=['project', 'po_number'],
                condition=models.Q(is_deleted=False),
                name='uniq_proc_po_proj_number',
            ),
        ]
        indexes = [
            models.Index(fields=['project', 'delivery_status'], name='proc_po_proj_deliv_idx'),
            models.Index(fields=['project', 'supplier'], name='proc_po_proj_supplier_idx'),
        ]

    def save(self, *args, **kwargs):
        if not self.po_number:
            import uuid as _uuid
            from django.utils import timezone

            today = timezone.localdate()
            self.po_number = f'PO-{today.strftime("%Y%m%d")}-{_uuid.uuid4().hex[:5].upper()}'
        super().save(*args, **kwargs)

    def __str__(self) -> str:
        return f'{self.po_number} ({self.supplier})'


class PurchaseOrderItem(AuditSoftDeleteModel):
    """Line item inside a multi-item procurement PurchaseOrder."""

    purchase_order = models.ForeignKey(
        PurchaseOrder,
        on_delete=models.CASCADE,
        related_name='items',
    )
    requisition_item = models.ForeignKey(
        'procurement.RequisitionItem',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='purchase_order_items',
    )
    material = models.ForeignKey(
        'resources.Material',
        on_delete=models.PROTECT,
        related_name='procurement_po_items',
    )
    wbs_node = models.ForeignKey(
        'projects.WBS',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='procurement_po_items',
    )
    activity = models.ForeignKey(
        'projects.Activity',
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='procurement_po_items',
    )
    ordered_qty = models.DecimalField(max_digits=18, decimal_places=4)
    delivered_qty = models.DecimalField(max_digits=18, decimal_places=4, default=Decimal('0'))
    unit_price = models.DecimalField(max_digits=18, decimal_places=2, default=Decimal('0'))
    expected_delivery_date = models.DateField(null=True, blank=True)
    actual_delivery_date = models.DateField(null=True, blank=True)
    delivery_status = models.CharField(
        max_length=25,
        choices=PODeliveryStatus.choices,
        default=PODeliveryStatus.ORDERED,
    )
    delay_reason = models.TextField(blank=True, default='')
    notes = models.TextField(blank=True, default='')

    class Meta:
        db_table = 'procurement_purchase_order_items'
        ordering = ['created_at', 'id']
        constraints = [
            models.CheckConstraint(
                check=models.Q(ordered_qty__gt=0),
                name='proc_po_item_qty_gt_0',
            ),
            models.CheckConstraint(
                check=models.Q(delivered_qty__gte=0),
                name='proc_po_item_deliv_gte_0',
            ),
            models.CheckConstraint(
                check=models.Q(unit_price__gte=0),
                name='proc_po_item_price_gte_0',
            ),
        ]

    @property
    def line_total(self) -> Decimal:
        return (self.ordered_qty or Decimal('0')) * (self.unit_price or Decimal('0'))

    def __str__(self) -> str:
        return f'{self.purchase_order.po_number} / {self.material}'
