"""Authorization & confidentiality matrix tests for A.8.03 (US4 / Constitution Principle I)."""
from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.db.models import F
from rest_framework.test import APIClient

from common.reporting_units import SpecialtyUnit
from field_reports.models import (
    DailyReport,
    DailyReportActivity,
    DailyReportDerivedSource,
    DailyReportEquipment,
    DailyReportLabor,
    DailyReportMaterial,
    ReportStatus,
)
from field_reports.services.daily_report_aggregation import (
    ensure_daily_report_summary,
    rebuild_daily_report_summary,
)
from field_reports.tests.daily_report_summary_helpers import add_activity, make_sub_report
from master_data.models import (
    MemberStatus,
    OrganizationUnit,
    ProjectMember,
    ProjectMemberRole,
    Role,
    RolePermission,
)
from projects.services import create_project_with_creator
from resources.models import InventoryTransaction, Material, TransactionType
from sub_reports.models import Discipline, DisciplineSubReportMaterial, SubReportStatus


DAY = date(2026, 9, 14)


def _make_actor(username, *, project=None, permissions=None, org_unit=None, is_admin_group=False):
    user = get_user_model().objects.create_user(username=username, password='pw')
    if org_unit is not None:
        user.org_unit = org_unit
        user.save(update_fields=['org_unit'])
    if is_admin_group:
        user.groups.add(Group.objects.get_or_create(name='admin')[0])
    if project is not None and permissions is not None:
        role = Role.objects.create(role_name=f'role-{username}')
        for codename in permissions:
            RolePermission.objects.create(role=role, permission_codename=codename)
        member = ProjectMember.objects.create(
            project=project, user=user, status=MemberStatus.ACTIVE,
        )
        ProjectMemberRole.objects.create(member=member, role=role)
    client = APIClient()
    client.force_authenticate(user=user)
    return user, client


