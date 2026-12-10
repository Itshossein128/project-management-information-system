"""Regressions for A.8.01 official progress reconciliation calculation and API contract."""

from datetime import date, datetime, timezone as dt_timezone
from decimal import Decimal
from unittest.mock import patch
from zoneinfo import ZoneInfo

import pytest
from django.contrib.auth import get_user_model
from django.core.management import call_command
from django.db import IntegrityError, transaction
from django.urls import reverse
from rest_framework.test import APIClient

from cost_control.models import Budget, BudgetLineLevel, BudgetVersion
from field_reports.models import DailyReport, DailyReportActivity, ReportShift, ReportStatus
from projects.models import Project
from schedule.models import ActivityMeasurementDefinition, BaselineActivity
from schedule.services.progress_service import calculate_reconciled_progress


@pytest.mark.django_db
class TestA801ReconciliationCalculation:
    """Test official reconciled progress calculation (FR-004, FR-005, US1.2)."""

    def test_default_ratio_calculation_72_point_5(self):
        """
        US1.2:
        Activity A: duration 1, cost 300, approved_qty 1, total_qty 2 -> completion = 1/2 = 50%
        Activity B: duration 3, cost 100, approved_qty 1, total_qty 1 -> completion = 1/1 = 100%
        Total duration = 1 + 3 = 4
        Total cost = 300 + 100 = 400
        Time shares: A = 1/4 (25%), B = 3/4 (75%)
        Cost shares: A = 300/400 (75%), B = 100/400 (25%)
        Default ratio: 40% time, 60% cost
        Weight A = 0.40 * 0.25 + 0.60 * 0.75 = 0.10 + 0.45 = 0.55 (55%)
        Weight B = 0.40 * 0.75 + 0.60 * 0.25 = 0.30 + 0.15 = 0.45 (45%)
        Official Progress = 0.55 * 50% + 0.45 * 100% = 27.5% + 45% = 72.5%
        """
        call_command('seed_a8_01_reconciliation_fixture')

        project = Project.objects.get(project_code='SIM-A8-01')
        project.contract_number = 'CNT-A8-001'
        project.contract_type = 'epc'
        project.save(update_fields=['contract_number', 'contract_type'])
        report_date = date(2027, 5, 22)
        # A mutable planning value must not override the approved measurement.
        project.activities.filter(activity_code='ACT-A8-A').update(total_quantity=Decimal('99'))

        res = calculate_reconciled_progress(project.id, report_date)
        assert res['status'] == 'available'
        assert res['approved_physical_progress_pct'] == Decimal('72.50')
        assert res['effective_weights']['time_pct'] == Decimal('40.00')
        assert res['effective_weights']['cost_pct'] == Decimal('60.00')
        assert res['effective_weights']['is_override'] is False
        assert res['effective_weights']['origin'] == 'default'
        assert res['effective_weights']['contract_number'] == 'CNT-A8-001'
        assert res['effective_weights']['contract_type'] == 'epc'
        assert res['cost_redacted'] is False
        assert res['sources_redacted'] is False

    def test_override_ratio_calculation_75(self):
        """
        US1.2 with 50/50 ratio:
        Weight A = 0.50 * 0.25 + 0.50 * 0.75 = 0.125 + 0.375 = 0.50 (50%)
        Weight B = 0.50 * 0.75 + 0.50 * 0.25 = 0.375 + 0.125 = 0.50 (50%)
        Official Progress = 0.50 * 50% + 0.50 * 100% = 25% + 50% = 75.0%
        """
        call_command('seed_a8_01_reconciliation_fixture')

        project = Project.objects.get(project_code='SIM-A8-01')
        project.progress_time_weight_override = Decimal('50.00')
        project.progress_cost_weight_override = Decimal('50.00')
        project.save()

        report_date = date(2027, 5, 22)
        res = calculate_reconciled_progress(project.id, report_date)
        assert res['status'] == 'available'
        assert res['approved_physical_progress_pct'] == Decimal('75.00')
        assert res['effective_weights']['time_pct'] == Decimal('50.00')
        assert res['effective_weights']['cost_pct'] == Decimal('50.00')
        assert res['effective_weights']['is_override'] is True
        assert res['effective_weights']['origin'] == 'contract_override'

    def test_zero_coefficient_100_time_0_cost_without_budget(self):
        """100/0 weight override computes purely from duration without requiring control budget."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        project.progress_time_weight_override = Decimal('100.00')
        project.progress_cost_weight_override = Decimal('0.00')
        project.save()

        # Soft-delete the approved control budget — must NOT fail when cost_pct == 0.
        BudgetVersion.objects.filter(project=project).update(is_deleted=True)

        res = calculate_reconciled_progress(project.id, date(2027, 5, 22))
        assert res['status'] == 'available'
        # 0.25 * 50% + 0.75 * 100% = 87.50%
        assert res['approved_physical_progress_pct'] == Decimal('87.50')
        assert res['basis']['budget_version_id'] is None
        assert res['basis']['budget_version_name'] is None
        for act in res['activities']:
            assert act['cost_share'] == Decimal('0')

    def test_zero_coefficient_0_time_100_cost_without_durations(self):
        """0/100 weight override computes purely from cost without requiring planned durations."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        project.progress_time_weight_override = Decimal('0.00')
        project.progress_cost_weight_override = Decimal('100.00')
        project.save()

        # Clear all planned durations — must NOT fail when time_pct == 0.
        BaselineActivity.objects.filter(baseline__project=project).update(planned_duration=None)

        res = calculate_reconciled_progress(project.id, date(2027, 5, 22))
        assert res['status'] == 'available'
        # 0.75 * 50% + 0.25 * 100% = 62.50%
        assert res['approved_physical_progress_pct'] == Decimal('62.50')
        for act in res['activities']:
            assert act['time_share'] == Decimal('0')
            assert act['planned_duration'] is None

    def test_unapproved_measurement_fallback_rejected(self):
        """Must NEVER fall back to unapproved activity.total_quantity."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        act_a = project.activities.get(activity_code='ACT-A8-A')
        assert act_a.total_quantity == Decimal('2.00')

        ActivityMeasurementDefinition.objects.filter(activity=act_a).update(current_version=None)

        res = calculate_reconciled_progress(project.id, date(2027, 5, 22))
        assert res['status'] == 'incomplete_basis'
        assert res['reason'] == 'missing_approved_activity_quantity'
        assert res['approved_physical_progress_pct'] is None

    def test_missing_approved_quantity_rejected_even_when_measured_zero(self):
        """An activity in scope without an approved total quantity yields incomplete_basis even at 0 measured."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        act_a = project.activities.get(activity_code='ACT-A8-A')
        ActivityMeasurementDefinition.objects.filter(activity=act_a).update(current_version=None)

        # Past date has zero measured quantity for all activities, yet basis is still incomplete.
        res = calculate_reconciled_progress(project.id, date(2027, 5, 20))
        assert res['status'] == 'incomplete_basis'
        assert res['reason'] == 'missing_approved_activity_quantity'
        assert res['approved_physical_progress_pct'] is None

    def test_missing_duration_vs_recorded_zero_duration(self):
        """Recorded planned_duration=0 is valid when total>0; None duration is incomplete_basis."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        act_a = project.activities.get(activity_code='ACT-A8-A')

        # Recorded zero duration on A (B has 3, total=3): valid
        BaselineActivity.objects.filter(activity=act_a).update(planned_duration=0)
        res_zero = calculate_reconciled_progress(project.id, date(2027, 5, 22))
        assert res_zero['status'] == 'available'
        # time_share: A=0, B=1; cost_share: A=0.75, B=0.25
        # weight A = 0.6*0.75 = 0.45; weight B = 0.4*1 + 0.6*0.25 = 0.55
        # progress = 0.45*50 + 0.55*100 = 22.5 + 55 = 77.50
        assert res_zero['approved_physical_progress_pct'] == Decimal('77.50')

        # Missing (None) duration on A: incomplete_basis
        BaselineActivity.objects.filter(activity=act_a).update(planned_duration=None)
        res_missing = calculate_reconciled_progress(project.id, date(2027, 5, 22))
        assert res_missing['status'] == 'incomplete_basis'
        assert res_missing['reason'] == 'missing_planned_duration'
        assert res_missing['approved_physical_progress_pct'] is None

    def test_missing_budget_line_vs_recorded_zero_budget(self):
        """Mapped budget_amount=0 is valid when total>0; unmapped activity is incomplete_basis."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        act_a = project.activities.get(activity_code='ACT-A8-A')

        # Recorded zero cost on A (B has 100, total=100): valid
        Budget.objects.filter(project=project, activity=act_a, level=BudgetLineLevel.ACTIVITY).update(
            budget_amount=Decimal('0.00'),
        )
        res_zero = calculate_reconciled_progress(project.id, date(2027, 5, 22))
        assert res_zero['status'] == 'available'
        # time_share: A=0.25, B=0.75; cost_share: A=0, B=1
        # weight A = 0.4*0.25 = 0.10; weight B = 0.4*0.75 + 0.6*1 = 0.90
        # progress = 0.10*50 + 0.90*100 = 5 + 90 = 95.00
        assert res_zero['approved_physical_progress_pct'] == Decimal('95.00')

        # Unmapped activity (soft-delete A's activity budget line): incomplete_basis
        Budget.objects.filter(project=project, activity=act_a, level=BudgetLineLevel.ACTIVITY).update(
            is_deleted=True,
        )
        res_unmapped = calculate_reconciled_progress(project.id, date(2027, 5, 22))
        assert res_unmapped['status'] == 'incomplete_basis'
        assert res_unmapped['reason'] == 'missing_activity_budget_mapping'
        assert res_unmapped['approved_physical_progress_pct'] is None

    def test_budget_currency_mismatch_returns_incomplete_basis(self):
        """Budget lines or budget version whose currency differs from project currency are rejected."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        assert project.currency == 'IRR'

        Budget.objects.filter(project=project, level=BudgetLineLevel.ACTIVITY).update(currency='IRT')
        res_line = calculate_reconciled_progress(project.id, date(2027, 5, 22))
        assert res_line['status'] == 'incomplete_basis'
        assert res_line['reason'] == 'incompatible_budget_currency'

        Budget.objects.filter(project=project, level=BudgetLineLevel.ACTIVITY).update(currency='')
        BudgetVersion.objects.filter(project=project).update(currency='IRT')
        res_ver = calculate_reconciled_progress(project.id, date(2027, 5, 22))
        assert res_ver['status'] == 'incomplete_basis'
        assert res_ver['reason'] == 'incompatible_budget_currency'

    def test_measurement_unit_conversion_and_incompatibility(self):
        """Compatible units convert accurately; incompatible units yield incomplete_basis."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        act_a = project.activities.get(activity_code='ACT-A8-A')

        # Compatible conversion: 1000 L == 1 m³ -> same 50% completion -> 72.50%
        DailyReportActivity.objects.filter(report__project=project, activity_ref=act_a).update(
            quantity=Decimal('1000.00'),
            unit='L',
        )
        res_conv = calculate_reconciled_progress(project.id, date(2027, 5, 22))
        assert res_conv['status'] == 'available'
        assert res_conv['approved_physical_progress_pct'] == Decimal('72.50')

        # Incompatible unit: kg against m³ -> incomplete_basis
        DailyReportActivity.objects.filter(report__project=project, activity_ref=act_a).update(
            quantity=Decimal('1.00'),
            unit='kg',
        )
        res_incompat = calculate_reconciled_progress(project.id, date(2027, 5, 22))
        assert res_incompat['status'] == 'incomplete_basis'
        assert res_incompat['reason'] == 'incompatible_measurement_unit'

    def test_carry_in_and_future_date_exclusion(self):
        """Prior approved days carry in; future approved days contribute zero on earlier cutoff."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        act_a = project.activities.get(activity_code='ACT-A8-A')
        approver = get_user_model().objects.get(username='a8_approver')
        submitter = get_user_model().objects.get(username='a8_submitter')

        # Before any approved report
        res_past = calculate_reconciled_progress(project.id, date(2027, 5, 20))
        assert res_past['status'] == 'available'
        assert res_past['approved_physical_progress_pct'] == Decimal('0.00')

        # Add a future approved report on 2027-05-25 adding +1.00 to Activity A (completing it to 2/2)
        future_report = DailyReport.objects.create(
            project=project,
            report_date=date(2027, 5, 25),
            shift=ReportShift.FULL,
            status=ReportStatus.APPROVED,
            is_current=True,
            created_by=submitter,
            approved_by=approver,
        )
        DailyReportActivity.objects.create(
            report=future_report,
            activity_ref=act_a,
            activity_description='Future approved work',
            shift='shift_1',
            quantity=Decimal('1.00'),
            quantity_measured=True,
            unit='m³',
            is_derived=True,
        )

        # On 2027-05-23, 2027-05-22 carries in (72.50%) while 2027-05-25 is excluded!
        res_mid = calculate_reconciled_progress(project.id, date(2027, 5, 23))
        assert res_mid['approved_physical_progress_pct'] == Decimal('72.50')

        # On 2027-05-25, both carry-in and current day apply -> 100.00%
        res_future = calculate_reconciled_progress(project.id, date(2027, 5, 25))
        assert res_future['approved_physical_progress_pct'] == Decimal('100.00')

    def test_opt_in_reconciliation_api_tehran_default_jalali_and_invalid_date_400(self, project_controls_role):
        """Standard snapshot stays unchanged; opt-in supports Jalali, Tehran default date, and 400 on invalid dates."""
        call_command('seed_a8_01_reconciliation_fixture')
        user = get_user_model().objects.get(username='a8_controller')
        client = APIClient()
        client.force_authenticate(user=user)

        project = Project.objects.get(project_code='SIM-A8-01')
        url = reverse('project-progress-snapshot', kwargs={'project_pk': project.id})

        # Regular call preserves legacy shape
        resp_regular = client.get(url, {'as_of': '2027-05-22'})
        assert resp_regular.status_code == 200
        assert 'reconciliation' not in resp_regular.data

        # Opt-in Gregorian call
        resp_opt_in = client.get(url, {'as_of': '2027-05-22', 'reconciliation': 'true'})
        assert resp_opt_in.status_code == 200
        recon = resp_opt_in.data['reconciliation']
        assert recon['status'] == 'available'
        assert Decimal(str(recon['approved_physical_progress_pct'])) == Decimal('72.50')

        # Opt-in Solar Hijri (Jalali) call for the exact same day: 1406/03/01 == 2027-05-22
        resp_jalali = client.get(url, {'as_of': '1406/03/01', 'reconciliation': 'true'})
        assert resp_jalali.status_code == 200
        assert resp_jalali.data['reconciliation']['report_date'] == '2027-05-22'
        assert Decimal(str(resp_jalali.data['reconciliation']['approved_physical_progress_pct'])) == Decimal('72.50')

        # Omitted as_of defaults to Asia/Tehran local date (even when UTC is the previous calendar day!)
        # 2027-05-21 21:00 UTC == 2027-05-22 00:30 Asia/Tehran
        fake_now_tehran = datetime(2027, 5, 21, 21, 0, tzinfo=dt_timezone.utc).astimezone(ZoneInfo('Asia/Tehran'))
        with patch('schedule.progress_views.datetime') as mock_dt:
            mock_dt.now.return_value = fake_now_tehran
            resp_default = client.get(url, {'reconciliation': 'true'})
        assert resp_default.status_code == 200
        assert resp_default.data['reconciliation']['report_date'] == '2027-05-22'
        assert Decimal(str(resp_default.data['reconciliation']['approved_physical_progress_pct'])) == Decimal('72.50')

        # Invalid date returns HTTP 400 with localized error in both FA and EN
        resp_bad_fa = client.get(url, {'as_of': 'not-a-date', 'reconciliation': 'true'})
        assert resp_bad_fa.status_code == 400
        assert resp_bad_fa.data['error']['code'] == 'invalid_report_date'
        assert 'نامعتبر' in resp_bad_fa.data['error']['message']

        resp_bad_en = client.get(
            url,
            {'as_of': '1406/13/45', 'reconciliation': 'true'},
            HTTP_ACCEPT_LANGUAGE='en',
        )
        assert resp_bad_en.status_code == 400
        assert resp_bad_en.data['error']['code'] == 'invalid_report_date'
        assert 'Invalid report date' in resp_bad_en.data['error']['message']

    def test_db_check_constraint_rejects_invalid_weight_sum(self):
        """Database CheckConstraint enforces progress_time + progress_cost == 100 and paired nullability."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')

        # Sum > 100 (60 + 60 = 120) must fail at DB layer
        with pytest.raises(IntegrityError), transaction.atomic():
            Project.objects.filter(pk=project.pk).update(
                progress_time_weight_override=Decimal('60.00'),
                progress_cost_weight_override=Decimal('60.00'),
            )

        # Sum < 100 (40 + 50 = 90) must fail at DB layer
        with pytest.raises(IntegrityError), transaction.atomic():
            Project.objects.filter(pk=project.pk).update(
                progress_time_weight_override=Decimal('40.00'),
                progress_cost_weight_override=Decimal('50.00'),
            )

        # Half-null pair must fail at DB layer
        with pytest.raises(IntegrityError), transaction.atomic():
            Project.objects.filter(pk=project.pk).update(
                progress_time_weight_override=Decimal('50.00'),
                progress_cost_weight_override=None,
            )

        # Valid boundary pairs (0/100 and null/null) succeed
        Project.objects.filter(pk=project.pk).update(
            progress_time_weight_override=Decimal('0.00'),
            progress_cost_weight_override=Decimal('100.00'),
        )
        Project.objects.filter(pk=project.pk).update(
            progress_time_weight_override=None,
            progress_cost_weight_override=None,
        )
