"""Supplier quotes comparison, multi-item PO lifecycle, delivery delay tracking, and commitment link."""
from __future__ import annotations

from decimal import Decimal

from django.db import transaction
from django.db.models import Sum
from django.utils import timezone
from rest_framework.exceptions import ValidationError

from procurement.models import (
    ItemStatus,
    PODeliveryStatus,
    POPaymentStatus,
    PurchaseOrder,
    PurchaseOrderItem,
    QuoteStatus,
    RequisitionHeader,
    RequisitionItem,
    RequisitionStatus,
    SupplierQuote,
    SupplierQuoteItem,
)
from procurement.services.inventory_lock_service import record_grn


@transaction.atomic
def select_supplier_quote(quote: SupplierQuote, user) -> SupplierQuote:
    """Mark one quote as selected for its requisition and reject competing quotes."""
    locked = SupplierQuote.objects.select_for_update().get(pk=quote.pk, is_deleted=False)
    competing = SupplierQuote.objects.select_for_update().filter(
        project_id=locked.project_id,
        requisition_id=locked.requisition_id,
        is_deleted=False,
    ).exclude(pk=locked.pk)
    competing.update(is_selected=False, status=QuoteStatus.REJECTED, updated_by=user)

    locked.is_selected = True
    locked.status = QuoteStatus.SELECTED
    locked.selected_by = user
    locked.selected_at = timezone.now()
    locked.updated_by = user
    locked.save(
        update_fields=['is_selected', 'status', 'selected_by', 'selected_at', 'updated_by', 'updated_at']
    )
    return locked


def compare_requisition_quotes(requisition: RequisitionHeader) -> dict:
    """Build side-by-side supplier quote comparison matrix for a requisition."""
    req_items = list(
        requisition.items.filter(is_deleted=False)
        .select_related('material', 'activity', 'wbs_node')
        .order_by('line_number')
    )
    quotes = list(
        SupplierQuote.objects.filter(
            project_id=requisition.project_id,
            requisition=requisition,
            is_deleted=False,
        )
        .select_related('supplier')
        .prefetch_related('items')
        .order_by('quote_date', 'created_at')
    )

    quote_summaries = []
    min_total: Decimal | None = None
    earliest_delivery = None

    quote_item_map: dict[tuple[str, str], SupplierQuoteItem] = {}
    for q in quotes:
        total = Decimal('0')
        active_items = [qi for qi in q.items.all() if not qi.is_deleted]
        for qi in active_items:
            total += qi.line_total
            quote_item_map[(str(q.id), str(qi.requisition_item_id))] = qi
        if active_items and (min_total is None or total < min_total):
            min_total = total
        if q.expected_delivery_date and (earliest_delivery is None or q.expected_delivery_date < earliest_delivery):
            earliest_delivery = q.expected_delivery_date
        quote_summaries.append({
            'id': str(q.id),
            'quote_number': q.quote_number,
            'supplier_id': str(q.supplier_id),
            'supplier_name': q.supplier.supplier_name,
            'quote_date': q.quote_date.isoformat(),
            'valid_until': q.valid_until.isoformat() if q.valid_until else None,
            'currency': q.currency,
            'payment_terms': q.payment_terms,
            'expected_delivery_date': q.expected_delivery_date.isoformat() if q.expected_delivery_date else None,
            'status': q.status,
            'is_selected': q.is_selected,
            'total_amount': float(total),
            'quoted_item_count': len(active_items),
            'is_lowest_total': False,
            'is_fastest_delivery': False,
        })

    for summary in quote_summaries:
        if min_total is not None and summary['quoted_item_count'] > 0 and Decimal(str(summary['total_amount'])) == min_total:
            summary['is_lowest_total'] = True
        if earliest_delivery is not None and summary['expected_delivery_date'] == earliest_delivery.isoformat():
            summary['is_fastest_delivery'] = True

    matrix_rows = []
    for item in req_items:
        offers = []
        lowest_unit_price: Decimal | None = None
        for q in quotes:
            qi = quote_item_map.get((str(q.id), str(item.id)))
            if qi:
                if lowest_unit_price is None or qi.unit_price < lowest_unit_price:
                    lowest_unit_price = qi.unit_price
                offers.append({
                    'quote_id': str(q.id),
                    'supplier_name': q.supplier.supplier_name,
                    'offered_qty': float(qi.offered_qty),
                    'unit_price': float(qi.unit_price),
                    'line_total': float(qi.line_total),
                    'lead_time_days': qi.lead_time_days,
                    'is_lowest_price': False,
                })
            else:
                offers.append({
                    'quote_id': str(q.id),
                    'supplier_name': q.supplier.supplier_name,
                    'offered_qty': None,
                    'unit_price': None,
                    'line_total': None,
                    'lead_time_days': None,
                    'is_lowest_price': False,
                })
        for offer in offers:
            if (
                lowest_unit_price is not None
                and offer['unit_price'] is not None
                and Decimal(str(offer['unit_price'])) == lowest_unit_price
            ):
                offer['is_lowest_price'] = True

        matrix_rows.append({
            'requisition_item_id': str(item.id),
            'line_number': item.line_number,
            'material_code': item.material.material_code,
            'material_name': item.material.material_name,
            'requested_qty': float(item.requested_qty),
            'approved_qty': float(item.approved_qty) if item.approved_qty is not None else None,
            'wbs_node_id': str(item.wbs_node_id) if item.wbs_node_id else None,
            'activity_id': str(item.activity_id) if item.activity_id else None,
            'activity_code': item.activity.activity_code if item.activity_id else None,
            'lowest_unit_price': float(lowest_unit_price) if lowest_unit_price is not None else None,
            'offers': offers,
        })

    return {
        'requisition_id': str(requisition.id),
        'requisition_number': requisition.requisition_number,
        'quote_count': len(quote_summaries),
        'quotes': quote_summaries,
        'items': matrix_rows,
    }


