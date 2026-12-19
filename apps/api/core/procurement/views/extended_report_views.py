"""Extended Module 17 & Blueprint Module 12 procurement reports."""
from __future__ import annotations

from collections import defaultdict
from decimal import Decimal

from django.db.models import Sum
from django.utils import timezone
from rest_framework.generics import get_object_or_404
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from permissions.project import HasProjectPermission, IsProjectMember
from procurement.models import (
    ItemStatus,
    PODeliveryStatus,
    PurchaseOrder,
    PurchaseOrderItem,
    RequisitionHeader,
    RequisitionItem,
    RequisitionStatus,
    SupplierQuote,
)
from procurement.services.sourcing_service import compute_po_remaining
from projects.models import Project


def _delayed_purchases_payload(project) -> dict:
    today = timezone.localdate()
    pos = (
        PurchaseOrder.objects.filter(project=project, is_deleted=False)
        .exclude(delivery_status=PODeliveryStatus.CANCELLED)
        .select_related('supplier', 'requisition')
        .prefetch_related('items__material', 'items__activity')
    )
    rows = []
    for po in pos:
        if not po.expected_delivery_date:
            continue
        if po.actual_delivery_date:
            delay_days = (po.actual_delivery_date - po.expected_delivery_date).days
            state = 'delivered_late'
        elif po.delivery_status in (PODeliveryStatus.ORDERED, PODeliveryStatus.PARTIALLY_DELIVERED):
            delay_days = (today - po.expected_delivery_date).days
            state = 'overdue'
        else:
            continue
        if delay_days > 0:
            rows.append({
                'po_id': str(po.id),
                'po_number': po.po_number,
                'requisition_number': po.requisition.requisition_number if po.requisition else None,
                'supplier_id': str(po.supplier_id),
                'supplier_name': po.supplier.supplier_name,
                'order_date': po.order_date.isoformat(),
                'expected_delivery_date': po.expected_delivery_date.isoformat(),
                'actual_delivery_date': po.actual_delivery_date.isoformat() if po.actual_delivery_date else None,
                'delay_days': delay_days,
                'delay_state': state,
                'delivery_status': po.delivery_status,
                'delay_reason': po.delay_reason,
                'total_amount': float(po.total_amount),
                'currency': po.currency,
            })
    rows.sort(key=lambda r: r['delay_days'], reverse=True)
    return {
        'project_id': str(project.id),
        'as_of_date': today.isoformat(),
        'delayed_count': len(rows),
        'overdue_count': sum(1 for r in rows if r['delay_state'] == 'overdue'),
        'delivered_late_count': sum(1 for r in rows if r['delay_state'] == 'delivered_late'),
        'items': rows,
    }


