"""Regressions for A.8.01 permissions, redaction, org boundaries, SoD, and weight audit (FR-006, US1.5)."""

from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.management import call_command
from django.urls import reverse
from rest_framework.test import APIClient

from audit.models import AuditLog
from conftest import _ensure_role_permissions
from field_reports.management.commands.seed_a8_01_reconciliation_fixture import (
    DAILY_REPORT_ID,
    UNIT_REPORT_CIVIL_ID,
)
from field_reports.models import DailyReport, ReportShift, ReportStatus
from master_data.models import (
    MemberStatus,
    OrgUnitStatus,
    OrganizationUnit,
    ProjectMember,
    ProjectMemberPermissionOverride,
    ProjectMemberRole,
)
from projects.models import Project


@pytest.mark.django_db
class TestA801ReconciliationPermissions:
    def test_role_based_access_and_redaction(
        self,
        project_controls_role,
        project_manager_role,
        viewer_role,
        site_supervisor_role,
        finance_manager_role,
    ):
        call_command('seed_a8_01_reconciliation_fixture')
        User = get_user_model()
        controller = User.objects.get(username='a8_controller')
        submitter = User.objects.get(username='a8_submitter')
        unauth = User.objects.get(username='a8_unauth')
        outside = User.objects.get(username='a8_outside')

        project = Project.objects.get(project_code='SIM-A8-01')
        url = reverse('project-progress-snapshot', kwargs={'project_pk': project.id})
        client = APIClient()

        # 1. Authorized controller (view_dashboard + view_costs + view_reports) gets full unredacted detail
        client.force_authenticate(user=controller)
        resp = client.get(url, {'as_of': '2027-05-22', 'reconciliation': 'true'})
        assert resp.status_code == 200
        recon = resp.data['reconciliation']
        assert recon['cost_redacted'] is False
        assert recon['sources_redacted'] is False
        assert recon['basis']['budget_version_id'] is not None
        assert recon['basis']['budget_version_name'] is not None
        assert all(a['planned_cost'] is not None for a in recon['activities'])
        assert all(a['cost_share'] is not None for a in recon['activities'])
        assert all(a['weight'] is not None for a in recon['activities'])
        assert all(len(a['sources']) >= 1 and a['sources'][0]['can_view_source'] is True for a in recon['activities'])
        assert resp.data['can_edit_progress_weights'] is True

        # 2. Outside project actor is denied (403)
        client.force_authenticate(user=outside)
        resp_out = client.get(url, {'as_of': '2027-05-22', 'reconciliation': 'true'})
        assert resp_out.status_code == 403

        # 3. Project member without view_dashboard (site_supervisor) is denied (403)
        client.force_authenticate(user=submitter)
        resp_sub = client.get(url, {'as_of': '2027-05-22', 'reconciliation': 'true'})
        assert resp_sub.status_code == 403

        # 4. a8_unauth (viewer: has view_dashboard, NO view_costs, NO view_reports)
        #    gets redacted costs/budget/weight AND redacted sources, and is denied on direct report/unit links & PATCH
        client.force_authenticate(user=unauth)
        resp_unauth = client.get(url, {'as_of': '2027-05-22', 'reconciliation': 'true'})
        assert resp_unauth.status_code == 200
        unauth_recon = resp_unauth.data['reconciliation']
        assert Decimal(str(unauth_recon['approved_physical_progress_pct'])) == Decimal('72.50')
        assert unauth_recon['cost_redacted'] is True
        assert unauth_recon['sources_redacted'] is True
        assert unauth_recon['basis']['budget_version_id'] is None
        assert unauth_recon['basis']['budget_version_name'] is None
        for act in unauth_recon['activities']:
            assert act['planned_cost'] is None
            assert act['cost_share'] is None
            assert act['weight'] is None
            assert act['sources'] == []
        assert resp_unauth.data['can_edit_progress_weights'] is False
        # Direct report & unit routes are denied (403)
        assert client.get(f'/api/v1/projects/{project.id}/daily-reports/{DAILY_REPORT_ID}/').status_code == 403
        assert client.get(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{UNIT_REPORT_CIVIL_ID}/',
        ).status_code == 403

        # Revoking view_dashboard on a8_unauth denies the progress snapshot endpoint itself (403)
        unauth_member = ProjectMember.objects.get(project=project, user=unauth)
        ProjectMemberPermissionOverride.objects.create(
            member=unauth_member,
            permission_codename='view_dashboard',
            is_granted=False,
        )
        assert client.get(url, {'as_of': '2027-05-22', 'reconciliation': 'true'}).status_code == 403

        # 5. Member with view_dashboard + view_reports, WITHOUT view_costs (site_specialist)
        site_spec_role = _ensure_role_permissions('site_specialist')
        spec_user = User.objects.create_user(
            username='a8_site_spec',
            mobile='+18880000010',
            full_name='Site Specialist',
            password='devpass123',
        )
        spec_member = ProjectMember.objects.create(project=project, user=spec_user, status=MemberStatus.ACTIVE)
        ProjectMemberRole.objects.create(member=spec_member, role=site_spec_role)

        client.force_authenticate(user=spec_user)
        resp_spec = client.get(url, {'as_of': '2027-05-22', 'reconciliation': 'true'})
        assert resp_spec.status_code == 200
        spec_recon = resp_spec.data['reconciliation']
        assert spec_recon['cost_redacted'] is True
        assert spec_recon['sources_redacted'] is False
        assert spec_recon['basis']['budget_version_id'] is None
        for act in spec_recon['activities']:
            assert act['planned_cost'] is None
            assert act['cost_share'] is None
            assert act['weight'] is None
            assert len(act['sources']) == 1
            assert act['sources'][0]['can_view_source'] is True

        # 6. Member with view_dashboard + view_costs, WITHOUT view_reports (finance_manager)
        fin_user = User.objects.create_user(
            username='a8_fin_mgr',
            mobile='+18880000011',
            full_name='Finance Manager',
            password='devpass123',
        )
        fin_member = ProjectMember.objects.create(project=project, user=fin_user, status=MemberStatus.ACTIVE)
        ProjectMemberRole.objects.create(member=fin_member, role=finance_manager_role)

        client.force_authenticate(user=fin_user)
        resp_fin = client.get(url, {'as_of': '2027-05-22', 'reconciliation': 'true'})
        assert resp_fin.status_code == 200
        fin_recon = resp_fin.data['reconciliation']
        assert fin_recon['cost_redacted'] is False
        assert fin_recon['sources_redacted'] is True
        assert fin_recon['basis']['budget_version_id'] is not None
        for act in fin_recon['activities']:
            assert act['planned_cost'] is not None
            assert act['weight'] is not None
            assert act['sources'] == []

    def test_organizational_admin_observation_boundaries(self):
        """Read-only admin observation stays inside org boundary, redacts costs, and cannot write (Constitution I)."""
        call_command('seed_a8_01_reconciliation_fixture')
        User = get_user_model()
        project = Project.objects.get(project_code='SIM-A8-01')

        org_a = OrganizationUnit.objects.create(code='ORG-A8-A', name='Org A', status=OrgUnitStatus.ACTIVE)
        org_b = OrganizationUnit.objects.create(code='ORG-A8-B', name='Org B', status=OrgUnitStatus.ACTIVE)
        project.owning_unit = org_a
        project.save(update_fields=['owning_unit'])

        admin_group, _ = Group.objects.get_or_create(name='admin')
        hr_group, _ = Group.objects.get_or_create(name='hr')

        same_org_admin = User.objects.create_user(
            username='a8_same_org_admin',
            mobile='+18880000020',
            full_name='Same Org Admin',
            password='devpass123',
            org_unit=org_a,
        )
        same_org_admin.groups.add(admin_group)

        cross_org_admin = User.objects.create_user(
            username='a8_cross_org_admin',
            mobile='+18880000021',
            full_name='Cross Org Admin',
            password='devpass123',
            org_unit=org_b,
        )
        cross_org_admin.groups.add(admin_group)

        unscoped_admin = User.objects.create_user(
            username='a8_unscoped_admin',
            mobile='+18880000022',
            full_name='Unscoped Admin',
            password='devpass123',
        )
        unscoped_admin.groups.add(admin_group)

        staff_user = User.objects.create_user(
            username='a8_staff_nonmember',
            mobile='+18880000023',
            full_name='Staff Only',
            password='devpass123',
            is_staff=True,
            org_unit=org_a,
        )
        hr_user = User.objects.create_user(
            username='a8_hr_nonmember',
            mobile='+18880000024',
            full_name='HR Non Member',
            password='devpass123',
            org_unit=org_a,
        )
        hr_user.groups.add(hr_group)

        progress_url = reverse('project-progress-snapshot', kwargs={'project_pk': project.id})
        project_url = f'/api/v1/projects/{project.id}/'
        client = APIClient()

        # Same-org admin can observe progress with costs/budget/weight redacted, and CANNOT patch weights
        client.force_authenticate(user=same_org_admin)
        resp_same = client.get(progress_url, {'as_of': '2027-05-22', 'reconciliation': 'true'})
        assert resp_same.status_code == 200
        recon = resp_same.data['reconciliation']
        assert Decimal(str(recon['approved_physical_progress_pct'])) == Decimal('72.50')
        assert recon['cost_redacted'] is True
        assert recon['basis']['budget_version_id'] is None
        assert recon['basis']['budget_version_name'] is None
        for act in recon['activities']:
            assert act['planned_cost'] is None
            assert act['cost_share'] is None
            assert act['weight'] is None
        assert resp_same.data['can_edit_progress_weights'] is False
        assert client.patch(progress_url, {'time_pct': '50'}, format='json').status_code == 403
        assert client.patch(
            project_url,
            {'progress_time_weight_override': '50.00', 'progress_cost_weight_override': '50.00'},
            format='json',
        ).status_code == 403

        # Cross-org admin, unscoped admin, staff-only, and HR non-member are all denied (403)
        for denied_user in (cross_org_admin, unscoped_admin, staff_user, hr_user):
            client.force_authenticate(user=denied_user)
            assert client.get(progress_url, {'as_of': '2027-05-22', 'reconciliation': 'true'}).status_code == 403

    def test_only_active_project_manager_or_controller_can_set_weights_with_audit(
        self, project_controls_role, project_manager_role, viewer_role, site_supervisor_role,
    ):
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        progress_url = reverse('project-progress-snapshot', kwargs={'project_pk': project.id})
        project_url = f'/api/v1/projects/{project.id}/'
        User = get_user_model()
        controller = User.objects.get(username='a8_controller')
        approver = User.objects.get(username='a8_approver')
        client = APIClient()

        # Unauthorized project roles / outside user denied on both endpoints
        for name in ('a8_submitter', 'a8_unauth', 'a8_outside'):
            client.force_authenticate(user=User.objects.get(username=name))
            assert client.patch(progress_url, {'time_pct': '50'}, format='json').status_code in (403, 404)
            assert client.patch(
                project_url,
                {'progress_time_weight_override': '50.00', 'progress_cost_weight_override': '50.00'},
                format='json',
            ).status_code in (403, 404)

        # Planning engineer has edit_activities but is NOT PM/controller -> denied
        plan_role = _ensure_role_permissions('planning_engineer')
        planner = User.objects.create_user(
            username='a8_planner',
            mobile='+18880000030',
            full_name='A8 Planner',
            password='devpass123',
        )
        plan_member = ProjectMember.objects.create(project=project, user=planner, status=MemberStatus.ACTIVE)
        ProjectMemberRole.objects.create(member=plan_member, role=plan_role)
        client.force_authenticate(user=planner)
        assert client.patch(progress_url, {'time_pct': '50'}, format='json').status_code == 403
        assert client.patch(
            project_url,
            {'progress_time_weight_override': '50.00', 'progress_cost_weight_override': '50.00'},
            format='json',
        ).status_code == 403

        # Controller updates via progress PATCH -> succeeds & writes AuditLog
        client.force_authenticate(user=controller)
        assert client.patch(progress_url, {'time_pct': '101'}, format='json').status_code == 400
        assert client.patch(progress_url, {'time_pct': '60', 'cost_pct': '60'}, format='json').status_code == 400
        project.refresh_from_db()
        assert project.progress_time_weight_override is None
        assert project.progress_cost_weight_override is None
        assert AuditLog.objects.filter(project=project, resource_type='project_progress_weights').count() == 0

        assert client.patch(progress_url, {'time_pct': '50'}, format='json').status_code == 204
        project.refresh_from_db()
        assert project.progress_time_weight_override == Decimal('50.00')
        assert project.progress_cost_weight_override == Decimal('50.00')
        logs = list(
            AuditLog.objects.filter(project=project, resource_type='project_progress_weights').order_by('created_at')
        )
        assert len(logs) == 1
        assert logs[0].actor_id == controller.id
        assert logs[0].changes['prior'] == {
            'time_pct': '40.00', 'cost_pct': '60.00', 'is_override': False, 'origin': 'default',
        }
        assert logs[0].changes['new'] == {
            'time_pct': '50.00', 'cost_pct': '50.00', 'is_override': True, 'origin': 'contract_override',
        }

        # Invalid paired update via project settings PATCH leaves prior (50/50) intact
        assert client.patch(
            project_url,
            {'progress_time_weight_override': '70.00', 'progress_cost_weight_override': '40.00'},
            format='json',
        ).status_code == 400
        assert client.patch(
            project_url,
            {'progress_time_weight_override': '30.00'},
            format='json',
        ).status_code == 400
        project.refresh_from_db()
        assert project.progress_time_weight_override == Decimal('50.00')
        assert project.progress_cost_weight_override == Decimal('50.00')

        # Controller cannot edit unrelated project settings (no edit_project)
        assert client.patch(project_url, {'project_name': 'Unauthorized Rename'}, format='json').status_code == 403

        # Controller CAN update weights via project settings PATCH -> succeeds & writes AuditLog
        resp_proj_patch = client.patch(
            project_url,
            {'progress_time_weight_override': '30.00', 'progress_cost_weight_override': '70.00'},
            format='json',
        )
        assert resp_proj_patch.status_code == 200
        project.refresh_from_db()
        assert project.progress_time_weight_override == Decimal('30.00')
        assert project.progress_cost_weight_override == Decimal('70.00')
        latest_log = AuditLog.objects.filter(
            project=project, resource_type='project_progress_weights',
        ).order_by('-created_at').first()
        assert latest_log.actor_id == controller.id
        assert latest_log.changes['prior']['time_pct'] == '50.00'
        assert latest_log.changes['new']['time_pct'] == '30.00'
        assert latest_log.changes['new']['cost_pct'] == '70.00'

        # Revoking edit_activities on controller via override denies weight edits (effective permissions!)
        ctrl_member = ProjectMember.objects.get(project=project, user=controller)
        ProjectMemberPermissionOverride.objects.create(
            member=ctrl_member,
            permission_codename='edit_activities',
            is_granted=False,
        )
        assert client.patch(progress_url, {'time_pct': '40'}, format='json').status_code == 403
        assert client.patch(
            project_url,
            {'progress_time_weight_override': '40.00', 'progress_cost_weight_override': '60.00'},
            format='json',
        ).status_code == 403

        # Active project_manager restores default via project settings PATCH -> succeeds & writes AuditLog
        client.force_authenticate(user=approver)
        resp_restore = client.patch(
            project_url,
            {'progress_time_weight_override': None, 'progress_cost_weight_override': None},
            format='json',
        )
        assert resp_restore.status_code == 200
        project.refresh_from_db()
        assert project.progress_time_weight_override is None
        assert project.progress_cost_weight_override is None
        restore_log = AuditLog.objects.filter(
            project=project, resource_type='project_progress_weights',
        ).order_by('-created_at').first()
        assert restore_log.actor_id == approver.id
        assert restore_log.changes['prior']['is_override'] is True
        assert restore_log.changes['new'] == {
            'time_pct': '40.00', 'cost_pct': '60.00', 'is_override': False, 'origin': 'default',
        }

    def test_self_approval_separation_of_duties_rejected(
        self, project_manager_role, project_controls_role
    ):
        """Non-manager submitter cannot approve their own daily report (SoD per Constitution I & FR-006)."""
        call_command('seed_a8_01_reconciliation_fixture')
        project = Project.objects.get(project_code='SIM-A8-01')
        controller = get_user_model().objects.get(username='a8_controller')
        member = ProjectMember.objects.get(project=project, user=controller)
        ProjectMemberPermissionOverride.objects.update_or_create(
            member=member,
            permission_codename='approve_reports',
            defaults={'is_granted': True},
        )

        submitted_report = DailyReport.objects.create(
            project=project,
            report_date=date(2027, 5, 24),
            shift=ReportShift.FULL,
            status=ReportStatus.SUBMITTED,
            is_current=True,
            created_by=controller,
            submitted_by=controller,
        )

        client = APIClient()
        client.force_authenticate(user=controller)
        resp = client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{submitted_report.id}/approve/',
            format='json',
        )
        assert resp.status_code == 400
        assert str(resp.data['error']['code']) == 'sod_self_approval_forbidden'
        submitted_report.refresh_from_db()
        assert submitted_report.status == ReportStatus.SUBMITTED