@pytest.mark.django_db
class TestA803AuthorizationMatrix:
    def test_role_observer_cross_org_sod_and_sensitive_redaction(
        self, project, user, unit, auth_client, project_approver_client,
    ):
        owning_unit = OrganizationUnit.objects.create(code='ORG-OWN', name='Owning Org Unit')
        foreign_unit = OrganizationUnit.objects.create(code='ORG-OTH', name='Other Org Unit')
        project.owning_unit = owning_unit
        project.save(update_fields=['owning_unit'])

        # Prepare submitted unit report with material receipt + summary draft with sensitive rates
        sr = make_sub_report(
            project, user, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED, report_date=DAY,
        )
        sr.activities.create(
            row_number=1, activity_description='Foundation rebar', quantity=Decimal('12.00'),
        )
        mat = Material.objects.create(project=project, material_name='Rebar', material_code='MAT-RB', unit=unit)
        tx = InventoryTransaction.objects.create(
            project=project, material=mat, tx_type=TransactionType.IN,
            quantity=Decimal('50.0000'), tx_date=DAY, document_ref='DOC-SEC-1',
            created_by=user,
        )
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='receipt', material_description='Rebar',
            quantity=Decimal('50.0000'), unit='kg', warehouse_document_reference='DOC-SEC-1',
        )
        summary = rebuild_daily_report_summary(project.id, DAY, user=user)
        DailyReportLabor.objects.create(
            report=summary, labor_category='direct', job_title='Mason',
            shift_1_count=2, daily_rate=Decimal('2500000.00'), is_derived=False,
        )
        DailyReportEquipment.objects.create(
            report=summary, equipment_name='Tower Crane', shift='day',
            status='active', ownership_type='rented',
            productive_hours=6, hourly_rate=Decimal('900000.00'), fuel_cost=Decimal('150000.00'),
        )

        # Actors
        _, viewer_client = _make_actor('a803-viewer', project=project, permissions=['view_project', 'view_reports'])
        _, wage_client = _make_actor('a803-wage', project=project, permissions=['view_project', 'view_reports', 'view_wage'])
        _, no_reports_client = _make_actor('a803-norep', project=project, permissions=['view_project'])
        outside_user, outside_client = _make_actor('a803-outside')
        same_org_obs_user, same_org_obs_client = _make_actor(
            'a803-obs-same', org_unit=owning_unit, is_admin_group=True,
        )
        _, cross_org_obs_client = _make_actor(
            'a803-obs-cross', org_unit=foreign_unit, is_admin_group=True,
        )

        foreign_project = create_project_with_creator(
            creator=outside_user, project_code='FOR-SEC', project_name='Foreign',
            employer='Emp', start_date=DAY,
        )

        detail_url = f'/api/v1/projects/{project.pk}/daily-reports/{summary.pk}/'
        rec_url = f'/api/v1/projects/{project.pk}/daily-reports/{summary.pk}/materials-reconciliation/'
        rebuild_url = f'/api/v1/projects/{project.pk}/daily-reports/{summary.pk}/rebuild/'
        corr_url = f'/api/v1/projects/{project.pk}/daily-reports/{summary.pk}/correction-requests/'
        excel_url = f'/api/v1/projects/{project.pk}/daily-reports/{summary.pk}/excel/'
        pdf_url = f'/api/v1/projects/{project.pk}/daily-reports/{summary.pk}/pdf/'

        # 1. Unauthorized member (lacks view_reports) & outside actor denied
        assert no_reports_client.get(detail_url).status_code == 403
        assert no_reports_client.get(rec_url).status_code == 403
        assert outside_client.get(detail_url).status_code == 403
        assert outside_client.get(rec_url).status_code == 403

        # 2. Same-org observer may GET summary and read-only GET reconciliation with ZERO DB writes
        # and ZERO wage/rate disclosure (neither daily_rate nor hourly_rate / fuel_cost)
        before_updated = summary.updated_at
        obs_detail = same_org_obs_client.get(detail_url)
        assert obs_detail.status_code == 200
        labor_items = obs_detail.data['labor']
        assert len(labor_items) >= 1
        for row in labor_items:
            assert 'daily_rate' not in row
        equip_items = obs_detail.data['equipment']
        assert len(equip_items) >= 1
        for row in equip_items:
            assert 'hourly_rate' not in row
            assert 'fuel_cost' not in row

        obs_rec = same_org_obs_client.get(rec_url)
        assert obs_rec.status_code == 200
        summary.refresh_from_db()
        assert summary.updated_at == before_updated

        # Viewer without view_wage also sees no wages; member WITH view_wage sees them
        viewer_detail = viewer_client.get(detail_url)
        assert viewer_detail.status_code == 200
        assert all('daily_rate' not in row for row in viewer_detail.data['labor'])
        assert all('hourly_rate' not in row for row in viewer_detail.data['equipment'])

        wage_detail = wage_client.get(detail_url)
        assert wage_detail.status_code == 200
        assert any(row.get('daily_rate') == '2500000.00' for row in wage_detail.data['labor'])

        # 3. Observer & Viewer CANNOT execute mutations: POST reconciliation / rebuild / correction
        for denied_client in (same_org_obs_client, viewer_client, no_reports_client, outside_client):
            assert denied_client.post(rec_url).status_code == 403
            assert denied_client.post(rebuild_url).status_code == 403

        # 4. Cross-org admin observer denied on scoped exports (CanReadReportExport) while same-org allowed
        assert same_org_obs_client.get(excel_url).status_code == 200
        assert cross_org_obs_client.get(excel_url).status_code == 403
        assert cross_org_obs_client.get(pdf_url).status_code == 403

        # 5. An ordinary submitter with approval permission still needs a different approver.
        _, submitter_client = _make_actor(
            'a803-submitter', project=project, permissions=['view_project', 'view_reports', 'edit_reports', 'approve_reports'],
        )
        submit_url = f'/api/v1/projects/{project.pk}/daily-reports/{summary.pk}/submit/'
        approve_url = f'/api/v1/projects/{project.pk}/daily-reports/{summary.pk}/approve/'
        assert submitter_client.post(submit_url).status_code == 200
        denied = submitter_client.post(approve_url)
        assert denied.status_code == 400
        assert denied.data['error']['code'] == 'sod_self_approval_forbidden'
        assert project_approver_client.post(approve_url).status_code == 200

        # Once approved, observer & viewer still denied from correction-requests POST (edit_reports)
        assert same_org_obs_client.post(corr_url, {'reason': 'Observer attempt'}).status_code == 403
        assert viewer_client.post(corr_url, {'reason': 'Viewer attempt'}).status_code == 403

        # 6. Cross-project isolation on reconciliation & provenance
        foreign_mat = Material.objects.create(
            project=foreign_project, material_name='Secret Mat', material_code='SEC-9', unit=unit,
        )
        foreign_tx = InventoryTransaction.objects.create(
            project=foreign_project, material=foreign_mat, tx_type=TransactionType.IN,
            quantity=Decimal('999.0000'), tx_date=DAY, document_ref='FOREIGN-SECRET-DOC',
            created_by=outside_user,
        )
        foreign_summary = DailyReport.objects.create(
            project=foreign_project, report_date=DAY, created_by=outside_user,
        )
        # Foreign user cannot access project provenance or reconciliation, and project user cannot access foreign
        assert auth_client.get(
            f'/api/v1/projects/{foreign_project.pk}/daily-reports/{foreign_summary.pk}/materials-reconciliation/'
        ).status_code == 403
        # Provenance on synthetic/derived row respects active_member_has_codename -> observer gets redacted source info
        act = DailyReportActivity.objects.filter(report=summary, is_derived=True).first()
        if act is not None:
            prov_url = f'/api/v1/projects/{project.pk}/daily-reports/{summary.pk}/provenance/activity/{act.pk}/'
            obs_prov = same_org_obs_client.get(prov_url)
            assert obs_prov.status_code == 200
            for row in obs_prov.data['rows']:
                assert row['can_view_source'] is False
                assert row['href'] is None
