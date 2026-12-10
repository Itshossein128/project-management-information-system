"""A.8.03 US3 tests: zero-vs-unknown semantics, machinery conflicts, strict FR-013 labor, & Excel/PDF exports (T027)."""
from __future__ import annotations

from datetime import date
from decimal import Decimal
from io import BytesIO

import openpyxl
import pytest

from common.reporting_units import SpecialtyUnit
from field_reports.models import (
    DailyReportDerivedSource,
    DailyReportWorkedShift,
    Equipment,
    LaborCategory,
)
from field_reports.pdf import generate_daily_report_pdf
from field_reports.serializers import DailyReportDetailSerializer
from field_reports.services.daily_report_aggregation import rebuild_daily_report_summary
from field_reports.services.man_hours import compute_man_hours
from field_reports.shiraz_file4_excel import ShirazFile4ExcelBuilder
from field_reports.tests.daily_report_summary_helpers import add_labor, make_sub_report
from project_templates.models import ProjectTemplate
from project_templates.services import activate_project_reporting_configuration
from sub_reports.models import (
    Discipline,
    DisciplineSubReportMachinery,
    DisciplineSubReportMaterial,
    SubReportStatus,
)


SUMMARY_DATE = date(2026, 12, 8)


@pytest.mark.django_db
class TestMachineryConflictsAndZeroUnknown:
    def test_mixed_known_unknown_and_over_24h_clear_hours_preserve_sources_and_non_coercing_type_summaries(
        self, project, user,
    ):
        eq_mixed = Equipment.objects.create(
            project=project,
            equipment_code='EQ-MIX',
            equipment_name='Loader Mixed',
            equipment_type='Loader',
            created_by=user,
        )
        eq_over = Equipment.objects.create(
            project=project,
            equipment_code='EQ-OVER',
            equipment_name='Crane Over 24h',
            equipment_type='Crane',
            created_by=user,
        )
        eq_valid = Equipment.objects.create(
            project=project,
            equipment_code='EQ-OK',
            equipment_name='Roller Zero Stoppage',
            equipment_type='Roller',
            created_by=user,
        )

        sr_m = make_sub_report(
            project, user, unit=SpecialtyUnit.MACHINERY, discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED, report_date=SUMMARY_DATE,
        )
        sr_b = make_sub_report(
            project, user, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED, report_date=SUMMARY_DATE,
        )

        # Mixed known (6.00) + unknown (None) operating hours & conflicting status
        s1 = DisciplineSubReportMachinery.objects.create(
            sub_report=sr_m, row_number=1, equipment_type='Loader', equipment_ref=eq_mixed,
            status_total=1, status_active=1, operating_hours=Decimal('6.00'),
            stoppage_hours=Decimal('0.00'), repair_hours=Decimal('0.00'),
        )
        s2 = DisciplineSubReportMachinery.objects.create(
            sub_report=sr_b, row_number=1, equipment_type='Loader', equipment_ref=eq_mixed,
            status_total=1, status_ready=1, operating_hours=None,
            stoppage_hours=Decimal('0.00'), repair_hours=Decimal('0.00'),
        )

        # Combined > 24h across units (15 + 12 = 27h > 24h)
        o1 = DisciplineSubReportMachinery.objects.create(
            sub_report=sr_m, row_number=2, equipment_type='Crane', equipment_ref=eq_over,
            status_total=1, status_active=1, operating_hours=Decimal('15.00'),
            stoppage_hours=Decimal('0.00'), repair_hours=Decimal('0.00'),
        )
        o2 = DisciplineSubReportMachinery.objects.create(
            sub_report=sr_b, row_number=2, equipment_type='Crane', equipment_ref=eq_over,
            status_total=1, status_active=1, operating_hours=Decimal('12.00'),
            stoppage_hours=Decimal('0.00'), repair_hours=Decimal('0.00'),
        )

        # Non-conflicting <= 24h with explicit zero stoppage/repair
        DisciplineSubReportMachinery.objects.create(
            sub_report=sr_m, row_number=3, equipment_type='Roller', equipment_ref=eq_valid,
            status_total=1, status_active=1, operating_hours=Decimal('5.00'),
            stoppage_hours=Decimal('0.00'), repair_hours=Decimal('0.00'),
        )
        DisciplineSubReportMachinery.objects.create(
            sub_report=sr_b, row_number=3, equipment_type='Roller', equipment_ref=eq_valid,
            status_total=1, status_active=1, operating_hours=Decimal('4.00'),
            stoppage_hours=Decimal('0.00'), repair_hours=Decimal('0.00'),
        )

        summary = rebuild_daily_report_summary(project.id, SUMMARY_DATE, user=user)
        detail = DailyReportDetailSerializer(summary).data
        rows_by_eq = {str(r['equipment_ref']): r for r in detail['machinery']['rows']}
        ts_by_type = {t['equipment_type']: t for t in detail['machinery']['type_summaries']}

        mixed_row = rows_by_eq[str(eq_mixed.id)]
        assert mixed_row['operating_hours'] is None
        assert mixed_row['stoppage_hours'] == '0.00'
        assert set(mixed_row['conflict_flags']) >= {'conflicting_status', 'mixed_known_unknown_hours'}
        assert mixed_row['has_conflict'] is True
        assert DailyReportDerivedSource.objects.filter(
            daily_report=summary, derived_kind='machinery', derived_row_id=mixed_row['id'],
        ).count() == 2
        s1.refresh_from_db()
        s2.refresh_from_db()
        assert s1.operating_hours == Decimal('6.00')
        assert s2.operating_hours is None

        over_row = rows_by_eq[str(eq_over.id)]
        assert over_row['operating_hours'] is None
        assert over_row['stoppage_hours'] is None
        assert over_row['repair_hours'] is None
        assert 'hours_exceed_day_limit' in over_row['conflict_flags']
        assert over_row['has_conflict'] is True
        assert DailyReportDerivedSource.objects.filter(
            daily_report=summary, derived_kind='machinery', derived_row_id=over_row['id'],
        ).count() == 2
        o1.refresh_from_db()
        o2.refresh_from_db()
        assert o1.operating_hours == Decimal('15.00')
        assert o2.operating_hours == Decimal('12.00')

        valid_row = rows_by_eq[str(eq_valid.id)]
        assert valid_row['operating_hours'] == '9.00'
        assert valid_row['stoppage_hours'] == '0.00'
        assert valid_row['repair_hours'] == '0.00'
        assert valid_row['conflict_flags'] == []
        assert valid_row['has_conflict'] is False

        # Non-coercing type_summaries
        assert ts_by_type['Loader']['operating_hours'] is None
        assert ts_by_type['Loader']['hours_incomplete'] is True
        assert ts_by_type['Loader']['has_conflict'] is True
        assert ts_by_type['Crane']['operating_hours'] is None
        assert ts_by_type['Crane']['hours_incomplete'] is True
        assert ts_by_type['Crane']['has_conflict'] is True
        assert ts_by_type['Roller']['operating_hours'] == '9.00'
        assert ts_by_type['Roller']['stoppage_hours'] == '0.00'
        assert ts_by_type['Roller']['hours_incomplete'] is False
        assert ts_by_type['Roller']['has_conflict'] is False