def compute_po_remaining(po: PurchaseOrder) -> dict:
    """Calculate remaining balance from approved PO total minus posted valid payments (FR-CST-005)."""
    from cost_control.models import Payment, PaymentStatus

    total = Decimal(str(po.total_amount or '0'))
    committed = Decimal('0')
    paid = Decimal('0')

    if po.commitment_id:
        committed = Decimal(str(po.commitment.amount or '0'))
        paid = (
            Payment.objects.filter(
                commitment_id=po.commitment_id,
                is_deleted=False,
                status=PaymentStatus.POSTED,
            ).aggregate(s=Sum('amount'))['s']
            or Decimal('0')
        )

    remaining = total - paid
    if paid <= 0:
        pay_status = POPaymentStatus.UNPAID
    elif remaining <= 0:
        pay_status = POPaymentStatus.PAID
    else:
        pay_status = POPaymentStatus.PARTIAL

    return {
        'total_amount': float(total),
        'committed_amount': float(committed),
        'paid_amount': float(paid),
        'remaining_balance': float(remaining),
        'payment_status': pay_status,
    }


def sync_po_totals_and_status(po: PurchaseOrder) -> PurchaseOrder:
    """Recompute PO total_amount and header delivery_status from active items."""
    items = list(po.items.filter(is_deleted=False))
    total = sum((it.line_total for it in items), Decimal('0'))
    po.total_amount = total

    if items and po.delivery_status != PODeliveryStatus.CANCELLED:
        if all(it.delivered_qty >= it.ordered_qty for it in items):
            po.delivery_status = PODeliveryStatus.DELIVERED
            actuals = [it.actual_delivery_date for it in items if it.actual_delivery_date]
            if actuals:
                po.actual_delivery_date = max(actuals)
        elif any(it.delivered_qty > 0 for it in items):
            po.delivery_status = PODeliveryStatus.PARTIALLY_DELIVERED
        else:
            po.delivery_status = PODeliveryStatus.ORDERED

    rem = compute_po_remaining(po)
    po.payment_status = rem['payment_status']
    po.save(
        update_fields=[
            'total_amount',
            'delivery_status',
            'actual_delivery_date',
            'payment_status',
            'updated_at',
        ]
    )
    return po