def _supplier_performance_payload(project) -> dict:
    quotes = SupplierQuote.objects.filter(project=project, is_deleted=False).select_related('supplier')
    pos = (
        PurchaseOrder.objects.filter(project=project, is_deleted=False)
        .exclude(delivery_status=PODeliveryStatus.CANCELLED)
        .select_related('supplier')
    )
    stats: dict[str, dict] = defaultdict(lambda: {
        'supplier_id': '',
        'supplier_name': '',
        'quote_count': 0,
        'selected_quote_count': 0,
        'po_count': 0,
        'total_po_amount': Decimal('0'),
        'paid_amount': Decimal('0'),
        'remaining_balance': Decimal('0'),
        'delivered_count': 0,
        'on_time_count': 0,
        'delayed_po_count': 0,
        'total_delay_days': 0,
    })

    for q in quotes:
        row = stats[str(q.supplier_id)]
        row['supplier_id'] = str(q.supplier_id)
        row['supplier_name'] = q.supplier.supplier_name
        row['quote_count'] += 1
        if q.is_selected:
            row['selected_quote_count'] += 1

    today = timezone.localdate()
    for po in pos:
        row = stats[str(po.supplier_id)]
        row['supplier_id'] = str(po.supplier_id)
        row['supplier_name'] = po.supplier.supplier_name
        row['po_count'] += 1
        rem = compute_po_remaining(po)
        row['total_po_amount'] += Decimal(str(rem['total_amount']))
        row['paid_amount'] += Decimal(str(rem['paid_amount']))
        row['remaining_balance'] += Decimal(str(rem['remaining_balance']))
        if po.expected_delivery_date:
            if po.actual_delivery_date:
                row['delivered_count'] += 1
                diff = (po.actual_delivery_date - po.expected_delivery_date).days
                if diff <= 0:
                    row['on_time_count'] += 1
                else:
                    row['delayed_po_count'] += 1
                    row['total_delay_days'] += diff
            elif po.delivery_status in (PODeliveryStatus.ORDERED, PODeliveryStatus.PARTIALLY_DELIVERED):
                diff = (today - po.expected_delivery_date).days
                if diff > 0:
                    row['delayed_po_count'] += 1
                    row['total_delay_days'] += diff

    output = []
    for row in stats.values():
        delivered = row['delivered_count']
        delayed = row['delayed_po_count']
        output.append({
            'supplier_id': row['supplier_id'],
            'supplier_name': row['supplier_name'],
            'quote_count': row['quote_count'],
            'selected_quote_count': row['selected_quote_count'],
            'po_count': row['po_count'],
            'total_po_amount': float(row['total_po_amount']),
            'paid_amount': float(row['paid_amount']),
            'remaining_balance': float(row['remaining_balance']),
            'delivered_count': delivered,
            'on_time_delivery_rate': round((row['on_time_count'] / delivered) * 100, 1) if delivered else None,
            'delayed_po_count': delayed,
            'avg_delay_days': round(row['total_delay_days'] / delayed, 1) if delayed else 0.0,
        })
    output.sort(key=lambda r: r['total_po_amount'], reverse=True)
    return {'project_id': str(project.id), 'supplier_count': len(output), 'suppliers': output}


def _schedule_impact_payload(project) -> dict:
    """Link PO items & requisition items to scheduled Activities and measure slip risk."""
    today = timezone.localdate()
    po_items = (
        PurchaseOrderItem.objects.filter(
            purchase_order__project=project,
            purchase_order__is_deleted=False,
            is_deleted=False,
            activity__isnull=False,
        )
        .exclude(purchase_order__delivery_status=PODeliveryStatus.CANCELLED)
        .select_related('purchase_order__supplier', 'material', 'activity', 'wbs_node')
    )

    impacts = []
    for it in po_items:
        activity = it.activity
        needed_date = activity.forecast_start or activity.planned_start
        if not needed_date:
            continue
        delivery_ref = it.actual_delivery_date or it.expected_delivery_date or it.purchase_order.expected_delivery_date
        if not delivery_ref:
            continue
        slip_days = (delivery_ref - needed_date).days
        slack = activity.total_slack_days
        exceeds_slack = (slack is not None and slip_days > slack)
        impacts.append({
            'source_type': 'purchase_order_item',
            'po_id': str(it.purchase_order_id),
            'po_number': it.purchase_order.po_number,
            'supplier_name': it.purchase_order.supplier.supplier_name,
            'material_code': it.material.material_code,
            'material_name': it.material.material_name,
            'wbs_code': it.wbs_node.wbs_code if it.wbs_node else None,
            'activity_id': str(activity.id),
            'activity_code': activity.activity_code,
            'activity_name': activity.activity_name,
            'is_critical': bool(activity.is_critical),
            'total_slack_days': slack,
            'activity_needed_date': needed_date.isoformat(),
            'expected_or_actual_delivery': delivery_ref.isoformat(),
            'delivery_status': it.delivery_status,
            'schedule_slip_days': slip_days,
            'at_risk': slip_days > 0,
            'critical_impact': bool(slip_days > 0 and (activity.is_critical or exceeds_slack)),
            'delay_reason': it.delay_reason or it.purchase_order.delay_reason,
        })

    # Also surface approved/pending requisition items linked to activities that don't yet have a PO
    req_items = (
        RequisitionItem.objects.filter(
            header__project=project,
            header__is_deleted=False,
            is_deleted=False,
            activity__isnull=False,
            purchase_order_items__isnull=True,
        )
        .exclude(status__in=[ItemStatus.DELIVERED, ItemStatus.CANCELLED])
        .exclude(header__status=RequisitionStatus.REJECTED)
        .select_related('header', 'material', 'activity', 'wbs_node')
    )
    for rit in req_items:
        activity = rit.activity
        needed_date = activity.forecast_start or activity.planned_start
        if not needed_date:
            continue
        days_until_needed = (needed_date - today).days
        req_by = rit.header.required_by_date
        slip_days = (req_by - needed_date).days if req_by else (0 if days_until_needed >= 0 else abs(days_until_needed))
        if days_until_needed <= 14 or slip_days > 0:
            impacts.append({
                'source_type': 'requisition_item_no_po',
                'po_id': None,
                'po_number': rit.header.requisition_number,
                'supplier_name': None,
                'material_code': rit.material.material_code,
                'material_name': rit.material.material_name,
                'wbs_code': rit.wbs_node.wbs_code if rit.wbs_node else None,
                'activity_id': str(activity.id),
                'activity_code': activity.activity_code,
                'activity_name': activity.activity_name,
                'is_critical': bool(activity.is_critical),
                'total_slack_days': activity.total_slack_days,
                'activity_needed_date': needed_date.isoformat(),
                'expected_or_actual_delivery': req_by.isoformat() if req_by else None,
                'delivery_status': rit.status,
                'schedule_slip_days': slip_days,
                'at_risk': slip_days > 0 or days_until_needed <= 7,
                'critical_impact': bool(activity.is_critical and (slip_days > 0 or days_until_needed <= 7)),
                'delay_reason': 'سفارش خرید هنوز صادر نشده است',
            })

    impacts.sort(key=lambda r: (not r['critical_impact'], -r['schedule_slip_days']))
    return {
        'project_id': str(project.id),
        'as_of_date': today.isoformat(),
        'total_linked_items': len(impacts),
        'at_risk_count': sum(1 for r in impacts if r['at_risk']),
        'critical_impact_count': sum(1 for r in impacts if r['critical_impact']),
        'items': impacts,
    }