@pytest.mark.django_db
class TestStrictFR013LaborAndExports:
    def test_compute_man_hours_never_falls_back_to_8h(self):
        assert compute_man_hours(
            'standard_shift_plus_overtime',
            present_count=5,
            overtime_person_hours=Decimal('2.00'),
            standard_shift_hours=None,
        ) is None

    def test_absent_or_incomplete_worked_shifts_keep_person_hours_unknown_even_with_config(
        self, project, user,
    ):
        template = ProjectTemplate.objects.create(
            template_name='Strict FR013 Template',
            project_type='residential',
            is_system=False,
            created_by=user,
        )
        cfg = activate_project_reporting_configuration(
            project=project,
            template=template,
            effective_from=date(2026, 1, 1),
            user=user,
        )
        cfg.standard_shift_hours = Decimal('9.00')
        cfg.save(update_fields=['standard_shift_hours'])

        sr = make_sub_report(
            project, user, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED, report_date=SUMMARY_DATE,
        )
        add_labor(sr, title='Mason', category=LaborCategory.DIRECT, present=4, leave=0)

        # Case 1: worked_shifts empty -> man_hours None despite standard_shift_hours=9
        summary = rebuild_daily_report_summary(project.id, SUMMARY_DATE, user=user)
        detail = DailyReportDetailSerializer(summary).data
        ls = detail['labor_summary']
        assert ls['totals']['counting_basis'] == 'row_headcount_sum'
        assert ls['totals']['man_hours_unknown'] is True
        assert ls['totals']['overall_man_hours'] is None
        assert ls['direct_summary'][0]['man_hours'] is None
        assert ls['direct_summary'][0]['man_hours_unknown'] is True

        # Case 2: worked_shifts has a shift with actual_duration_hours=None (incomplete) -> still None
        ws1 = DailyReportWorkedShift.objects.create(
            report=summary, shift_id=1, actual_duration_hours=Decimal('7.50'),
        )
        ws2 = DailyReportWorkedShift.objects.create(
            report=summary, shift_id=2, actual_duration_hours=None,
        )
        detail_incomplete = DailyReportDetailSerializer(summary).data
        assert detail_incomplete['labor_summary']['totals']['overall_man_hours'] is None
        assert detail_incomplete['labor_summary']['totals']['man_hours_unknown'] is True

        # Case 3: once all worked shifts have actual_duration_hours, compute from actual duration
        ws2.delete()
        summary.aggregation_fingerprint = ''
        summary.save(update_fields=['aggregation_fingerprint'])
        summary = rebuild_daily_report_summary(project.id, SUMMARY_DATE, user=user, report=summary)
        detail_complete = DailyReportDetailSerializer(summary).data
        assert detail_complete['labor_summary']['totals']['overall_man_hours'] == '30.00'
        assert detail_complete['labor_summary']['totals']['man_hours_unknown'] is False
        assert detail_complete['labor_summary']['direct_summary'][0]['man_hours'] == '30.00'

    def test_excel_and_pdf_preserve_zero_vs_unknown_and_accurate_labor_labels(
        self, project, user,
    ):
        sr_w = make_sub_report(
            project, user, unit=SpecialtyUnit.WAREHOUSE, discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED, report_date=SUMMARY_DATE,
        )
        sr_m = make_sub_report(
            project, user, unit=SpecialtyUnit.MACHINERY, discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED, report_date=SUMMARY_DATE,
        )
        sr_b = make_sub_report(
            project, user, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED, report_date=SUMMARY_DATE,
        )
        add_labor(sr_b, title='Mason', category=LaborCategory.DIRECT, present=3, leave=0)
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr_w, transaction_type='waste', material_description='Zero Waste Item',
            quantity=Decimal('0.0000'), unit='kg',
        )
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr_w, transaction_type='return', material_description='Unset Return Item',
            quantity=None, unit='kg',
        )
        DisciplineSubReportMachinery.objects.create(
            sub_report=sr_m, row_number=1, equipment_type='Unset Loader',
            status_total=1, status_active=1, operating_hours=None,
            stoppage_hours=Decimal('0.00'), repair_hours=None,
        )

        summary = rebuild_daily_report_summary(project.id, SUMMARY_DATE, user=user)

        excel_bytes, _ = ShirazFile4ExcelBuilder(summary, language='fa').build()
        wb = openpyxl.load_workbook(BytesIO(excel_bytes))
        ws = wb.active
        all_values = [cell.value for row in ws.iter_rows() for cell in row if cell.value is not None]
        joined_text = ' | '.join(str(v) for v in all_values)
        assert 'نفرروز' not in joined_text
        assert 'نفر-روز' not in joined_text

        # Unset Return Item row must NOT coerce None quantity to 0
        unset_row = next(
            r for r in ws.iter_rows(values_only=True) if 'Unset Return Item' in [str(c) for c in r if c is not None]
        )
        assert unset_row[3] in ('نامشخص', 'Unknown', '—', '', None)

        zero_row = next(
            r for r in ws.iter_rows(values_only=True) if 'Zero Waste Item' in [str(c) for c in r if c is not None]
        )
        assert float(zero_row[3]) == 0.0

        # Unset Loader row preserves operating=None/dash, stoppage=0.00, repair=None/dash
        loader_row = next(
            r for r in ws.iter_rows(values_only=True) if 'Unset Loader' in [str(c) for c in r if c is not None]
        )
        assert loader_row[7] in ('نامشخص', 'Unknown', '—', '', None)
        assert float(loader_row[8]) == 0.0
        assert loader_row[9] in ('نامشخص', 'Unknown', '—', '', None)

        # PDF generates cleanly without crashing on None quantities
        pdf_bytes, _ = generate_daily_report_pdf(summary, language='fa')
        assert pdf_bytes.startswith(b'%PDF')


