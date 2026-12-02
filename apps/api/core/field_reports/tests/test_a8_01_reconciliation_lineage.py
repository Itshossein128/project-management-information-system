"""Regressions for A.8.01 unit report lineage, date boundary, and lifecycle (FR-001, FR-003, FR-005)."""

from datetime import date
from decimal import Decimal
import pytest
from django.core.management import call_command

from field_reports.models import DailyReport, ReportStatus
from field_reports.services import approve_report
from field_reports.services.correction_service import cancel_correction, open_correction
from projects.models import Project
from schedule.services.progress_service import calculate_reconciled_progress

@pytest.mark.django_db
class TestA801ReconciliationLineage:
    def test_lineage_traceability_and_draft_exclusion(self):
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        report_date = date(2027, 5, 22)

        # Baseline result with approved daily report
        res = calculate_reconciled_progress(project.id, report_date)
        assert res['status'] == 'available'
        assert Decimal(str(res['approved_physical_progress_pct'])) == Decimal('72.50')

        # Check provenance details
        activities = res['activities']
        assert len(activities) == 2
        act_a = next(a for a in activities if a['activity_code'] == 'ACT-A8-A')
        assert len(act_a['sources']) == 1
        assert act_a['sources'][0]['unit'] == 'buildings'
        assert Decimal(str(act_a['sources'][0]['contribution_value'])) == Decimal('1.00')

        # Mark daily report as DRAFT -> official progress should exclude it
        report = DailyReport.objects.get(project=project, report_date=report_date)
        report.status = ReportStatus.DRAFT
        report.save()

        res_draft = calculate_reconciled_progress(project.id, report_date)
        # Without approved daily report, approved cumulative quantity is 0
        assert Decimal(str(res_draft['approved_physical_progress_pct'])) == Decimal('0.00')

    def test_correction_and_cancel_lifecycle(self):
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        report_date = date(2027, 5, 22)

        report = DailyReport.objects.get(project=project, report_date=report_date)
        actor = report.approved_by
        correction = open_correction(source_report=report, user=actor, reason='Validate pending correction')
        corr_row = correction.result_report.activities.get(activity_ref__activity_code='ACT-A8-A')
        corr_row.quantity = Decimal('2.00')
        corr_row.save(update_fields=['quantity'])

        pending = calculate_reconciled_progress(project.id, report_date)
        assert pending['approved_physical_progress_pct'] == Decimal('72.50')
        assert {src['daily_report_id'] for act in pending['activities'] for src in act['sources']} == {str(report.pk)}

        cancel_correction(correction=correction, user=actor)
        restored = calculate_reconciled_progress(project.id, report_date)
        assert restored == pending

        correction = open_correction(source_report=report, user=actor, reason='Validate approved correction')
        corr_row = correction.result_report.activities.get(activity_ref__activity_code='ACT-A8-A')
        corr_row.quantity = Decimal('2.00')
        corr_row.save(update_fields=['quantity'])
        approve_report(correction.result_report, actor)
        replaced = calculate_reconciled_progress(project.id, report_date)
        assert replaced['approved_physical_progress_pct'] == Decimal('100.00')
        assert {src['daily_report_id'] for act in replaced['activities'] for src in act['sources']} == {
            str(correction.result_report_id)
        }