def _payment_obligations_payload(project) -> dict:
    pos = (
        PurchaseOrder.objects.filter(project=project, is_deleted=False)
        .exclude(delivery_status=PODeliveryStatus.CANCELLED)
        .select_related('supplier', 'commitment')
    )
    rows = []
    tot_po = Decimal('0')
    tot_committed = Decimal('0')
    tot_paid = Decimal('0')
    tot_remaining = Decimal('0')

    for po in pos:
        rem = compute_po_remaining(po)
        tot_po += Decimal(str(rem['total_amount']))
        tot_committed += Decimal(str(rem['committed_amount']))
        tot_paid += Decimal(str(rem['paid_amount']))
        tot_remaining += Decimal(str(rem['remaining_balance']))
        rows.append({
            'po_id': str(po.id),
            'po_number': po.po_number,
            'supplier_id': str(po.supplier_id),
            'supplier_name': po.supplier.supplier_name,
            'currency': po.currency,
            'payment_terms': po.payment_terms,
            'commitment_id': str(po.commitment_id) if po.commitment_id else None,
            'commitment_number': po.commitment.commitment_number if po.commitment_id else None,
            **rem,
        })
    return {
        'project_id': str(project.id),
        'total_po_amount': float(tot_po),
        'total_committed_amount': float(tot_committed),
        'total_paid_amount': float(tot_paid),
        'total_remaining_balance': float(tot_remaining),
        'items': rows,
    }


def _upcoming_needs_payload(project, days: int = 30) -> dict:
    today = timezone.localdate()
    horizon = today + timezone.timedelta(days=days)
    items = (
        RequisitionItem.objects.filter(
            header__project=project,
            header__is_deleted=False,
            is_deleted=False,
        )
        .exclude(status__in=[ItemStatus.DELIVERED, ItemStatus.CANCELLED])
        .exclude(header__status=RequisitionStatus.REJECTED)
        .select_related('header__block', 'material', 'wbs_node', 'activity')
    )
    rows = []
    for it in items:
        needed = (
            it.header.required_by_date
            or (it.activity.forecast_start or it.activity.planned_start if it.activity_id else None)
        )
        if needed and needed > horizon:
            continue
        rows.append({
            'requisition_id': str(it.header_id),
            'requisition_number': it.header.requisition_number,
            'block_code': it.header.block.block_code,
            'material_code': it.material.material_code,
            'material_name': it.material.material_name,
            'wbs_code': it.wbs_node.wbs_code if it.wbs_node else None,
            'activity_code': it.activity.activity_code if it.activity_id else None,
            'requested_qty': float(it.requested_qty),
            'purchased_qty': float(it.purchased_qty),
            'remaining_qty': float(max((it.approved_qty or it.requested_qty) - it.purchased_qty, Decimal('0'))),
            'needed_date': needed.isoformat() if needed else None,
            'days_remaining': (needed - today).days if needed else None,
            'priority': it.header.priority,
            'status': it.status,
            'reason': it.reason,
        })
    rows.sort(key=lambda r: (r['needed_date'] is None, r['needed_date'] or '9999-12-31'))
    return {'project_id': str(project.id), 'horizon_days': days, 'count': len(rows), 'items': rows}


