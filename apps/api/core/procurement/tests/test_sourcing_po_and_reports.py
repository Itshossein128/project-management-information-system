"""Tests for supplier quotes (RFQ comparison), multi-item POs, delayed/schedule reports, and post-facto provisional GRN."""
from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

import pytest
from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient

from authentication.models import User
from cost_control.cbs_services import create_cbs_node
from cost_control.models import Payment, PaymentStatus
from master_data.models import ProjectMember, ProjectMemberRole, Role, RolePermission
from procurement.models import (
    Block,
    InventoryAllocation,
    ItemStatus,
    PODeliveryStatus,
    POPaymentStatus,
    RequisitionHeader,
    RequisitionItem,
    RequisitionScope,
    RequisitionStatus,
    RequisitionType,
)
from procurement.services.approval_engine import transition
from procurement.services.inventory_lock_service import HardStopError, issue_stock, record_grn
from projects.models import Activity, WBS
from resources.models import Material, Supplier


def _grant_perms(project, user, perms: list[str], role_name: str = 'proc_tester'):
    role, _ = Role.objects.get_or_create(role_name=role_name, defaults={'description': role_name})
    for p in perms:
        RolePermission.objects.get_or_create(role=role, permission_codename=p)
    member, _ = ProjectMember.objects.get_or_create(
        project=project, user=user, defaults={'status': 'active'}
    )
    ProjectMemberRole.objects.get_or_create(member=member, role=role)
    return member


@pytest.fixture
def proc_env(db, project, user):
    _grant_perms(project, user, ['view_procurement', 'edit_procurement', 'approve_procurement', 'edit_costs'])
    block = Block.objects.create(
        project=project,
        block_code='BLK-S1',
        block_name='Tower A',
        budget=Decimal('1000000'),
        created_by=user,
        updated_by=user,
    )
    wbs = WBS.objects.create(
        project=project,
        wbs_code='W-10',
        wbs_name='Foundation Concrete',
        depth=1,
        created_by=user,
        updated_by=user,
    )
    today = timezone.localdate()
    activity = Activity.objects.create(
        project=project,
        wbs=wbs,
        activity_code='ACT-10',
        activity_name='Pour Foundation',
        planned_start=today + timedelta(days=5),
        planned_finish=today + timedelta(days=15),
        is_critical=True,
        total_slack_days=0,
        created_by=user,
        updated_by=user,
    )
    mat_steel = Material.objects.create(
        project=project,
        material_code='MAT-ST',
        material_name='Rebar 16mm',
        estimated_total_qty=Decimal('500'),
    )
    mat_cement = Material.objects.create(
        project=project,
        material_code='MAT-CM',
        material_name='Portland Cement',
        estimated_total_qty=Decimal('1000'),
    )
    sup_a = Supplier.objects.create(
        project=project, supplier_name='SteelCo', supplier_code='SUP-A', created_by=user, updated_by=user
    )
    sup_b = Supplier.objects.create(
        project=project, supplier_name='BuildSupply', supplier_code='SUP-B', created_by=user, updated_by=user
    )
    req = RequisitionHeader.objects.create(
        project=project,
        block=block,
        scope=RequisitionScope.BLOCK,
        requisition_type=RequisitionType.PLANNED,
        status=RequisitionStatus.APPROVED,
        requested_by=user,
        request_date=today,
        required_by_date=today + timedelta(days=3),
        created_by=user,
        updated_by=user,
    )
    item_1 = RequisitionItem.objects.create(
        header=req,
        line_number=1,
        material=mat_steel,
        wbs_node=wbs,
        activity=activity,
        reason='Slab reinforcement',
        requested_qty=Decimal('100'),
        approved_qty=Decimal('100'),
        status=ItemStatus.APPROVED,
        created_by=user,
        updated_by=user,
    )
    item_2 = RequisitionItem.objects.create(
        header=req,
        line_number=2,
        material=mat_cement,
        wbs_node=wbs,
        activity=activity,
        reason='Slab concrete mix',
        requested_qty=Decimal('50'),
        approved_qty=Decimal('50'),
        status=ItemStatus.APPROVED,
        created_by=user,
        updated_by=user,
    )
    cbs = create_cbs_node(project_id=project.id, cbs_code='C.MAT', cbs_name='Materials', created_by=user)
    return {
        'project': project,
        'user': user,
        'block': block,
        'wbs': wbs,
        'activity': activity,
        'mat_steel': mat_steel,
        'mat_cement': mat_cement,
        'sup_a': sup_a,
        'sup_b': sup_b,
        'req': req,
        'item_1': item_1,
        'item_2': item_2,
        'cbs': cbs,
        'today': today,
    }


