"""Regressions for A.8.01 unit report lineage, date boundary, and lifecycle (FR-001, FR-003, FR-005)."""

from datetime import date
from decimal import Decimal
import pytest
from django.core.management import call_command

from field_reports.models import DailyReport, ReportStatus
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

        # When a correction is open (is_current=False for original, draft for correction),
        # the unapproved correction does not contribute
        report = DailyReport.objects.get(project=project, report_date=report_date)
        report.is_current = False
        report.save()

        res_open_corr = calculate_reconciled_progress(project.id, report_date)
        assert Decimal(str(res_open_corr['approved_physical_progress_pct'])) == Decimal('0.00')

        # When correction is cancelled, original becomes current again -> restored
        report.is_current = True
        report.save()
        res_restored = calculate_reconciled_progress(project.id, report_date)
        assert Decimal(str(res_restored['approved_physical_progress_pct'])) == Decimal('72.50')
