"""A.8.03 US1 tests: online Idempotency-Key & offline sync v2 replay uniqueness (T008)."""
from __future__ import annotations

from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest

from common.reporting_units import SpecialtyUnit
from projects.models import Stakeholder
from resources.models import InventoryTransaction, Material, TransactionType
from sub_reports.models import (
    Discipline,
    DisciplineSubReport,
    DisciplineSubReportActivity,
    DisciplineSubReportLabor,
    DisciplineSubReportMachinery,
    DisciplineSubReportMaterial,
    OfflineOperationReceipt,
    SubReportStatus,
)


REPORT_DATE = date(2026, 12, 8)


@pytest.fixture
def contractor(db, project, user):
    return Stakeholder.objects.create(
        project=project,
        name='Idempotency Contractor Co',
        role='contractor',
        created_by=user,
    )


@pytest.fixture
def material_item(db, project, unit):
    return Material.objects.create(
        project=project,
        material_code='MAT-IDEM-01',
        material_name='Portland Cement',
        unit=unit,
    )


@pytest.fixture
def warehouse_doc(db, project, material_item, user):
    return InventoryTransaction.objects.create(
        project=project,
        material=material_item,
        tx_type=TransactionType.IN,
        quantity=Decimal('20.0000'),
        tx_date=REPORT_DATE,
        document_ref='WD-IDEM-001',
        created_by=user,
    )


def _make_report(project, user, unit, discipline=Discipline.CIVIL):
    return DisciplineSubReport.objects.create(
        project=project,
        report_date=REPORT_DATE,
        unit=unit,
        discipline=discipline,
        status=SubReportStatus.DRAFT,
        is_current=True,
        created_by=user,
        updated_by=user,
    )


