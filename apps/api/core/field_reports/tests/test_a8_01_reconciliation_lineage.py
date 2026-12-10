"""Regressions for A.8.01 unit report lineage, date boundary, and lifecycle (FR-001, FR-003, FR-005)."""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest
from django.core.management import call_command

from field_reports.models import (
    DailyReport,
    DailyReportActivity,
    DailyReportDerivedSource,
    ReportStatus,
)
from field_reports.services import approve_report
from field_reports.services.correction_service import cancel_correction, open_correction
from field_reports.services.reconciliation_selector import (
    get_activity_sources_and_lineage,
    get_official_daily_activities,
)
from projects.models import Activity, ActivityStatus, Project, WBS
from schedule.services.progress_service import calculate_reconciled_progress
from sub_reports.models import Discipline, DisciplineSubReport, DisciplineSubReportActivity, SubReportStatus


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

        # Check provenance details including distinct unit vs daily status
        activities = res['activities']
        assert len(activities) == 2
        act_a = next(a for a in activities if a['activity_code'] == 'ACT-A8-A')
        assert len(act_a['sources']) == 1
        src = act_a['sources'][0]
        assert src['unit'] == 'buildings'
        assert Decimal(str(src['contribution_value'])) == Decimal('1.00')
        assert src['status'] == 'approved'
        assert src['daily_report_status'] == 'approved'
        assert src['can_view_source'] is True
        assert src['is_correction'] is False
        assert src['original_report_date'] == '2027-05-22'

        # Mark daily report as DRAFT -> official progress should exclude it
        report = DailyReport.objects.get(project=project, report_date=report_date)
        report.status = ReportStatus.DRAFT
        report.save()

        res_draft = calculate_reconciled_progress(project.id, report_date)
        # Without approved daily report, approved cumulative quantity is 0
        assert Decimal(str(res_draft['approved_physical_progress_pct'])) == Decimal('0.00')

    def test_non_derived_and_cross_project_activities_and_sources_excluded(self, user):
        """Manual (is_derived=False) rows, cross-project activities, and cross-project sources are excluded."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        report_date = date(2027, 5, 22)
        report = DailyReport.objects.get(project=project, report_date=report_date)
        act_a = project.activities.get(activity_code='ACT-A8-A')

        # 1. Manual (is_derived=False) row on the approved daily report must NOT contribute
        manual_row = DailyReportActivity.objects.create(
            report=report,
            activity_ref=act_a,
            activity_description='Manual non-derived row',
            shift='shift_1',
            quantity=Decimal('1.00'),
            quantity_measured=True,
            unit='m³',
            is_derived=False,
        )

        # 2. Cross-project activity reference on a derived row must NOT contribute
        other_project = Project.objects.create(
            project_code='SIM-A8-OTHER',
            project_name='Other Project',
            employer='Other Employer',
            start_date=date(2027, 5, 1),
            status='active',
        )
        other_wbs = WBS.add_root(
            project=other_project,
            wbs_code='WBS-OTH',
            wbs_name='Other WBS',
            created_by=user,
        )
        other_act = Activity.objects.create(
            project=other_project,
            wbs=other_wbs,
            activity_code='ACT-OTH-1',
            activity_name='Other Activity',
            status=ActivityStatus.IN_PROGRESS,
            created_by=user,
        )
        cross_act_row = DailyReportActivity.objects.create(
            report=report,
            activity_ref=other_act,
            activity_description='Cross-project activity row',
            shift='shift_1',
            quantity=Decimal('5.00'),
            quantity_measured=True,
            unit='m³',
            is_derived=True,
        )

        official_ids = {row.id for row in get_official_daily_activities(project.id, report_date)}
        assert manual_row.id not in official_ids
        assert cross_act_row.id not in official_ids

        # 3. Cross-project source_report link attached to a legitimate derived row must be filtered out
        foreign_sub = DisciplineSubReport.objects.create(
            project=other_project,
            report_date=report_date,
            discipline=Discipline.CIVIL,
            unit='buildings',
            status=SubReportStatus.APPROVED,
            created_by=user,
            is_current=True,
            version_number=1,
        )
        dra_a = report.activities.get(activity_ref=act_a, is_derived=True)
        DailyReportDerivedSource.objects.create(
            daily_report=report,
            derived_kind='activity',
            derived_row_id=str(dra_a.pk),
            source_report=foreign_sub,
            source_report_id_snapshot=foreign_sub.pk,
            source_report_version=1,
            source_unit='buildings',
            source_row_kind='activity',
            source_row_id='foreign-row-1',
            contribution_value=Decimal('9.00'),
            ordinal=99,
        )

        lineage = get_activity_sources_and_lineage([dra_a.pk], project_id=project.id)
        returned_source_ids = {s['source_report_id'] for s in lineage.get(str(dra_a.pk), [])}
        assert str(foreign_sub.pk) not in returned_source_ids

        # Official progress remains strictly 72.50%
        res = calculate_reconciled_progress(project.id, report_date)
        assert res['status'] == 'available'
        assert res['approved_physical_progress_pct'] == Decimal('72.50')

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

        # Open unapproved correction preserves predecessor contribution and adds nothing from draft
        pending = calculate_reconciled_progress(project.id, report_date)
        assert pending['approved_physical_progress_pct'] == Decimal('72.50')
        assert {src['daily_report_id'] for act in pending['activities'] for src in act['sources']} == {str(report.pk)}

        # Cancel restores predecessor cleanly
        cancel_correction(correction=correction, user=actor)
        restored = calculate_reconciled_progress(project.id, report_date)
        assert restored == pending

        # Approve replacement: counts successor once, removes predecessor, exposes late-correction metadata
        reason_text = 'Validate approved late correction'
        correction = open_correction(source_report=report, user=actor, reason=reason_text)
        corr_row = correction.result_report.activities.get(activity_ref__activity_code='ACT-A8-A')
        corr_row.quantity = Decimal('2.00')
        corr_row.save(update_fields=['quantity'])
        approve_report(correction.result_report, actor)

        replaced = calculate_reconciled_progress(project.id, report_date)
        assert replaced['approved_physical_progress_pct'] == Decimal('100.00')
        all_sources = [src for act in replaced['activities'] for src in act['sources']]
        assert {src['daily_report_id'] for src in all_sources} == {str(correction.result_report_id)}
        for src in all_sources:
            assert src['is_correction'] is True
            assert src['original_report_date'] == '2027-05-22'
            assert src['report_date'] == '2027-05-22'
            assert src['actual_change_at'] is not None
            assert src['correction_reason'] == reason_text
            assert src['predecessor_report_id'] == str(report.pk)
            assert src['predecessor_version'] == 1
            assert src['daily_report_version'] == 2
            assert src['daily_report_status'] == 'approved'

    def test_multi_source_provenance_counts_derived_row_once(self):
        """One derived row backed by multiple unit sources counts its quantity once and preserves distinct unit states."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        report_date = date(2027, 5, 22)
        report = DailyReport.objects.get(project=project, report_date=report_date)
        act_a = project.activities.get(activity_code='ACT-A8-A')
        dra_a = report.activities.get(activity_ref=act_a, is_derived=True)

        # Second eligible unit report in SUBMITTED state (distinct from daily APPROVED state)
        second_sub = DisciplineSubReport.objects.create(
            project=project,
            report_date=report_date,
            discipline=Discipline.ELECTRICAL,
            unit='electrical',
            status=SubReportStatus.SUBMITTED,
            created_by=report.created_by,
            submitted_by=report.created_by,
            is_current=True,
            version_number=1,
        )
        second_sub_act = DisciplineSubReportActivity.objects.create(
            sub_report=second_sub,
            activity_ref=act_a,
            row_number=1,
            activity_description='Shared activity electrical contribution',
            quantity=Decimal('0.40'),
            unit='m³',
        )
        # Update existing provenance contribution split to 0.60 + 0.40 == 1.00 derived row
        DailyReportDerivedSource.objects.filter(
            daily_report=report,
            derived_kind='activity',
            derived_row_id=str(dra_a.pk),
        ).update(contribution_value=Decimal('0.60'))
        DailyReportDerivedSource.objects.create(
            daily_report=report,
            derived_kind='activity',
            derived_row_id=str(dra_a.pk),
            source_report=second_sub,
            source_report_id_snapshot=second_sub.pk,
            source_report_version=1,
            source_unit='electrical',
            source_row_kind='activity',
            source_row_id=str(second_sub_act.pk),
            contribution_value=Decimal('0.40'),
            ordinal=2,
        )

        res = calculate_reconciled_progress(project.id, report_date)
        assert res['status'] == 'available'
        # Derived row quantity (1.00) is counted ONCE, not duplicated by having 2 provenance rows!
        assert res['approved_physical_progress_pct'] == Decimal('72.50')
        act_a_detail = next(a for a in res['activities'] if a['activity_code'] == 'ACT-A8-A')
        assert act_a_detail['approved_cumulative_quantity'] == Decimal('1.00')
        assert len(act_a_detail['sources']) == 2
        statuses_by_unit = {s['unit']: (s['status'], s['daily_report_status']) for s in act_a_detail['sources']}
        assert statuses_by_unit['buildings'] == ('approved', 'approved')
        assert statuses_by_unit['electrical'] == ('submitted', 'approved')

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
