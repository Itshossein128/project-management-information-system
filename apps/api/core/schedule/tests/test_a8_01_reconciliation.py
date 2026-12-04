"""Regressions for A.8.01 official progress reconciliation calculation and API contract."""

from datetime import date
from decimal import Decimal
import pytest
from django.urls import reverse
from rest_framework.test import APIClient

from projects.models import Project
from schedule.services.progress_service import calculate_reconciled_progress

@pytest.mark.django_db
class TestA801ReconciliationCalculation:
    """Test official reconciled progress calculation (FR-004, US1.2)."""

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
        from django.core.management import call_command
        call_command('seed_a8_01_reconciliation_fixture')

        project = Project.objects.get(project_code='SIM-A8-01')
        report_date = date(2027, 5, 22)
        # A mutable planning value must not override the approved measurement.
        project.activities.filter(activity_code='ACT-A8-A').update(total_quantity=Decimal('99'))

        res = calculate_reconciled_progress(project.id, report_date)
        assert res['status'] == 'available'
        assert res['approved_physical_progress_pct'] == Decimal('72.50')
        assert res['effective_weights']['time_pct'] == Decimal('40.00')
        assert res['effective_weights']['cost_pct'] == Decimal('60.00')
        assert res['effective_weights']['is_override'] is False

    def test_override_ratio_calculation_75(self):
        """
        US1.2 with 50/50 ratio:
        Weight A = 0.50 * 0.25 + 0.50 * 0.75 = 0.125 + 0.375 = 0.50 (50%)
        Weight B = 0.50 * 0.75 + 0.50 * 0.25 = 0.375 + 0.125 = 0.50 (50%)
        Official Progress = 0.50 * 50% + 0.50 * 100% = 25% + 50% = 75.0%
        """
        from django.core.management import call_command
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

    def test_carry_in_and_future_date_exclusion(self):
        """Prior approved days are carry-in; future dates contribute zero."""
        from django.core.management import call_command
        call_command('seed_a8_01_reconciliation_fixture')

        project = Project.objects.get(project_code='SIM-A8-01')
        past_date = date(2027, 5, 20)  # before the daily report
        res = calculate_reconciled_progress(project.id, past_date)
        # On past_date, no approved report has contributed quantity yet
        assert res['status'] == 'available'
        assert res['approved_physical_progress_pct'] == Decimal('0.00')

    def test_opt_in_reconciliation_api_query_param(self, project_controls_role):
        """Standard snapshot endpoint returns legacy shape unless reconciliation=true."""
        from django.core.management import call_command
        from django.contrib.auth import get_user_model
        call_command('seed_a8_01_reconciliation_fixture')

        user = get_user_model().objects.get(username='a8_controller')
        client = APIClient()
        client.force_authenticate(user=user)

        project = Project.objects.get(project_code='SIM-A8-01')
        url = reverse('project-progress-snapshot', kwargs={'project_pk': project.id})

        # Regular call
        resp_regular = client.get(url, {'as_of': '2027-05-22'})
        assert resp_regular.status_code == 200
        assert 'reconciliation' not in resp_regular.data

        # Opt-in call
        resp_opt_in = client.get(url, {'as_of': '2027-05-22', 'reconciliation': 'true'})
        assert resp_opt_in.status_code == 200
        assert 'reconciliation' in resp_opt_in.data
        recon = resp_opt_in.data['reconciliation']
        assert recon['status'] == 'available'
        assert Decimal(str(recon['approved_physical_progress_pct'])) == Decimal('72.50')