@transaction.atomic
def create_purchase_order(
    *,
    project,
    user,
    supplier,
    order_date,
    items_data: list[dict],
    requisition: RequisitionHeader | None = None,
    selected_quote: SupplierQuote | None = None,
    contract=None,
    expected_delivery_date=None,
    currency: str = 'IRR',
    payment_terms: str = '',
    notes: str = '',
) -> PurchaseOrder:
    """Create a multi-item PO with strict same-project validation."""
    if str(supplier.project_id) != str(project.id) and supplier.project_id is not None:
        raise ValidationError({'supplier': 'Supplier must belong to this project.'})
    if requisition is not None:
        if str(requisition.project_id) != str(project.id):
            raise ValidationError({'requisition': 'Requisition must belong to this project.'})
        if requisition.status != RequisitionStatus.APPROVED:
            raise ValidationError({'requisition': 'Requisition must be approved before issuing a purchase order.'})
    if selected_quote is not None and str(selected_quote.project_id) != str(project.id):
        raise ValidationError({'selected_quote': 'Quote must belong to this project.'})
    if not items_data:
        raise ValidationError({'items': 'At least one purchase order item is required.'})

    po = PurchaseOrder.objects.create(
        project=project,
        requisition=requisition,
        supplier=supplier,
        selected_quote=selected_quote,
        contract=contract,
        order_date=order_date,
        expected_delivery_date=expected_delivery_date,
        currency=currency or 'IRR',
        payment_terms=payment_terms or (selected_quote.payment_terms if selected_quote else ''),
        delivery_status=PODeliveryStatus.ORDERED,
        notes=notes or '',
        created_by=user,
        updated_by=user,
    )

    for entry in items_data:
        ordered_qty = Decimal(str(entry['ordered_qty']))
        unit_price = Decimal(str(entry.get('unit_price') or '0'))
        if ordered_qty <= 0:
            raise ValidationError({'ordered_qty': 'Ordered quantity must be greater than zero.'})
        if unit_price < 0:
            raise ValidationError({'unit_price': 'Unit price cannot be negative.'})

        req_item = entry.get('requisition_item')
        material = entry.get('material') or (req_item.material if req_item else None)
        if material is None:
            raise ValidationError({'material': 'Material is required for each PO item.'})
        if req_item is not None and str(req_item.header.project_id) != str(project.id):
            raise ValidationError({'requisition_item': 'Requisition item must belong to this project.'})

        wbs_node = entry.get('wbs_node') or (req_item.wbs_node if req_item else None)
        activity = entry.get('activity') or (req_item.activity if req_item else None)
        if activity is not None and str(activity.project_id) != str(project.id):
            raise ValidationError({'activity': 'Activity must belong to this project.'})

        PurchaseOrderItem.objects.create(
            purchase_order=po,
            requisition_item=req_item,
            material=material,
            wbs_node=wbs_node,
            activity=activity,
            ordered_qty=ordered_qty,
            unit_price=unit_price,
            expected_delivery_date=entry.get('expected_delivery_date') or expected_delivery_date,
            notes=entry.get('notes', ''),
            created_by=user,
            updated_by=user,
        )

        if req_item is not None and req_item.status in (ItemStatus.PENDING, ItemStatus.APPROVED, ItemStatus.ON_HOLD):
            req_item.status = ItemStatus.ORDERED
            req_item.updated_by = user
            req_item.save(update_fields=['status', 'updated_by', 'updated_at'])

    return sync_po_totals_and_status(po)


@transaction.atomic
def create_po_from_quote(
    quote: SupplierQuote,
    user,
    *,
    order_date=None,
    expected_delivery_date=None,
    contract=None,
    notes: str = '',
) -> PurchaseOrder:
    """Convert a selected supplier quote directly into a multi-item PurchaseOrder."""
    if not quote.is_selected:
        quote = select_supplier_quote(quote, user)
    quote_items = list(
        quote.items.filter(is_deleted=False).select_related(
            'requisition_item', 'requisition_item__material', 'requisition_item__wbs_node', 'requisition_item__activity'
        )
    )
    if not quote_items:
        raise ValidationError({'items': 'Quote has no items to convert into a purchase order.'})

    items_data = [
        {
            'requisition_item': qi.requisition_item,
            'material': qi.requisition_item.material,
            'wbs_node': qi.requisition_item.wbs_node,
            'activity': qi.requisition_item.activity,
            'ordered_qty': qi.offered_qty,
            'unit_price': qi.unit_price,
            'expected_delivery_date': expected_delivery_date or quote.expected_delivery_date,
            'notes': qi.notes,
        }
        for qi in quote_items
    ]
    return create_purchase_order(
        project=quote.project,
        user=user,
        supplier=quote.supplier,
        requisition=quote.requisition,
        selected_quote=quote,
        contract=contract,
        order_date=order_date or timezone.localdate(),
        expected_delivery_date=expected_delivery_date or quote.expected_delivery_date,
        currency=quote.currency,
        payment_terms=quote.payment_terms,
        items_data=items_data,
        notes=notes or f'Created from quote {quote.quote_number or str(quote.id)[:8]}',
    )


