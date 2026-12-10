"""A.8.03 US1 tests: concurrent rebuild idempotency, override preservation, shared equipment, & derived lock (T009)."""
from __future__ import annotations

import threading
from datetime import date
from decimal import Decimal

import pytest

from common.reporting_units import SpecialtyUnit
from field_reports.models import (
    DailyReport,
    DailyReportActivity,
    DailyReportDerivedSource,
    DailyReportLabor,
    DailyReportMachineryRow,
    Equipment,
    LaborCategory,
    SiteStatus,
    WeatherCondition,
)
from field_reports.services.daily_report_aggregation import rebuild_daily_report_summary
from field_reports.tests.daily_report_summary_helpers import add_activity, add_labor, make_sub_report
from sub_reports.models import Discipline, DisciplineSubReportMachinery, SubReportStatus


SUMMARY_DATE = date(2026, 12, 8)


@pytest.mark.django_db(transaction=True)
class TestRebuildIdempotencyAndProvenance:
    def test_repeated_and_concurrent_rebuild_is_idempotent_and_preserves_overrides(self, project, user):
        b_sr = make_sub_report(
            project, user,
            unit=SpecialtyUnit.BUILDINGS,
            discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED,
            report_date=SUMMARY_DATE,
            weather_condition='clear',
            site_status='active',
        )
        e_sr = make_sub_report(
            project, user,
            unit=SpecialtyUnit.ELECTRICAL,
            discipline=Discipline.ELECTRICAL,
            status=SubReportStatus.APPROVED,
            report_date=SUMMARY_DATE,
            weather_condition='clear',
            site_status='active',
        )
        m_sr = make_sub_report(
            project, user,
            unit=SpecialtyUnit.MACHINERY,
            discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED,
            report_date=SUMMARY_DATE,
            weather_condition='clear',
            site_status='active',
        )

        add_activity(b_sr, description='Foundation concrete prep')
        add_labor(b_sr, title='Mason', category=LaborCategory.DIRECT, present=5, leave=1)
        add_labor(e_sr, title='Mason', category=LaborCategory.DIRECT, present=3, leave=0)

        shared_eq = Equipment.objects.create(
            project=project,
            equipment_code='EQ-SHARED-01',
            equipment_name='Tower Crane 01',
            equipment_type='Tower Crane',
            created_by=user,
        )
        DisciplineSubReportMachinery.objects.create(
            sub_report=m_sr,
            row_number=1,
            equipment_type='Tower Crane',
            equipment_ref=shared_eq,
            status_total=1,
            status_active=1,
            operating_hours=Decimal('4.00'),
        )
        DisciplineSubReportMachinery.objects.create(
            sub_report=b_sr,
            row_number=1,
            equipment_type='Tower Crane',
            equipment_ref=shared_eq,
            status_total=1,
            status_active=1,
            operating_hours=Decimal('3.00'),
        )

        # Initial build
        summary = rebuild_daily_report_summary(project.id, SUMMARY_DATE, user=user)

        # Set management opinion and authorized overrides on the draft summary
        summary.management_opinion = 'Approved shift note from PM'
        summary.weather_override = True
        summary.weather_condition = WeatherCondition.RAINY
        summary.site_status_override = True
        summary.site_status = SiteStatus.INACTIVE
        summary.inactivity_reason = 'weather'
        summary.save()

        # Mutate a unit row so fingerprint changes and rebuild runs full aggregation again
        add_activity(e_sr, description='Cable tray installation')

        barrier = threading.Barrier(2)
        errors = []

        def worker():
            from django.db import connection
            connection.close()
            try:
                barrier.wait(timeout=10)
                rebuild_daily_report_summary(project.id, SUMMARY_DATE, user=user)
            except Exception as exc:
                errors.append(exc)
            finally:
                connection.close()

        threads = [threading.Thread(target=worker) for _ in range(2)]
        for t in threads:
            t.start()
        for t in threads:
            t.join(timeout=20)

        assert errors == [], errors

        summary.refresh_from_db()
        assert summary.management_opinion == 'Approved shift note from PM'
        assert summary.weather_override is True
        assert summary.weather_condition == WeatherCondition.RAINY
        assert summary.site_status_override is True
        assert summary.site_status == SiteStatus.INACTIVE
        assert summary.inactivity_reason == 'weather'

        # Zero duplicate derived rows
        assert DailyReportActivity.objects.filter(report=summary, is_deleted=False).count() == 2
        mason_rows = DailyReportLabor.objects.filter(report=summary, job_title='Mason', is_deleted=False)
        assert mason_rows.count() == 1
        mason = mason_rows.first()
        assert mason.total_count == 8
        assert mason.shift_1_count == 0
        assert DailyReportDerivedSource.objects.filter(
            daily_report=summary, derived_kind='labor', derived_row_id=str(mason.id),
        ).count() == 2

        # Shared equipment deduplicated: 1 row, status_total == 1, 2 provenance entries
        mach_rows = DailyReportMachineryRow.objects.filter(
            report=summary, equipment_ref=shared_eq, is_deleted=False,
        )
        assert mach_rows.count() == 1
        mach = mach_rows.first()
        assert mach.status_total == 1
        assert mach.operating_hours == Decimal('7.00')
        assert DailyReportDerivedSource.objects.filter(
            daily_report=summary, derived_kind='machinery', derived_row_id=str(mach.id),
        ).count() == 2