@pytest.mark.django_db
class TestChangedSourceIntegrityAndCorrections:
    def test_orphan_cleanup_overrides_preserved_and_valid_empty_unit_report(
        self, project, user,
    ):
        from field_reports.models import DailyReportActivity, DailyReportMaterial
        from project_templates.models import ProjectTemplateRequiredUnit
        from sub_reports.models import DisciplineSubReportActivity

        day = date(2026, 10, 5)
        template = ProjectTemplate.objects.create(template_name='A8-03-US4-Tpl', created_by=user)
        ProjectTemplateRequiredUnit.objects.create(
            template=template, unit=SpecialtyUnit.BUILDINGS, display_order=0,
        )
        ProjectTemplateRequiredUnit.objects.create(
            template=template, unit=SpecialtyUnit.ELECTRICAL, display_order=1,
        )
        activate_project_reporting_configuration(
            project=project, template=template, effective_from=day, user=user,
        )

        sr_b = make_sub_report(
            project, user, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED, report_date=day,
        )
        sr_e = make_sub_report(
            project, user, unit=SpecialtyUnit.ELECTRICAL, discipline=Discipline.ELECTRICAL,
            status=SubReportStatus.SUBMITTED, report_date=day,
        )
        act_keep = DisciplineSubReportActivity.objects.create(
            sub_report=sr_b, row_number=1, activity_description='Pour slab',
            quantity=Decimal('10.0000'), unit='m3',
        )
        act_del = DisciplineSubReportActivity.objects.create(
            sub_report=sr_b, row_number=2, activity_description='Temporary bracing',
            quantity=Decimal('5.0000'), unit='pcs',
        )
        mat_del = DisciplineSubReportMaterial.objects.create(
            sub_report=sr_e, transaction_type='return', material_description='Cable spool',
            quantity=Decimal('2.0000'), unit='pcs',
        )

        # Valid empty submitted unit alongside non-empty unit (make electrical empty after rebuild test)
        summary = rebuild_daily_report_summary(project.id, day, user=user)
        summary.management_opinion = 'PM signed note preserved'
        summary.weather_override = True
        summary.weather_condition = 'cloudy'
        summary.save(update_fields=['management_opinion', 'weather_override', 'weather_condition'])

        assert summary.activities.filter(is_deleted=False).count() == 2
        assert summary.material_entries.filter(is_deleted=False).count() == 1

        # Edit one row, soft-delete act_del, and empty out sr_e (removing mat_del)
        act_keep.quantity = Decimal('14.0000')
        act_keep.save()
        act_del.is_deleted = True
        act_del.save()
        mat_del.is_deleted = True
        mat_del.save()
        sr_e.refresh_from_db()

        rebuilt = rebuild_daily_report_summary(project.id, day, user=user)
        rebuilt.refresh_from_db()

        assert rebuilt.management_opinion == 'PM signed note preserved'
        assert rebuilt.weather_override is True
        assert rebuilt.weather_condition == 'cloudy'

        active_acts = list(DailyReportActivity.objects.filter(report=rebuilt, is_deleted=False))
        assert len(active_acts) == 1
        assert active_acts[0].quantity == Decimal('14.0000')
        assert DailyReportMaterial.objects.filter(report=rebuilt, is_deleted=False).count() == 0

        # No orphaned DailyReportDerivedSource rows
        live_act_ids = {str(a.id) for a in active_acts}
        derived_act_ids = set(
            DailyReportDerivedSource.objects.filter(
                daily_report=rebuilt, derived_kind='activity',
            ).values_list('derived_row_id', flat=True)
        )
        assert derived_act_ids == live_act_ids
        assert DailyReportDerivedSource.objects.filter(
            daily_report=rebuilt, derived_kind='material',
        ).count() == 0

        # Empty valid eligible unit report still counts toward completeness without synthetic zero rows
        detail = DailyReportDetailSerializer(rebuilt).data
        assert detail['aggregation']['completeness']['state'] == 'complete'
        assert set(detail['aggregation']['completeness']['contributing_units']) == {
            SpecialtyUnit.BUILDINGS,
            SpecialtyUnit.ELECTRICAL,
        }

        # Soft-deleting sr_b altogether transitions rebuilt report cleanly to partial/0 rows
        sr_b.is_deleted = True
        sr_b.save()
        rebuilt_after_sr_del = rebuild_daily_report_summary(project.id, day, user=user)
        assert DailyReportActivity.objects.filter(report=rebuilt_after_sr_del, is_deleted=False).count() == 0
        assert DailyReportDerivedSource.objects.filter(
            daily_report=rebuilt_after_sr_del, derived_kind='activity',
        ).count() == 0

    def test_correction_cancel_approve_and_post_approval_drift(
        self, project, user, other_user, unit,
    ):
        from master_data.models import MemberStatus, ProjectMember, ProjectMemberRole, Role, RolePermission
        approver_user = other_user
        app_role = Role.objects.create(role_name='a803-approver-us4')
        for perm in ('view_project', 'view_reports', 'approve_reports'):
            RolePermission.objects.create(role=app_role, permission_codename=perm)
        app_member = ProjectMember.objects.create(
            project=project, user=approver_user, status=MemberStatus.ACTIVE,
        )
        ProjectMemberRole.objects.create(member=app_member, role=app_role)
        from field_reports.models import DailyReport, DailyReportActivity, ReportStatus
        from field_reports.services import correction_service
        from field_reports.services.daily_report_aggregation import build_aggregation_meta
        from resources.models import InventoryTransaction, Material, TransactionType

        day = date(2026, 10, 12)
        sr = make_sub_report(
            project, user, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED, report_date=day,
        )
        act = sr.activities.create(
            row_number=1, activity_description='Formwork', quantity=Decimal('20.0000'), unit='m2',
        )
        mat = Material.objects.create(project=project, material_name='Cement', material_code='CEM-DRIFT', unit=unit)
        tx = InventoryTransaction.objects.create(
            project=project, material=mat, tx_type=TransactionType.IN,
            quantity=Decimal('100.0000'), tx_date=day, document_ref='DOC-DRIFT-1',
            created_by=user,
        )
        mat_row = DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='receipt', material_description='Cement',
            quantity=Decimal('100.0000'), unit=(unit.unit_symbol or unit.unit_name), warehouse_document_reference='DOC-DRIFT-1',
        )

        v1 = rebuild_daily_report_summary(project.id, day, user=user)
        v1.status = ReportStatus.APPROVED
        v1.approved_by = approver_user
        v1.save(update_fields=['status', 'approved_by'])
        v1_fingerprint = v1.aggregation_fingerprint

        # Open & cancel correction: restores v1 cleanly
        corr_cancel = correction_service.open_correction(
            source_report=v1, user=user, reason='Accidental open',
        )
        correction_service.cancel_correction(correction=corr_cancel, user=user)
        v1.refresh_from_db()
        assert v1.is_current is True
        assert DailyReport.objects.filter(lineage_id=v1.lineage_id, is_deleted=False).count() == 1

        # Open replacement correction while modifying upstream warehouse document -> draft isolation
        from rest_framework.test import APIClient

        corr = correction_service.open_correction(
            source_report=v1, user=user, reason='Fix cement quantity',
        )
        draft_v2 = corr.result_report
        assert draft_v2.status == ReportStatus.DRAFT

        # Mutate upstream source (unit activity + warehouse tx) after v1 approval
        act.quantity = Decimal('25.0000')
        act.save()
        tx.quantity = Decimal('80.0000')
        tx.save()

        # v1 remains immutable and detects source drift
        v1.refresh_from_db()
        assert v1.aggregation_fingerprint == v1_fingerprint
        meta_v1 = build_aggregation_meta(project.id, day, report=v1)
        assert meta_v1['snapshot_source_comparison'] == 'changed'

        # Rebuild draft_v2 with current upstream state and approve correction
        rebuilt_v2 = rebuild_daily_report_summary(project.id, day, user=user)
        assert rebuilt_v2.id == draft_v2.id
        rebuilt_v2.status = ReportStatus.SUBMITTED
        rebuilt_v2.prepared_by = user
        rebuilt_v2.save(update_fields=['status', 'prepared_by'])
        app_client = APIClient()
        app_client.force_authenticate(user=approver_user)
        resp = app_client.post(f'/api/v1/projects/{project.pk}/daily-reports/{rebuilt_v2.pk}/approve/')
        assert resp.status_code == 200
        approved_v2 = DailyReport.objects.get(pk=rebuilt_v2.pk)
        approved_v2.refresh_from_db()
        assert approved_v2.status == ReportStatus.APPROVED
        assert approved_v2.is_current is True

        v1.refresh_from_db()
        assert v1.is_current is False
        # v1 activity & material snapshot values preserved while v2 shows updated 25.00 and mismatch
        assert DailyReportActivity.objects.get(report=v1).quantity == Decimal('20.0000')
        assert DailyReportActivity.objects.get(report=approved_v2).quantity == Decimal('25.0000')
        v2_mat = approved_v2.material_entries.get(is_deleted=False)
        assert v2_mat.reconciliation_status == 'mismatch'
        assert v2_mat.reconciliation_document_quantity == Decimal('80.0000')