@pytest.mark.django_db
def test_full_rfq_compare_select_po_delivery_commitment_and_reports(auth_client, proc_env):
    p = proc_env['project']
    req = proc_env['req']
    today = proc_env['today']
    base = f'/api/v1/projects/{p.id}'

    # 1. Submit two competing quotes
    qa_resp = auth_client.post(
        f'{base}/quotes/',
        {
            'requisition': str(req.id),
            'supplier': str(proc_env['sup_a'].id),
            'quote_number': 'Q-A1',
            'quote_date': today.isoformat(),
            'expected_delivery_date': (today + timedelta(days=10)).isoformat(),
            'payment_terms': 'Net 30',
            'items': [
                {
                    'requisition_item': str(proc_env['item_1'].id),
                    'offered_qty': '100',
                    'unit_price': '500',
                    'lead_time_days': 10,
                },
                {
                    'requisition_item': str(proc_env['item_2'].id),
                    'offered_qty': '50',
                    'unit_price': '200',
                    'lead_time_days': 8,
                },
            ],
        },
        format='json',
    )
    assert qa_resp.status_code == status.HTTP_201_CREATED, qa_resp.content
    qa = qa_resp.json()
    assert Decimal(qa['total_amount']) == Decimal('60000')

    qb_resp = auth_client.post(
        f'{base}/quotes/',
        {
            'requisition': str(req.id),
            'supplier': str(proc_env['sup_b'].id),
            'quote_number': 'Q-B1',
            'quote_date': today.isoformat(),
            'expected_delivery_date': (today + timedelta(days=4)).isoformat(),
            'payment_terms': '50% advance',
            'items': [
                {
                    'requisition_item': str(proc_env['item_1'].id),
                    'offered_qty': '100',
                    'unit_price': '550',
                    'lead_time_days': 4,
                },
                {
                    'requisition_item': str(proc_env['item_2'].id),
                    'offered_qty': '50',
                    'unit_price': '180',
                    'lead_time_days': 4,
                },
            ],
        },
        format='json',
    )
    assert qb_resp.status_code == status.HTTP_201_CREATED, qb_resp.content
    qb = qb_resp.json()
    assert Decimal(qb['total_amount']) == Decimal('64000')

    # 2. Side-by-side comparison flags lowest total, fastest delivery, lowest item prices
    cmp_resp = auth_client.get(f'{base}/quotes/compare/?requisition={req.id}')
    assert cmp_resp.status_code == status.HTTP_200_OK
    cmp_data = cmp_resp.json()
    assert cmp_data['quote_count'] == 2
    by_id = {q['id']: q for q in cmp_data['quotes']}
    assert by_id[qa['id']]['is_lowest_total'] is True
    assert by_id[qb['id']]['is_lowest_total'] is False
    assert by_id[qb['id']]['is_fastest_delivery'] is True
    assert cmp_data['items'][0]['lowest_unit_price'] == 500.0
    assert cmp_data['items'][1]['lowest_unit_price'] == 180.0

    # 3. Select winner quote A -> quote B becomes rejected
    sel_resp = auth_client.post(f'{base}/quotes/{qa["id"]}/select/')
    assert sel_resp.status_code == status.HTTP_200_OK
    assert sel_resp.json()['is_selected'] is True
    assert auth_client.get(f'{base}/quotes/{qb["id"]}/').json()['status'] == 'rejected'

    # 4. Create multi-item PO from selected quote (expected delivery intentionally past activity start)
    po_resp = auth_client.post(
        f'{base}/quotes/{qa["id"]}/create-po/',
        {
            'order_date': (today - timedelta(days=10)).isoformat(),
            'expected_delivery_date': (today + timedelta(days=12)).isoformat(),
        },
        format='json',
    )
    assert po_resp.status_code == status.HTTP_201_CREATED, po_resp.content
    po = po_resp.json()
    assert Decimal(po['total_amount']) == Decimal('60000')
    assert len(po['items']) == 2
    assert po['delivery_status'] == PODeliveryStatus.ORDERED
    proc_env['item_1'].refresh_from_db()
    assert proc_env['item_1'].status == ItemStatus.ORDERED

    # 5. Create commitment from PO + check duplicate blocked + posted payment reduces remaining
    cm_resp = auth_client.post(
        f'{base}/purchase-orders/{po["id"]}/create-commitment/',
        {
            'commitment_number': 'CM-PO-001',
            'commitment_date': today.isoformat(),
            'cbs': str(proc_env['cbs'].id),
            'wbs': str(proc_env['wbs'].id),
        },
        format='json',
    )
    assert cm_resp.status_code == status.HTTP_201_CREATED, cm_resp.content
    cm = cm_resp.json()
    dup_resp = auth_client.post(
        f'{base}/purchase-orders/{po["id"]}/create-commitment/',
        {'commitment_number': 'CM-PO-002', 'commitment_date': today.isoformat()},
        format='json',
    )
    assert dup_resp.status_code == status.HTTP_400_BAD_REQUEST

    Payment.objects.create(
        project=p,
        commitment_id=cm['id'],
        amount=Decimal('25000'),
        currency='IRR',
        paid_at=today,
        document_ref='PAY-1',
        status=PaymentStatus.POSTED,
        created_by=proc_env['user'],
        updated_by=proc_env['user'],
    )

    po_after_pay = auth_client.get(f'{base}/purchase-orders/{po["id"]}/').json()
    assert po_after_pay['financials']['paid_amount'] == 25000.0
    assert po_after_pay['financials']['remaining_balance'] == 35000.0
    assert po_after_pay['financials']['payment_status'] == POPaymentStatus.PARTIAL

    # 6. Schedule impact flags critical slip (expected delivery = today+12 vs activity start = today+5)
    sch_resp = auth_client.get(f'{base}/reports/schedule-impact/')
    assert sch_resp.status_code == status.HTTP_200_OK
    sch = sch_resp.json()
    assert sch['critical_impact_count'] >= 1
    assert sch['items'][0]['schedule_slip_days'] == 7
    assert sch['items'][0]['critical_impact'] is True

    # 7. Partial delivery then full late delivery posts GRN & shows up in delayed-purchases report
    by_req_item = {it['requisition_item']: it['id'] for it in po['items']}
    po_item_1 = by_req_item[str(proc_env['item_1'].id)]
    po_item_2 = by_req_item[str(proc_env['item_2'].id)]
    partial_resp = auth_client.post(
        f'{base}/purchase-orders/{po["id"]}/record-delivery/',
        {
            'actual_delivery_date': (today + timedelta(days=2)).isoformat(),
            'post_grn': True,
            'deliveries': [{'po_item_id': po_item_1, 'delivered_qty': '40'}],
        },
        format='json',
    )
    assert partial_resp.status_code == status.HTTP_200_OK, partial_resp.content
    assert partial_resp.json()['delivery_status'] == PODeliveryStatus.PARTIALLY_DELIVERED

    full_resp = auth_client.post(
        f'{base}/purchase-orders/{po["id"]}/record-delivery/',
        {
            'actual_delivery_date': (today + timedelta(days=16)).isoformat(),
            'delay_reason': 'Customs clearance delay',
            'post_grn': True,
            'deliveries': [
                {'po_item_id': po_item_1, 'delivered_qty': '60'},
                {'po_item_id': po_item_2, 'delivered_qty': '50'},
            ],
        },
        format='json',
    )
    assert full_resp.status_code == status.HTTP_200_OK, full_resp.content
    assert full_resp.json()['delivery_status'] == PODeliveryStatus.DELIVERED
    assert InventoryAllocation.objects.filter(requisition_item=proc_env['item_1']).exists()

    # 8. Verify delayed purchases, supplier performance, obligations, upcoming needs, and overview reports
    delayed = auth_client.get(f'{base}/reports/delayed-purchases/').json()
    assert delayed['delayed_count'] == 1
    assert delayed['delivered_late_count'] == 1
    assert delayed['items'][0]['delay_days'] == 4
    assert delayed['items'][0]['delay_reason'] == 'Customs clearance delay'

    sup_rep = auth_client.get(f'{base}/reports/supplier-performance/').json()
    assert sup_rep['supplier_count'] == 2

    obl_rep = auth_client.get(f'{base}/reports/payment-obligations/').json()
    assert obl_rep['total_po_amount'] == 60000.0
    assert obl_rep['total_paid_amount'] == 25000.0
    assert obl_rep['total_remaining_balance'] == 35000.0

    up_rep = auth_client.get(f'{base}/reports/upcoming-needs/?days=30').json()
    assert 'items' in up_rep

    ov_rep = auth_client.get(f'{base}/reports/procurement-overview/').json()
    assert ov_rep['purchase_orders_total'] == 1
    assert ov_rep['completed_purchases_count'] == 1
    assert ov_rep['delayed_purchases_count'] == 1
    assert ov_rep['quotes_total'] == 2


