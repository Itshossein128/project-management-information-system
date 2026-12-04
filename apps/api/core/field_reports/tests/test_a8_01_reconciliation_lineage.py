"""Regressions for A.8.01 unit report lineage, date boundary, and lifecycle (FR-001, FR-003, FR-005)."""

from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo
from decimal import Decimal
import pytest
from django.core.management import call_command

from field_reports.models import DailyReport, ReportStatus
from field_reports.services import approve_report
from field_reports.services.correction_service import cancel_correction, open_correction
from field_reports.services.reconciliation_selector import get_official_daily_activities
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

    def test_tehran_report_day_boundaries_and_late_approval(self, user, other_user):
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        activity = project.activities.get(activity_code='ACT-A8-A')
        tehran = ZoneInfo('Asia/Tehran')
        start = datetime(2027, 6, 1, tzinfo=tehran).astimezone(timezone.utc)
        next_start = start + timedelta(days=1)
        tick = timedelta(microseconds=1)
        report_day = start.astimezone(tehran).date()
        approved_at = next_start + timedelta(days=2)
        reports = {}

        for index, timestamp in enumerate((start - tick, start, next_start - tick, next_start)):
            effective_day = timestamp.astimezone(tehran).date()
            report = reports.get(effective_day)
            if report is None:
                report = DailyReport.objects.create(
                    project=project, report_date=effective_day, shift='full',
                    status=ReportStatus.APPROVED, is_current=True, approved_at=approved_at,
                    created_by=user, approved_by=other_user,
                )
                reports[effective_day] = report
            report.activities.create(
                activity_ref=activity, activity_description=f'Boundary {index}', shift='shift_1',
                quantity=Decimal(2 ** index), quantity_measured=True, is_derived=True,
            )

        def selected(report_date):
            return {
                row.activity_description for row in get_official_daily_activities(project.id, report_date)
                if row.activity_description.startswith('Boundary')
            }

        before = selected(report_day - timedelta(days=1))
        through_day = selected(report_day)
        next_day = selected(report_day + timedelta(days=1))
        assert before == {'Boundary 0'}
        assert through_day - before == {'Boundary 1', 'Boundary 2'}
        assert next_day - through_day == {'Boundary 3'}