@pytest.mark.django_db
class TestOnlineUnitSectionIdempotency:
    @pytest.mark.parametrize('header_name', ['HTTP_IDEMPOTENCY_KEY', 'HTTP_X_OPERATION_ID'])
    def test_online_section_creates_deduplicate_across_all_four_sections(
        self,
        auth_client,
        project,
        user,
        activity,
        approved_measurement,
        contractor,
        material_item,
        warehouse_doc,
        header_name,
    ):
        activity.status = 'in_progress'
        activity.is_deleted = False
        activity.save(update_fields=['status', 'is_deleted'])

        b_report = _make_report(project, user, SpecialtyUnit.BUILDINGS, Discipline.CIVIL)
        m_report = _make_report(project, user, SpecialtyUnit.MACHINERY, Discipline.CIVIL)
        w_report = _make_report(project, user, SpecialtyUnit.WAREHOUSE, Discipline.CIVIL)

        sections = [
            (
                f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{b_report.id}/activities/',
                {
                    'shift': 'shift_1',
                    'activity_ref': str(activity.id),
                    'activity_description': 'Excavation zone A',
                    'contractor_ref': str(contractor.id),
                    'crew_name': 'Crew A',
                    'quantity': '5.00',
                    'unit': 'm3',
                },
                DisciplineSubReportActivity,
                {'sub_report': b_report, 'is_deleted': False},
            ),
            (
                f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{b_report.id}/labor/',
                {
                    'labor_category': 'direct',
                    'job_title': 'Mason',
                    'present_count': 4,
                    'leave_count': 1,
                    'overtime_hours': '2.00',
                },
                DisciplineSubReportLabor,
                {'sub_report': b_report, 'is_deleted': False},
            ),
            (
                f'/api/v1/projects/{project.id}/units/machinery/daily-reports/{m_report.id}/machinery/',
                {
                    'equipment_type': 'Excavator',
                    'status_total': 1,
                    'status_active': 1,
                    'status_ready': 0,
                    'status_inactive': 0,
                    'status_under_repair': 0,
                    'operating_hours': '6.00',
                },
                DisciplineSubReportMachinery,
                {'sub_report': m_report, 'is_deleted': False},
            ),
            (
                f'/api/v1/projects/{project.id}/units/warehouse/daily-reports/{w_report.id}/materials/',
                {
                    'transaction_type': 'receipt',
                    'material_ref': str(material_item.id),
                    'material_description': 'Portland Cement',
                    'quantity': '20.0000',
                    'unit': 'm3',
                    'warehouse_document_reference': 'WD-IDEM-001',
                },
                DisciplineSubReportMaterial,
                {'sub_report': w_report, 'is_deleted': False},
            ),
        ]

        for url, payload, model, qs_filter in sections:
            op_key = str(uuid4())
            first = auth_client.post(url, payload, format='json', **{header_name: op_key})
            assert first.status_code == 201, first.content
            assert len(first.data) == 1
            assert OfflineOperationReceipt.objects.filter(
                project=project, actor=user, operation_id=op_key,
            ).count() == 1

            replay = auth_client.post(url, payload, format='json', **{header_name: op_key})
            assert replay.status_code == 200, replay.content
            assert replay['X-Idempotent-Replay'] == 'true'
            assert replay.data == first.data
            assert model.objects.filter(**qs_filter).count() == 1
            assert OfflineOperationReceipt.objects.filter(
                project=project, actor=user, operation_id=op_key,
            ).count() == 1

    def test_reused_idempotency_key_with_differing_payload_returns_409(
        self, auth_client, project, user, material_item, warehouse_doc,
    ):
        w_report = _make_report(project, user, SpecialtyUnit.WAREHOUSE, Discipline.CIVIL)
        url = f'/api/v1/projects/{project.id}/units/warehouse/daily-reports/{w_report.id}/materials/'
        op_key = str(uuid4())

        payload_1 = {
            'transaction_type': 'receipt',
            'material_ref': str(material_item.id),
            'material_description': 'Portland Cement',
            'quantity': '10.0000',
            'unit': 'm3',
            'warehouse_document_reference': 'WD-IDEM-001',
        }
        payload_2 = {
            **payload_1,
            'quantity': '15.0000',
        }

        first = auth_client.post(url, payload_1, format='json', HTTP_IDEMPOTENCY_KEY=op_key)
        assert first.status_code == 201, first.content

        conflict = auth_client.post(url, payload_2, format='json', HTTP_IDEMPOTENCY_KEY=op_key)
        assert conflict.status_code == 409, conflict.content
        assert conflict.data['error']['code'] == 'operation_id_reused'
        assert DisciplineSubReportMaterial.objects.filter(sub_report=w_report, is_deleted=False).count() == 1

    def test_malformed_idempotency_key_returns_400_without_mutation(
        self, auth_client, project, user,
    ):
        b_report = _make_report(project, user, SpecialtyUnit.BUILDINGS, Discipline.CIVIL)
        url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{b_report.id}/labor/'
        resp = auth_client.post(
            url,
            {
                'labor_category': 'direct',
                'job_title': 'Mason',
                'present_count': 2,
                'leave_count': 0,
            },
            format='json',
            HTTP_IDEMPOTENCY_KEY='not-a-valid-uuid',
        )
        assert resp.status_code == 400, resp.content
        assert resp.data['error']['code'] == 'invalid_idempotency_key'
        assert DisciplineSubReportLabor.objects.filter(sub_report=b_report, is_deleted=False).count() == 0