@pytest.mark.django_db
class TestDerivedSummaryReadOnlyLock:
    def test_rejects_single_batch_offline_and_legacy_writes_on_derived_summary(
        self, settings, auth_client, project, user,
    ):
        settings.V2_OFFLINE_SYNC_ENABLED = True
        b_sr = make_sub_report(
            project, user,
            unit=SpecialtyUnit.BUILDINGS,
            discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED,
            report_date=SUMMARY_DATE,
        )
        add_activity(b_sr, description='Derived activity')
        summary = rebuild_daily_report_summary(project.id, SUMMARY_DATE, user=user)
        act_row = summary.activities.filter(is_deleted=False).first()
        assert act_row is not None

        base_url = f'/api/v1/projects/{project.id}/daily-reports/{summary.id}'

        def _err_code(resp):
            return resp.data.get('code') or (resp.data.get('error') or {}).get('code')

        # Single-row child create, patch, delete
        create_resp = auth_client.post(
            f'{base_url}/activities/',
            {'activity_description': 'Injected', 'shift': 'full'},
            format='json',
        )
        assert create_resp.status_code in (400, 403, 409)
        assert _err_code(create_resp) == 'derived_collection_read_only'

        patch_resp = auth_client.patch(
            f'{base_url}/activities/{act_row.id}/',
            {'activity_description': 'Mutated'},
            format='json',
        )
        assert patch_resp.status_code in (400, 403, 409)
        assert _err_code(patch_resp) == 'derived_collection_read_only'

        del_resp = auth_client.delete(f'{base_url}/activities/{act_row.id}/')
        assert del_resp.status_code in (400, 403, 409)
        assert _err_code(del_resp) == 'derived_collection_read_only'

        # Batch upsert on derived labor
        batch_resp = auth_client.post(
            f'{base_url}/labor/',
            [{'labor_category': 'direct', 'job_title': 'Mason', 'shift_1_count': 2}],
            format='json',
        )
        assert batch_resp.status_code in (400, 403, 409)
        assert _err_code(batch_resp) == 'derived_collection_read_only'

        # Legacy nested patch on report
        legacy_resp = auth_client.patch(
            f'{base_url}/',
            {'activities': [{'activity_description': 'Legacy inject', 'shift': 'full'}]},
            format='json',
        )
        assert legacy_resp.status_code in (400, 403, 409)
        assert _err_code(legacy_resp) == 'derived_readonly'

        # Legacy sync-batch
        sync_resp = auth_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/sync-batch/',
            [
                {
                    'local_id': 'batch-a803-readonly',
                    'report_date': SUMMARY_DATE.isoformat(),
                    'shift': 'full',
                    'activities': [{'activity_description': 'Offline legacy', 'shift': 'full'}],
                }
            ],
            format='json',
        )
        assert sync_resp.status_code == 200
        assert 'derived_readonly' in str(sync_resp.data['results'][0])

        # Verify zero mutations on derived summary
        act_row.refresh_from_db()
        assert act_row.activity_description == 'Derived activity'
        assert act_row.is_deleted is False
        assert DailyReportActivity.objects.filter(report=summary, is_deleted=False).count() == 1