class DelayedPurchasesReportView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'view_procurement'

    def get(self, request, project_pk=None):
        project = get_object_or_404(Project, pk=project_pk)
        return Response(_delayed_purchases_payload(project))


class SupplierPerformanceReportView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'view_procurement'

    def get(self, request, project_pk=None):
        project = get_object_or_404(Project, pk=project_pk)
        return Response(_supplier_performance_payload(project))


class ScheduleImpactReportView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'view_procurement'

    def get(self, request, project_pk=None):
        project = get_object_or_404(Project, pk=project_pk)
        return Response(_schedule_impact_payload(project))


class PaymentObligationsReportView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'view_procurement'

    def get(self, request, project_pk=None):
        project = get_object_or_404(Project, pk=project_pk)
        return Response(_payment_obligations_payload(project))


class UpcomingNeedsReportView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'view_procurement'

    def get(self, request, project_pk=None):
        project = get_object_or_404(Project, pk=project_pk)
        raw_days = request.query_params.get('days', '30')
        try:
            days = max(1, min(int(raw_days), 365))
        except ValueError:
            days = 30
        return Response(_upcoming_needs_payload(project, days=days))


class ProcurementOverviewReportView(APIView):
    """Unified summary of all 10 expected Module 17 outputs."""

    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'view_procurement'

    def get(self, request, project_pk=None):
        project = get_object_or_404(Project, pk=project_pk)
        reqs = RequisitionHeader.objects.filter(project=project, is_deleted=False)
        pending_statuses = [
            RequisitionStatus.TECHNICAL_REVIEW,
            RequisitionStatus.WORKSHOP_APPROVAL,
            RequisitionStatus.CONTROL_CHECK,
            RequisitionStatus.PM_APPROVAL,
            RequisitionStatus.PROCUREMENT_QUEUE,
            RequisitionStatus.HQ_CONTROL_APPROVAL,
            RequisitionStatus.FINAL_APPROVAL,
        ]
        pos = PurchaseOrder.objects.filter(project=project, is_deleted=False).exclude(
            delivery_status=PODeliveryStatus.CANCELLED
        )
        delayed = _delayed_purchases_payload(project)
        suppliers = _supplier_performance_payload(project)
        obligations = _payment_obligations_payload(project)
        schedule = _schedule_impact_payload(project)
        upcoming = _upcoming_needs_payload(project, days=30)
        return Response({
            'project_id': str(project.id),
            'requisitions_total': reqs.count(),
            'pending_approvals_count': reqs.filter(status__in=pending_statuses).count(),
            'purchase_orders_total': pos.count(),
            'completed_purchases_count': pos.filter(delivery_status=PODeliveryStatus.DELIVERED).count(),
            'delayed_purchases_count': delayed['delayed_count'],
            'upcoming_needs_count': upcoming['count'],
            'suppliers_count': suppliers['supplier_count'],
            'quotes_total': SupplierQuote.objects.filter(project=project, is_deleted=False).count(),
            'total_po_amount': obligations['total_po_amount'],
            'total_paid_amount': obligations['total_paid_amount'],
            'total_remaining_balance': obligations['total_remaining_balance'],
            'schedule_at_risk_count': schedule['at_risk_count'],
            'schedule_critical_impact_count': schedule['critical_impact_count'],
            'delayed': delayed['items'][:10],
            'schedule_impact': schedule['items'][:10],
        })