@transaction.atomic
def record_po_delivery(
    po: PurchaseOrder,
    user,
    *,
    deliveries: list[dict],
    actual_delivery_date=None,
    delay_reason: str = '',
    post_grn: bool = True,
) -> PurchaseOrder:
    """Record partial or full delivery against PO items, optionally posting block-level GRN."""
    delivery_date = actual_delivery_date or timezone.localdate()
    for entry in deliveries:
        po_item_id = entry.get('po_item_id')
        qty = Decimal(str(entry.get('delivered_qty') or '0'))
        if qty <= 0:
            raise ValidationError({'delivered_qty': 'Delivered quantity must be greater than zero.'})
        try:
            po_item = po.items.select_for_update(of=('self',)).select_related('requisition_item').get(
                pk=po_item_id, is_deleted=False
            )
        except PurchaseOrderItem.DoesNotExist as exc:
            raise ValidationError({'po_item_id': f'PO item {po_item_id} not found.'}) from exc

        po_item.delivered_qty = (po_item.delivered_qty or Decimal('0')) + qty
        po_item.actual_delivery_date = entry.get('actual_delivery_date') or delivery_date
        item_delay_reason = entry.get('delay_reason') or delay_reason
        if item_delay_reason:
            po_item.delay_reason = item_delay_reason

        if po_item.delivered_qty >= po_item.ordered_qty:
            po_item.delivery_status = PODeliveryStatus.DELIVERED
        else:
            po_item.delivery_status = PODeliveryStatus.PARTIALLY_DELIVERED

        po_item.updated_by = user
        po_item.save(
            update_fields=[
                'delivered_qty',
                'actual_delivery_date',
                'delay_reason',
                'delivery_status',
                'updated_by',
                'updated_at',
            ]
        )

        if post_grn and po_item.requisition_item_id is not None:
            record_grn(po_item.requisition_item, qty, user)

    if delay_reason:
        po.delay_reason = delay_reason
        po.save(update_fields=['delay_reason', 'updated_at'])

    return sync_po_totals_and_status(po)


@transaction.atomic
def create_commitment_from_po(
    po: PurchaseOrder,
    user,
    *,
    commitment_number: str,
    commitment_date,
    cbs_id=None,
    wbs_id=None,
    description: str = '',
    document_ref: str = '',
):
    """Create a cost_control.Commitment linked to this PurchaseOrder (Spec 012 FR-CST-001)."""
    from cost_control.models import Commitment, CommitmentStatus

    locked = PurchaseOrder.objects.select_for_update().get(pk=po.pk, is_deleted=False)
    if locked.commitment_id is not None:
        raise ValidationError({'detail': 'A commitment is already linked to this purchase order.'})
    if locked.total_amount <= 0:
        raise ValidationError({'amount': 'Purchase order total amount must be greater than zero.'})

    commitment = Commitment.objects.create(
        project=locked.project,
        commitment_number=commitment_number,
        amount=locked.total_amount,
        currency=locked.currency or 'IRR',
        commitment_date=commitment_date,
        cbs_id=cbs_id,
        wbs_id=wbs_id,
        payment_terms=locked.payment_terms or '',
        contract=locked.contract,
        requisition=locked.requisition,
        counterparty=locked.supplier.supplier_name,
        description=description or f'Commitment from PO {locked.po_number}',
        document_ref=document_ref or locked.po_number,
        status=CommitmentStatus.DRAFT,
        created_by=user,
        updated_by=user,
    )
    locked.commitment = commitment
    locked.updated_by = user
    locked.save(update_fields=['commitment', 'updated_by', 'updated_at'])
    sync_po_totals_and_status(locked)
    return commitment