@pytest.mark.django_db
class TestOfflineSyncV2ResourceReplayUniqueness:
    def test_offline_sync_v2_replay_creates_exactly_one_row_per_operation_and_client_row(
        self, settings, auth_client, project, user, activity, approved_measurement, contractor, material_item, warehouse_doc,
    ):
        settings.V2_OFFLINE_SYNC_ENABLED = True
        activity.status = 'in_progress'
        activity.is_deleted = False
        activity.save(update_fields=['status', 'is_deleted'])

        local_b_id = str(uuid4())
        local_w_id = str(uuid4())
        create_b_op = str(uuid4())
        create_w_op = str(uuid4())
        act_op = str(uuid4())
        lab_op = str(uuid4())
        mat_op = str(uuid4())
        act_client = str(uuid4())
        lab_client = str(uuid4())
        mat_client = str(uuid4())

        operations = [
            {
                'operation_id': create_b_op,
                'local_report_id': local_b_id,
                'scope': {'kind': 'unit', 'unit': 'buildings', 'report_date': '2026-12-08', 'report_id': None},
                'action': 'create_report',
                'target': {'kind': 'header'},
                'base_revision': None,
                'depends_on': [],
                'payload': {'form_code': 'OFF-B'},
            },
            {
                'operation_id': act_op,
                'local_report_id': local_b_id,
                'scope': {'kind': 'unit', 'unit': 'buildings', 'report_date': '2026-12-08', 'report_id': None},
                'action': 'create',
                'target': {'kind': 'activity', 'client_id': act_client, 'server_id': None},
                'base_revision': None,
                'depends_on': [create_b_op],
                'payload': {
                    'row_number': 1,
                    'shift': 'shift_1',
                    'activity_ref': str(activity.id),
                    'activity_description': 'Offline sync activity',
                    'contractor_ref': str(contractor.id),
                    'crew_name': 'Crew Offline',
                    'quantity': '3.00',
                    'unit': 'm3',
                },
            },
            {
                'operation_id': lab_op,
                'local_report_id': local_b_id,
                'scope': {'kind': 'unit', 'unit': 'buildings', 'report_date': '2026-12-08', 'report_id': None},
                'action': 'create',
                'target': {'kind': 'labor', 'client_id': lab_client, 'server_id': None},
                'base_revision': None,
                'depends_on': [create_b_op],
                'payload': {'labor_category': 'direct', 'job_title': 'Mason', 'present_count': 5},
            },
            {
                'operation_id': create_w_op,
                'local_report_id': local_w_id,
                'scope': {'kind': 'unit', 'unit': 'warehouse', 'report_date': '2026-12-08', 'report_id': None},
                'action': 'create_report',
                'target': {'kind': 'header'},
                'base_revision': None,
                'depends_on': [],
                'payload': {'form_code': 'OFF-W'},
            },
            {
                'operation_id': mat_op,
                'local_report_id': local_w_id,
                'scope': {'kind': 'unit', 'unit': 'warehouse', 'report_date': '2026-12-08', 'report_id': None},
                'action': 'create',
                'target': {'kind': 'material', 'client_id': mat_client, 'server_id': None},
                'base_revision': None,
                'depends_on': [create_w_op],
                'payload': {
                    'transaction_type': 'receipt',
                    'material_ref': str(material_item.id),
                    'material_description': 'Portland Cement',
                    'quantity': '20.0000',
                    'unit': 'm3',
                    'warehouse_document_reference': 'WD-IDEM-001',
                },
            },
        ]

        url = f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/'
        first = auth_client.post(url, {'contract_version': 2, 'operations': operations}, format='json')
        assert first.status_code == 200, first.content
        assert len(first.data['synced_ids']) == 5

        replay = auth_client.post(url, {'contract_version': 2, 'operations': operations}, format='json')
        assert replay.status_code == 200, replay.content
        assert replay.data['synced_ids'] == first.data['synced_ids']

        # Also verify re-sending with a new operation_id but same client_id / client_row_id
        # on the resolved report deduplicates without creating a duplicate row.
        b_report = DisciplineSubReport.objects.get(project=project, unit='buildings', form_code='OFF-B')
        dup_client_op = {
            'operation_id': str(uuid4()),
            'local_report_id': local_b_id,
            'scope': {'kind': 'unit', 'unit': 'buildings', 'report_date': '2026-12-08', 'report_id': str(b_report.id)},
            'action': 'create',
            'target': {'kind': 'labor', 'client_id': lab_client, 'server_id': None},
            'base_revision': None,
            'depends_on': [],
            'payload': {'labor_category': 'direct', 'job_title': 'Mason', 'present_count': 5},
        }
        dup_resp = auth_client.post(url, {'contract_version': 2, 'operations': [dup_client_op]}, format='json')
        assert dup_resp.status_code == 200, dup_resp.content
        assert dup_resp.data['results'][0]['outcome'] == 'success'
        assert dup_resp.data['results'][0]['target']['server_id'] == (
            next(r for r in first.data['results'] if r['operation_id'] == lab_op)['target']['server_id']
        )

        assert DisciplineSubReportActivity.objects.filter(sub_report=b_report, is_deleted=False).count() == 1
        assert DisciplineSubReportLabor.objects.filter(sub_report=b_report, is_deleted=False).count() == 1
        assert DisciplineSubReportMaterial.objects.filter(sub_report__project=project, is_deleted=False).count() == 1
        for op_id in (create_b_op, create_w_op, act_op, lab_op, mat_op):
            assert OfflineOperationReceipt.objects.filter(project=project, actor=user, operation_id=op_id).count() == 1