@pytest.mark.django_db
def test_post_facto_provisional_grn_hard_stop_until_approved(db, project, user):
    block = Block.objects.create(
        project=project, block_code='BLK-PF', block_name='PF Block', created_by=user, updated_by=user
    )
    mat = Material.objects.create(project=project, material_code='MAT-PF', material_name='Cable')
    req = RequisitionHeader.objects.create(
        project=project,
        block=block,
        scope=RequisitionScope.BLOCK,
        requisition_type=RequisitionType.POST_FACTO,
        status=RequisitionStatus.FINAL_APPROVAL,
        requested_by=user,
        request_date=date.today(),
        created_by=user,
        updated_by=user,
    )
    item = RequisitionItem.objects.create(
        header=req,
        line_number=1,
        material=mat,
        requested_qty=Decimal('20'),
        approved_qty=Decimal('20'),
        created_by=user,
        updated_by=user,
    )

    alloc = record_grn(item, Decimal('20'), user)
    req.refresh_from_db()
    assert alloc.is_provisional is True
    assert req.is_grn_provisional is True

    with pytest.raises(HardStopError):
        issue_stock(alloc, Decimal('5'), user)

    transition(req, 'approve', user, comments='Approved after phone purchase')
    req.refresh_from_db()
    alloc.refresh_from_db()
    assert req.status == RequisitionStatus.APPROVED
    assert req.is_grn_provisional is False
    assert alloc.is_provisional is False

    issued = issue_stock(alloc, Decimal('5'), user)
    assert issued.issued_qty == Decimal('5')


@pytest.mark.django_db
def test_viewer_cannot_mutate_quotes_or_pos(db, proc_env):
    viewer = User.objects.create_user(username='proc_viewer', password='pw', full_name='Viewer')
    _grant_perms(proc_env['project'], viewer, ['view_procurement'], role_name='proc_viewer')
    client = APIClient()
    client.force_authenticate(user=viewer)
    base = f'/api/v1/projects/{proc_env["project"].id}'
    assert client.get(f'{base}/purchase-orders/').status_code == status.HTTP_200_OK
    assert client.post(f'{base}/quotes/', {}, format='json').status_code == status.HTTP_403_FORBIDDEN
    assert client.post(f'{base}/purchase-orders/', {}, format='json').status_code == status.HTTP_403_FORBIDDEN