@pytest.mark.django_db
class TestMaterialReconciliationAndWarehouseIsolation:
    def test_five_reconciliation_cases_types_read_only_get_post_refresh_and_drift(
        self, auth_client, project, user, other_user,
    ):
        from master_data.models import Unit
        from projects.models import Project, WBS
        from resources.models import InventoryTransaction, Material, TransactionType
        from sub_reports.models import DisciplineSubReportMaterial
        from field_reports.models import (
            DailyReportMaterial,
            MaterialTransactionType,
            ReconciliationStatus,
            ReportStatus,
        )
        from field_reports.services.daily_report_aggregation import compute_aggregation_fingerprint

        kg_unit = Unit.objects.create(unit_name='Kilogram', unit_symbol='kg')
        bag_unit = Unit.objects.create(unit_name='Bag', unit_symbol='bag')

        mat_cement = Material.objects.create(
            project=project, material_code='MAT-CEM', material_name='Cement', unit=bag_unit,
        )
        mat_steel = Material.objects.create(
            project=project, material_code='MAT-STL', material_name='Steel', unit=kg_unit,
        )

        # Project warehouse documents
        doc_match = InventoryTransaction.objects.create(
            project=project, material=mat_cement, tx_type=TransactionType.IN,
            quantity=Decimal('20.0000'), tx_date=SUMMARY_DATE,
            document_ref='WD-MATCH-01', created_by=user,
        )
        doc_mismatch = InventoryTransaction.objects.create(
            project=project, material=mat_steel, tx_type=TransactionType.IN,
            quantity=Decimal('100.0000'), tx_date=SUMMARY_DATE,
            document_ref='WD-MISMATCH-01', created_by=user,
        )
        doc_incompat = InventoryTransaction.objects.create(
            project=project, material=mat_cement, tx_type=TransactionType.IN,
            quantity=Decimal('50.0000'), tx_date=SUMMARY_DATE,
            document_ref='WD-UNIT-01', created_by=user,
        )

        # Foreign project document with matching ref (must never leak!)
        foreign_proj = Project.objects.create(
            project_code='PRJ-FOREIGN-REC', project_name='Foreign Project', employer='Other',
        )
        WBS.add_root(project=foreign_proj, wbs_code='1', wbs_name='Root')
        foreign_mat = Material.objects.create(
            project=foreign_proj, material_code='MAT-F-1', material_name='Foreign Steel', unit=kg_unit,
        )
        InventoryTransaction.objects.create(
            project=foreign_proj, material=foreign_mat, tx_type=TransactionType.IN,
            quantity=Decimal('15.0000'), tx_date=SUMMARY_DATE,
            document_ref='WD-FOREIGN-999', created_by=user,
        )

        w_sr = make_sub_report(
            project, user, unit=SpecialtyUnit.WAREHOUSE, discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED, report_date=SUMMARY_DATE,
        )

        # 1. Exact match receipt
        r_match = DisciplineSubReportMaterial.objects.create(
            sub_report=w_sr, transaction_type='receipt', material_ref=mat_cement,
            material_description='Cement match', quantity=Decimal('20.0000'), unit='bag',
            warehouse_document_reference='WD-MATCH-01',
        )
        # 2. Mismatch receipt
        r_mismatch = DisciplineSubReportMaterial.objects.create(
            sub_report=w_sr, transaction_type='receipt', material_ref=mat_steel,
            material_description='Steel mismatch', quantity=Decimal('80.0000'), unit='kg',
            warehouse_document_reference='WD-MISMATCH-01',
        )
        # 3. Incompatible unit receipt (ton vs bag)
        r_incompat = DisciplineSubReportMaterial.objects.create(
            sub_report=w_sr, transaction_type='receipt', material_ref=mat_cement,
            material_description='Cement wrong unit', quantity=Decimal('50.0000'), unit='ton',
            warehouse_document_reference='WD-UNIT-01',
        )
        # 4. Unset quantity receipt
        r_unset = DisciplineSubReportMaterial.objects.create(
            sub_report=w_sr, transaction_type='receipt', material_ref=mat_cement,
            material_description='Cement unset qty', quantity=None, unit='bag',
            warehouse_document_reference='WD-MATCH-01',
        )
        # 5. Cross-project doc ref consumption
        r_foreign = DisciplineSubReportMaterial.objects.create(
            sub_report=w_sr, transaction_type='consumption', material_ref=mat_steel,
            material_description='Steel foreign ref', quantity=Decimal('15.0000'), unit='kg',
            consumption_location='Block B', warehouse_document_reference='WD-FOREIGN-999',
        )
        # 6. Return and Waste (including explicit zero waste)
        r_return = DisciplineSubReportMaterial.objects.create(
            sub_report=w_sr, transaction_type='return', material_ref=mat_steel,
            material_description='Steel return', quantity=Decimal('5.0000'), unit='kg',
        )
        r_waste = DisciplineSubReportMaterial.objects.create(
            sub_report=w_sr, transaction_type='waste', material_ref=mat_steel,
            material_description='Steel zero waste', quantity=Decimal('0.0000'), unit='kg',
        )

        summary = rebuild_daily_report_summary(project.id, SUMMARY_DATE, user=user)
        detail_resp = auth_client.get(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/')
        assert detail_resp.status_code == 200
        ms = detail_resp.data['materials_summary']

        # Main table contains strictly verified matching receipts (r_match only; mismatch/incompat/unset stay in details)
        main_descs = {r['material_description'] for r in ms['main_table']}
        assert main_descs == {'Cement match'}
        detail_descs = {r['material_description'] for r in ms['details']}
        assert detail_descs == {
            'Steel mismatch', 'Cement wrong unit', 'Cement unset qty', 'Steel foreign ref', 'Steel return', 'Steel zero waste',
        }

        # Check transaction types mapped cleanly
        by_desc = {r['material_description']: r for r in detail_resp.data['materials']}
        assert by_desc['Steel foreign ref']['transaction_type'] == MaterialTransactionType.ISSUE
        assert by_desc['Steel return']['transaction_type'] == MaterialTransactionType.RETURN
        assert by_desc['Steel zero waste']['transaction_type'] == MaterialTransactionType.WASTE
        assert by_desc['Cement match']['reconciliation_reason'] == ''
        assert by_desc['Steel mismatch']['reconciliation_reason'] == 'quantity_mismatch'
        assert by_desc['Cement wrong unit']['reconciliation_reason'] == 'incompatible_unit'
        assert by_desc['Cement unset qty']['reconciliation_reason'] == 'quantity_unset'
        assert by_desc['Cement unset qty']['quantity'] is None
        assert by_desc['Cement unset qty']['quantity_is_unknown'] is True
        assert by_desc['Steel zero waste']['quantity'] == '0.0000'
        assert by_desc['Steel zero waste']['quantity_is_unknown'] is False

        # Grouped summary excludes None from sums and tracks unknown_quantity_count + return/waste
        grp_cement = next(g for g in ms['grouped_summary'] if g['material_description'] == 'Cement')
        assert grp_cement['unknown_quantity_count'] >= 1

        # GET materials-reconciliation must perform ZERO DB writes
        DailyReportMaterial.objects.filter(report=summary).update(
            reconciliation_checked_at=None, reconciliation_status=None, reconciliation_reason='',
        )
        rec_get = auth_client.get(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/')
        assert rec_get.status_code == 200
        assert rec_get.data['persisted'] is False
        # DB rows untouched by GET
        assert DailyReportMaterial.objects.filter(report=summary, reconciliation_checked_at__isnull=False).count() == 0

        items_by_desc = {i['material_description']: i for i in rec_get.data['items']}
        assert items_by_desc['Cement match']['status'] == 'match'
        assert items_by_desc['Cement match']['discrepancy_reason'] is None
        assert items_by_desc['Cement match']['cross_check']['advisory_only'] is True

        assert items_by_desc['Steel mismatch']['status'] == 'mismatch'
        assert items_by_desc['Steel mismatch']['discrepancy_reason'] == 'quantity_mismatch'
        assert items_by_desc['Steel mismatch']['recorded_qty'] == '80.0000'
        assert items_by_desc['Steel mismatch']['document_qty'] == '100.0000'

        assert items_by_desc['Cement wrong unit']['status'] == 'insufficient_data'
        assert items_by_desc['Cement wrong unit']['discrepancy_reason'] == 'incompatible_unit'
        assert items_by_desc['Cement wrong unit']['unit_compatible'] is False
        assert items_by_desc['Cement wrong unit']['document_unit'] == 'bag'
        assert items_by_desc['Cement wrong unit']['evidence']['resolved_document_id'] == str(doc_incompat.id)

        assert items_by_desc['Cement unset qty']['status'] == 'insufficient_data'
        assert items_by_desc['Cement unset qty']['discrepancy_reason'] == 'quantity_unset'
        assert items_by_desc['Cement unset qty']['quantity_is_unknown'] is True
        assert items_by_desc['Cement unset qty']['evidence']['resolved_document_id'] is None

        assert items_by_desc['Steel foreign ref']['status'] == 'insufficient_data'
        assert items_by_desc['Steel foreign ref']['discrepancy_reason'] == 'document_not_found'
        assert items_by_desc['Steel foreign ref']['evidence']['resolved_document_id'] is None

        # POST refresh persists results on editable draft
        rec_post = auth_client.post(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/')
        assert rec_post.status_code == 200
        assert rec_post.data['persisted'] is True
        assert DailyReportMaterial.objects.filter(report=summary, reconciliation_checked_at__isnull=False).count() == 7

        # Mutate upstream warehouse document -> invalidates aggregation fingerprint and resets receipt_resolved on delete
        fp_before = compute_aggregation_fingerprint(summary.reporting_configuration_id, [w_sr])
        doc_match.is_deleted = True
        doc_match.save(update_fields=['is_deleted'])
        fp_after = compute_aggregation_fingerprint(summary.reporting_configuration_id, [w_sr])
        assert fp_before != fp_after

        # Refresh via POST resets receipt_resolved back to False for deleted doc
        rec_post_2 = auth_client.post(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/')
        assert rec_post_2.status_code == 200
        row_match_db = DailyReportMaterial.objects.get(report=summary, material_description='Cement match')
        assert row_match_db.receipt_resolved is False
        assert row_match_db.reconciliation_status == ReconciliationStatus.INSUFFICIENT_DATA
        assert row_match_db.reconciliation_reason == 'document_not_found'

        # Approved report rejects POST refresh with report_locked while GET stays read-only with drift_detected
        def _err_code(resp):
            return resp.data.get('code') or (resp.data.get('error') or {}).get('code')

        summary.status = ReportStatus.APPROVED
        summary.save(update_fields=['status'])
        locked_post = auth_client.post(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/')
        assert locked_post.status_code in (400, 409)
        assert _err_code(locked_post) == 'report_locked'

        locked_get = auth_client.get(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/')
        assert locked_get.status_code == 200
        assert locked_get.data['persisted'] is False

        # Submitted, non-current, and deleted reports also refuse POST refresh
        summary.status = ReportStatus.SUBMITTED
        summary.save(update_fields=['status'])
        sub_post = auth_client.post(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/')
        assert sub_post.status_code in (400, 409)
        assert _err_code(sub_post) == 'report_not_editable'

        summary.status = ReportStatus.DRAFT
        summary.is_current = False
        summary.save(update_fields=['status', 'is_current'])
        hist_post = auth_client.post(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/')
        assert hist_post.status_code in (400, 409)
        assert _err_code(hist_post) == 'historical_rebuild_rejected'

        summary.is_current = True
        summary.is_deleted = True
        summary.save(update_fields=['is_current', 'is_deleted'])
        del_post = auth_client.post(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/')
        assert del_post.status_code in (400, 404, 409)
        if del_post.status_code != 404:
            assert _err_code(del_post) == 'rebuild_target_deleted'