@pytest.mark.django_db
class TestUnitMaterialsTypesZeroAndUnsetValidation:
    def test_online_and_offline_v2_support_return_waste_zero_and_unset_and_reject_negative(
        self, settings, auth_client, project, user, material_item, warehouse_doc,
    ):
        settings.V2_OFFLINE_SYNC_ENABLED = True
        w_report = _make_report(project, user, SpecialtyUnit.WAREHOUSE, Discipline.CIVIL)
        url = f'/api/v1/projects/{project.id}/units/warehouse/daily-reports/{w_report.id}/materials/'

        # Accept receipt=0, consumption=0.00, return=None, waste=0
        valid_payloads = [
            {
                'transaction_type': 'receipt',
                'material_ref': str(material_item.id),
                'material_description': 'Cement',
                'quantity': '0',
                'unit': 'm3',
                'warehouse_document_reference': 'WD-IDEM-001',
            },
            {
                'transaction_type': 'consumption',
                'material_ref': str(material_item.id),
                'material_description': 'Cement',
                'quantity': '0.00',
                'unit': 'm3',
                'consumption_location': 'Block A',
            },
            {
                'transaction_type': 'return',
                'material_ref': str(material_item.id),
                'material_description': 'Cement Return',
                'quantity': None,
                'unit': 'm3',
            },
            {
                'transaction_type': 'waste',
                'material_ref': str(material_item.id),
                'material_description': 'Cement Waste',
                'quantity': '0.0000',
                'unit': 'm3',
            },
        ]
        for p in valid_payloads:
            resp = auth_client.post(url, p, format='json')
            assert resp.status_code == 201, resp.content
            row = resp.data[0]
            assert row['transaction_type'] == p['transaction_type']
            if p['quantity'] is None:
                assert row['quantity'] is None
            else:
                assert Decimal(row['quantity']) == Decimal('0.0000')

        # Reject negative quantity with quantity_must_be_positive & updated non-negative message
        neg = auth_client.post(
            url,
            {
                'transaction_type': 'waste',
                'material_description': 'Negative Waste',
                'quantity': '-1.5',
                'unit': 'm3',
            },
            format='json',
        )
        assert neg.status_code == 422, neg.content
        assert neg.data['error']['code'] == 'quantity_must_be_positive'
        msg = neg.data['error']['details']['errors'][0]['message']
        assert 'بزرگ‌تر از صفر' not in msg
        assert 'strictly greater than zero' not in msg.lower()

        # Offline sync v2 also accepts return/waste/0/None and rejects negative
        sync_url = f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/'
        op_ret = str(uuid4())
        op_waste = str(uuid4())
        op_neg = str(uuid4())
        sync_resp = auth_client.post(
            sync_url,
            {
                'contract_version': 2,
                'operations': [
                    {
                        'operation_id': op_ret,
                        'local_report_id': str(w_report.id),
                        'scope': {'kind': 'unit', 'unit': 'warehouse', 'report_date': '2026-12-08', 'report_id': str(w_report.id)},
                        'action': 'create',
                        'target': {'kind': 'material', 'client_id': str(uuid4()), 'server_id': None},
                        'base_revision': None,
                        'depends_on': [],
                        'payload': {
                            'transaction_type': 'return',
                            'material_description': 'Offline Return',
                            'quantity': None,
                            'unit': 'kg',
                        },
                    },
                    {
                        'operation_id': op_waste,
                        'local_report_id': str(w_report.id),
                        'scope': {'kind': 'unit', 'unit': 'warehouse', 'report_date': '2026-12-08', 'report_id': str(w_report.id)},
                        'action': 'create',
                        'target': {'kind': 'material', 'client_id': str(uuid4()), 'server_id': None},
                        'base_revision': None,
                        'depends_on': [],
                        'payload': {
                            'transaction_type': 'waste',
                            'material_description': 'Offline Zero Waste',
                            'quantity': '0',
                            'unit': 'kg',
                        },
                    },
                    {
                        'operation_id': op_neg,
                        'local_report_id': str(w_report.id),
                        'scope': {'kind': 'unit', 'unit': 'warehouse', 'report_date': '2026-12-08', 'report_id': str(w_report.id)},
                        'action': 'create',
                        'target': {'kind': 'material', 'client_id': str(uuid4()), 'server_id': None},
                        'base_revision': None,
                        'depends_on': [],
                        'payload': {
                            'transaction_type': 'waste',
                            'material_description': 'Offline Negative',
                            'quantity': '-2',
                            'unit': 'kg',
                        },
                    },
                ],
            },
            format='json',
        )
        assert sync_resp.status_code == 200, sync_resp.content
        by_op = {r['operation_id']: r for r in sync_resp.data['results']}
        assert by_op[op_ret]['outcome'] == 'success'
        assert by_op[op_waste]['outcome'] == 'success'
        assert by_op[op_neg]['outcome'] == 'validation_error'
        assert by_op[op_neg]['error']['code'] == 'quantity_must_be_positive'
