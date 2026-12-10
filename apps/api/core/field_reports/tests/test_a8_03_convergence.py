"""Convergence regression suite for A.8.03 (T044–T060)."""
from __future__ import annotations

from datetime import date, time
from decimal import Decimal
from io import BytesIO
import uuid

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.db import connection
from django.test.utils import CaptureQueriesContext
from django.utils import timezone
from openpyxl import load_workbook
import pytest
from rest_framework.test import APIClient

from audit.models import AuditLog
from common.reporting_units import SpecialtyUnit
from field_reports.models import (
    DailyReport,
    DailyReportCorrectionRequest,
    DailyReportDerivedSource,
    DailyReportEquipment,
    DailyReportLabor,
    DailyReportMaterial,
    DailyReportWorkedShift,
    ReconciliationStatus,
    ReportStatus,
)
from field_reports.pdf import generate_daily_report_pdf
from field_reports.serializers import DailyReportDetailSerializer
from field_reports.services.correction_service import cancel_correction, open_correction
from field_reports.services.daily_report_aggregation import (
    compute_aggregation_fingerprint,
    rebuild_daily_report_summary,
)
from field_reports.services.material_reconciliation import reconcile_report_materials
from field_reports.shiraz_file4_excel import ShirazFile4ExcelBuilder
from field_reports.tests.daily_report_summary_helpers import make_sub_report
from inventory.models import DepartmentActivityRecord
from master_data.models import (
    MemberStatus,
    OrganizationUnit,
    ProjectMember,
    ProjectMemberRole,
    Role,
    RolePermission,
    Unit,
)
from resources.models import InventoryTransaction, Material, TransactionType
from sub_reports.models import (
    Discipline,
    DisciplineSubReport,
    DisciplineSubReportActivity,
    DisciplineSubReportLabor,
    DisciplineSubReportMachinery,
    DisciplineSubReportMaterial,
    SubReportStatus,
)
from sub_reports.unit_report_services import UnitReportError, approve_unit_report

User = get_user_model()
DAY = date(2026, 10, 5)


def _make_actor(
    username: str,
    *,
    project=None,
    permissions=None,
    org_unit=None,
    is_admin_group: bool = False,
    is_superuser: bool = False,
):
    user = User.objects.create_user(
        username=username,
        password='pw',
        is_superuser=is_superuser,
        is_staff=is_superuser,
    )
    if org_unit is not None:
        user.org_unit = org_unit
        user.save(update_fields=['org_unit'])
    if is_admin_group:
        user.groups.add(Group.objects.get_or_create(name='admin')[0])
    if project is not None and permissions is not None:
        role = Role.objects.create(role_name=f'role-{username}-{uuid.uuid4().hex[:6]}')
        for codename in permissions:
            RolePermission.objects.create(role=role, permission_codename=codename)
        member = ProjectMember.objects.create(
            project=project, user=user, status=MemberStatus.ACTIVE,
        )
        ProjectMemberRole.objects.create(member=member, role=role)
    client = APIClient()
    client.force_authenticate(user=user)
    return user, client


def _kg_unit():
    unit, _ = Unit.objects.get_or_create(unit_symbol='kg', defaults={'unit_name': 'Kilogram'})
    return unit


# ---------------------------------------------------------------------------
# T044: Scoped observation across daily/unit/resources/provenance/exports
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT044ScopedObservation:
    def test_same_org_vs_cross_org_observer_boundaries(self, project, user):
        own_org = OrganizationUnit.objects.create(code='T44-OWN', name='Own Org')
        other_org = OrganizationUnit.objects.create(code='T44-OTH', name='Other Org')
        project.owning_unit = own_org
        project.save(update_fields=['owning_unit'])

        unit_kg = _kg_unit()
        mat = Material.objects.create(
            project=project, material_code='T44-MAT', material_name='Steel', unit=unit_kg,
        )
        InventoryTransaction.objects.create(
            project=project, material=mat, tx_type=TransactionType.IN,
            quantity=Decimal('20.0000'), tx_date=DAY, document_ref='T44-DOC', created_by=user,
        )
        sr = make_sub_report(
            project, user, unit=SpecialtyUnit.WAREHOUSE, discipline=Discipline.CIVIL,
            status=SubReportStatus.APPROVED, report_date=DAY,
        )
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='receipt', material_ref=mat,
            material_description='Steel', quantity=Decimal('20.0000'), unit='kg',
            warehouse_document_reference='T44-DOC',
        )
        summary = rebuild_daily_report_summary(project.id, DAY, user=user)
        DailyReportLabor.objects.create(
            report=summary, labor_category='direct', job_title='Welder',
            shift_1_count=2, daily_rate=Decimal('1500000.00'), is_derived=False,
        )
        DailyReportEquipment.objects.create(
            report=summary, equipment_name='Crane', shift='day', status='active',
            ownership_type='rented', productive_hours=Decimal('4.00'),
            hourly_rate=Decimal('800000.00'), fuel_cost=Decimal('120000.00'),
        )

        _, same_obs = _make_actor('t44-same-obs', org_unit=own_org, is_admin_group=True)
        _, cross_obs = _make_actor('t44-cross-obs', org_unit=other_org, is_admin_group=True)

        endpoints = [
            f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/',
            f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/',
            f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/excel/',
            f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/pdf/',
            f'/api/v1/projects/{project.id}/units/warehouse/daily-reports/{sr.id}/',
            f'/api/v1/projects/{project.id}/units/warehouse/daily-reports/{sr.id}/materials/',
            f'/api/v1/projects/{project.id}/materials/',
            f'/api/v1/projects/{project.id}/inventory-transactions/',
        ]
        for url in endpoints:
            assert same_obs.get(url).status_code == 200, f'same-org observer denied on {url}'
            assert cross_obs.get(url).status_code == 403, f'cross-org observer allowed on {url}'

        # Same-org observer sees provenance but NOT sensitive wage/rate/fuel_cost fields
        detail = same_obs.get(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/').data
        assert detail['materials'][0]['provenance'], 'same-org observer should see provenance'
        for lab in detail['labor']:
            assert 'daily_rate' not in lab
        for eq in detail['equipment']:
            assert 'hourly_rate' not in eq
            assert 'fuel_cost' not in eq

        # Same-org observer cannot mutate
        assert same_obs.post(
            f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/'
        ).status_code == 403


# ---------------------------------------------------------------------------
# T045: Observer date lookup is strictly read-only
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT045ObserverByDateReadOnly:
    def test_observer_get_by_date_missing_returns_404_with_zero_writes(self, project, user):
        own_org = OrganizationUnit.objects.create(code='T45-OWN', name='Own Org')
        project.owning_unit = own_org
        project.save(update_fields=['owning_unit'])

        _, same_obs = _make_actor('t45-obs', org_unit=own_org, is_admin_group=True)
        _, editor = _make_actor('t45-editor', project=project, permissions=['view_reports', 'edit_reports'])

        missing_day = date(2026, 10, 12)
        reports_before = DailyReport.all_objects.filter(project=project, report_date=missing_day).count()
        audits_before = AuditLog.objects.count()

        resp = same_obs.get(f'/api/v1/projects/{project.id}/daily-reports/by-date/?date={missing_day.isoformat()}')
        assert resp.status_code == 404
        assert DailyReport.all_objects.filter(project=project, report_date=missing_day).count() == reports_before == 0
        assert AuditLog.objects.count() == audits_before

        # Editor GET and HEAD on missing date must also perform zero writes
        editor_get_missing = editor.get(f'/api/v1/projects/{project.id}/daily-reports/by-date/?date={missing_day.isoformat()}')
        assert editor_get_missing.status_code == 404
        assert DailyReport.all_objects.filter(project=project, report_date=missing_day).count() == 0
        assert AuditLog.objects.count() == audits_before

        editor_head_missing = editor.head(f'/api/v1/projects/{project.id}/daily-reports/by-date/?date={missing_day.isoformat()}')
        assert editor_head_missing.status_code == 404
        assert DailyReport.all_objects.filter(project=project, report_date=missing_day).count() == 0
        assert AuditLog.objects.count() == audits_before

        # Same-org observer POST /by-date/ is rejected with 403 and zero writes
        obs_post = same_obs.post(
            f'/api/v1/projects/{project.id}/daily-reports/by-date/',
            {'date': missing_day.isoformat()},
            format='json',
        )
        assert obs_post.status_code == 403
        assert DailyReport.all_objects.filter(project=project, report_date=missing_day).count() == 0

        # Editor POST /by-date/ creates summary
        post_resp = editor.post(
            f'/api/v1/projects/{project.id}/daily-reports/by-date/',
            {'date': missing_day.isoformat()},
            format='json',
        )
        assert post_resp.status_code in (200, 201)
        assert DailyReport.all_objects.filter(project=project, report_date=missing_day).count() == 1

        # GET and HEAD on existing date perform zero additional writes
        audits_after_post = AuditLog.objects.count()
        assert editor.get(f'/api/v1/projects/{project.id}/daily-reports/by-date/?date={missing_day.isoformat()}').status_code == 200
        assert editor.head(f'/api/v1/projects/{project.id}/daily-reports/by-date/?date={missing_day.isoformat()}').status_code == 200
        assert DailyReport.all_objects.filter(project=project, report_date=missing_day).count() == 1
        assert AuditLog.objects.count() == audits_after_post


# ---------------------------------------------------------------------------
# T046: Strict SoD including superusers and corrections
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT046StrictSoDSuperuserAndCorrections:
    def test_superuser_cannot_self_approve_unit_or_daily_or_correction(self, project):
        su, su_client = _make_actor(
            't46-su',
            project=project,
            permissions=['view_reports', 'edit_reports', 'approve_reports'],
            is_superuser=True,
        )
        approver, approver_client = _make_actor(
            't46-approver',
            project=project,
            permissions=['view_reports', 'edit_reports', 'approve_reports'],
        )
        _, independent_approver_client = _make_actor(
            't46-approver-2',
            project=project,
            permissions=['view_reports', 'edit_reports', 'approve_reports'],
        )

        # 1. Unit report self-approval blocked even for superuser
        sr = make_sub_report(
            project, su, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
            status=SubReportStatus.SUBMITTED, report_date=DAY,
        )
        DisciplineSubReportActivity.objects.create(
            sub_report=sr, row_number=1, activity_description='Pour concrete', quantity=Decimal('5.00'),
        )
        sr.submitted_by = su
        sr.save(update_fields=['submitted_by'])
        from sub_reports.unit_report_views import _sod_violation

        url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{sr.id}/'
        for creator, submitter in ((su, None), (approver, su)):
            sr.created_by = creator
            sr.submitted_by = submitter
            sr.save(update_fields=['created_by', 'submitted_by'])
            detail = su_client.get(url)
            assert detail.status_code == 200
            assert detail.data['capabilities']['can_approve'] is False
            assert _sod_violation(sr, su) == 'sod_self_approve'
        assert approver_client.get(url).data['capabilities']['can_approve'] is False
        assert independent_approver_client.get(url).data['capabilities']['can_approve'] is True
        sr.created_by = su
        sr.save(update_fields=['created_by'])
        with pytest.raises(UnitReportError) as exc_info:
            approve_unit_report(sr, user=su)
        assert exc_info.value.get_codes()['code'] == 'sod_self_approve'

        # Independent approver succeeds
        approved_sr = approve_unit_report(sr, user=approver)
        assert approved_sr.status == SubReportStatus.APPROVED

        # 2. Daily report self-approval blocked even for superuser
        summary = rebuild_daily_report_summary(project.id, DAY, user=su)
        assert su_client.post(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/submit/').status_code == 200
        self_approve = su_client.post(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/approve/')
        assert self_approve.status_code == 400
        assert self_approve.data['error']['code'] == 'sod_self_approval_forbidden'

        # Independent approver approves v1
        approve_v1 = independent_approver_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/approve/'
        )
        assert approve_v1.status_code == 200, approve_v1.data

        # 3. Correction requested by superuser cannot be approved by same superuser
        corr = open_correction(source_report=summary, user=su, reason='Fix quantity discrepancy in summary')
        corr_draft = corr.result_report
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{corr_draft.id}/submit/'
        ).status_code == 200
        # Even though approver submitted it, su requested the correction -> su cannot approve!
        su_corr_approve = su_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{corr_draft.id}/approve/'
        )
        assert su_corr_approve.status_code == 400
        assert su_corr_approve.data['error']['code'] == 'sod_self_approval_forbidden'


# ---------------------------------------------------------------------------
# T047: Atomic locked material refresh
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT047AtomicMaterialsRefresh:
    def test_post_materials_reconciliation_updates_draft_and_rejects_locked(self, project):
        editor, editor_client = _make_actor(
            't47-editor', project=project, permissions=['view_reports', 'edit_reports'],
        )
        _, approver_client = _make_actor(
            't47-approver', project=project, permissions=['view_reports', 'approve_reports'],
        )
        unit_kg = _kg_unit()
        mat = Material.objects.create(project=project, material_code='T47-M', material_name='Cement', unit=unit_kg)
        tx = InventoryTransaction.objects.create(
            project=project, material=mat, tx_type=TransactionType.IN,
            quantity=Decimal('10.0000'), tx_date=DAY, document_ref='T47-DOC', created_by=editor,
        )
        sr = make_sub_report(
            project, editor, unit=SpecialtyUnit.WAREHOUSE, discipline=Discipline.CIVIL,
            status=SubReportStatus.APPROVED, report_date=DAY,
        )
        DisciplineSubReportActivity.objects.create(
            sub_report=sr, row_number=1, activity_description='Warehouse intake', quantity=Decimal('10.00'),
        )
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='receipt', material_ref=mat,
            material_description='Cement', quantity=Decimal('10.0000'), unit='kg',
            warehouse_document_reference='T47-DOC',
        )
        summary = rebuild_daily_report_summary(project.id, DAY, user=editor)
        row = summary.material_entries.get(is_deleted=False)
        assert row.reconciliation_status == ReconciliationStatus.MATCH

        # Change warehouse document quantity, then POST refresh on draft -> updates to mismatch
        tx.quantity = Decimal('15.0000')
        tx.save(update_fields=['quantity'])
        resp = editor_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/'
        )
        assert resp.status_code == 200
        row.refresh_from_db()
        assert row.reconciliation_status == ReconciliationStatus.MISMATCH
        assert row.receipt_resolved is False

        # Submit & approve -> POST refresh is rejected and does NOT mutate stored status
        assert editor_client.post(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/submit/').status_code == 200
        assert approver_client.post(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/approve/').status_code == 200
        tx.quantity = Decimal('10.0000')
        tx.save(update_fields=['quantity'])
        locked_resp = editor_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/'
        )
        assert locked_resp.status_code == 400
        assert locked_resp.data['error']['code'] == 'report_locked'
        row.refresh_from_db()
        assert row.reconciliation_status == ReconciliationStatus.MISMATCH


# ---------------------------------------------------------------------------
# T048: Official approved version preserved during correction drafting/submission
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT048OfficialVersionDuringCorrection:
    def test_approved_version_stays_official_until_successor_approved(self, project):
        editor, editor_client = _make_actor(
            't48-editor', project=project, permissions=['view_reports', 'edit_reports'],
        )
        _, approver_client = _make_actor(
            't48-approver', project=project, permissions=['view_reports', 'approve_reports'],
        )
        unit_kg = _kg_unit()
        mat = Material.objects.create(project=project, material_code='T48-M', material_name='Steel', unit=unit_kg)
        tx = InventoryTransaction.objects.create(
            project=project, material=mat, tx_type=TransactionType.IN,
            quantity=Decimal('30.0000'), tx_date=DAY, document_ref='T48-DOC', created_by=editor,
        )
        sr = make_sub_report(
            project, editor, unit=SpecialtyUnit.WAREHOUSE, discipline=Discipline.CIVIL,
            status=SubReportStatus.APPROVED, report_date=DAY,
        )
        DisciplineSubReportActivity.objects.create(
            sub_report=sr, row_number=1, activity_description='Pouring', quantity=Decimal('7.00'),
        )
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='receipt', material_ref=mat,
            material_description='Steel', quantity=Decimal('30.0000'), unit='kg',
            warehouse_document_reference='T48-DOC',
        )
        v1 = rebuild_daily_report_summary(project.id, DAY, user=editor)
        assert editor_client.post(f'/api/v1/projects/{project.id}/daily-reports/{v1.id}/submit/').status_code == 200
        assert approver_client.post(f'/api/v1/projects/{project.id}/daily-reports/{v1.id}/approve/').status_code == 200

        # Open correction draft
        corr = open_correction(source_report=v1, user=editor, reason='Correction check for official version')
        draft = corr.result_report

        # by-date returns v1 (official approved), not draft
        by_date = editor_client.get(f'/api/v1/projects/{project.id}/daily-reports/by-date/?date={DAY.isoformat()}')
        assert by_date.status_code == 200
        assert str(by_date.data['report_id']) == str(v1.id)

        # activity-log official totals still include v1
        act_log = editor_client.get(f'/api/v1/projects/{project.id}/activity-log/')
        assert act_log.status_code == 200
        assert act_log.data['count'] == 1
        assert str(act_log.data['results'][0]['report_id']) == str(v1.id)

        # excel range includes v1
        xl_resp = editor_client.get(
            f'/api/v1/projects/{project.id}/daily-reports/excel/?date_from={DAY.isoformat()}&date_to={DAY.isoformat()}'
        )
        assert xl_resp.status_code == 200

        # Direct DELETE on open correction draft is rejected with use_cancel_correction
        del_resp = editor_client.delete(f'/api/v1/projects/{project.id}/daily-reports/{draft.id}/')
        assert del_resp.status_code == 400
        assert del_resp.data['error']['code'] == 'use_cancel_correction'

        # Cancel correction restores linked_daily_report to v1
        sr.linked_daily_report = draft
        sr.save(update_fields=['linked_daily_report'])
        cancel_correction(correction=corr, user=editor)
        sr.refresh_from_db()
        assert sr.linked_daily_report_id == v1.id

        # Open second correction, mutate warehouse doc, submit & approve -> successor reconciles on approval
        corr2 = open_correction(source_report=v1, user=editor, reason='Final correction for approval check')
        v2 = corr2.result_report
        tx.quantity = Decimal('35.0000')
        tx.save(update_fields=['quantity'])
        assert editor_client.post(f'/api/v1/projects/{project.id}/daily-reports/{v2.id}/submit/').status_code == 200
        # While submitted, official by-date is STILL v1
        by_date_sub = editor_client.get(f'/api/v1/projects/{project.id}/daily-reports/by-date/?date={DAY.isoformat()}')
        assert str(by_date_sub.data['report_id']) == str(v1.id)

        assert approver_client.post(f'/api/v1/projects/{project.id}/daily-reports/{v2.id}/approve/').status_code == 200
        by_date_v2 = editor_client.get(f'/api/v1/projects/{project.id}/daily-reports/by-date/?date={DAY.isoformat()}')
        assert str(by_date_v2.data['report_id']) == str(v2.id)
        v2_row = v2.material_entries.get(is_deleted=False)
        assert v2_row.reconciliation_status == ReconciliationStatus.MISMATCH
        # v1 stored snapshot remains intact as MATCH
        v1_row = v1.material_entries.get(is_deleted=False)
        assert v1_row.reconciliation_status == ReconciliationStatus.MATCH


# ---------------------------------------------------------------------------
# T049: Request-aware FA/EN localization of derived-readonly & idempotency errors
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT049LocalizedErrors:
    def test_fa_and_en_messages_with_stable_codes(self, project):
        editor, client = _make_actor(
            't49-editor', project=project, permissions=['view_reports', 'edit_reports'],
        )
        # derived_readonly on POST /daily-reports/ with derived sections
        en_resp = client.post(
            f'/api/v1/projects/{project.id}/daily-reports/',
            {'report_date': DAY.isoformat(), 'activities': [{'activity_description': 'X'}]},
            format='json',
            HTTP_ACCEPT_LANGUAGE='en',
        )
        fa_resp = client.post(
            f'/api/v1/projects/{project.id}/daily-reports/',
            {'report_date': DAY.isoformat(), 'activities': [{'activity_description': 'X'}]},
            format='json',
            HTTP_ACCEPT_LANGUAGE='fa',
        )
        assert en_resp.status_code == 400 and fa_resp.status_code == 400
        assert en_resp.data['error']['code'] == 'derived_readonly'
        assert fa_resp.data['error']['code'] == 'derived_readonly'
        assert en_resp.data['error']['message'] != fa_resp.data['error']['message']

        # invalid_idempotency_key on unit report material create
        sr = make_sub_report(
            project, editor, unit=SpecialtyUnit.WAREHOUSE, discipline=Discipline.CIVIL,
            status=SubReportStatus.DRAFT, report_date=DAY,
        )
        mat_url = f'/api/v1/projects/{project.id}/units/warehouse/daily-reports/{sr.id}/materials/'
        bad_key_fa = client.post(
            mat_url,
            {'transaction_type': 'waste', 'material_description': 'Scrap', 'quantity': '1', 'unit': 'kg'},
            format='json',
            HTTP_IDEMPOTENCY_KEY='bad key with spaces!!',
            HTTP_ACCEPT_LANGUAGE='fa',
        )
        assert bad_key_fa.status_code == 400
        assert bad_key_fa.data['error']['code'] == 'invalid_idempotency_key'

        # operation_id_reused with different payload
        key = str(uuid.uuid4())
        r1 = client.post(
            mat_url,
            {'transaction_type': 'waste', 'material_description': 'Scrap A', 'quantity': '1', 'unit': 'kg'},
            format='json',
            HTTP_IDEMPOTENCY_KEY=key,
        )
        assert r1.status_code == 201
        r2_en = client.post(
            mat_url,
            {'transaction_type': 'waste', 'material_description': 'Scrap B', 'quantity': '2', 'unit': 'kg'},
            format='json',
            HTTP_IDEMPOTENCY_KEY=key,
            HTTP_ACCEPT_LANGUAGE='en',
        )
        r2_fa = client.post(
            mat_url,
            {'transaction_type': 'waste', 'material_description': 'Scrap B', 'quantity': '2', 'unit': 'kg'},
            format='json',
            HTTP_IDEMPOTENCY_KEY=key,
            HTTP_ACCEPT_LANGUAGE='fa',
        )
        assert r2_en.status_code == 409 and r2_fa.status_code == 409
        assert r2_en.data['error']['code'] == 'operation_id_reused'
        assert r2_fa.data['error']['code'] == 'operation_id_reused'
        assert r2_en.data['error']['message'] != r2_fa.data['error']['message']


# ---------------------------------------------------------------------------
# T051: Stored snapshot vs live drift separation
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT051SnapshotVsLiveDrift:
    def test_approved_report_exposes_snapshot_separately_from_live_drift(self, project):
        editor, editor_client = _make_actor(
            't51-editor', project=project, permissions=['view_reports', 'edit_reports'],
        )
        _, approver_client = _make_actor(
            't51-approver', project=project, permissions=['view_reports', 'approve_reports'],
        )
        unit_kg = _kg_unit()
        mat = Material.objects.create(project=project, material_code='T51-M', material_name='Steel', unit=unit_kg)
        tx = InventoryTransaction.objects.create(
            project=project, material=mat, tx_type=TransactionType.IN,
            quantity=Decimal('40.0000'), tx_date=DAY, document_ref='T51-DOC', created_by=editor,
        )
        sr = make_sub_report(
            project, editor, unit=SpecialtyUnit.WAREHOUSE, discipline=Discipline.CIVIL,
            status=SubReportStatus.APPROVED, report_date=DAY,
        )
        DisciplineSubReportActivity.objects.create(
            sub_report=sr, row_number=1, activity_description='Steel intake', quantity=Decimal('40.00'),
        )
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='receipt', material_ref=mat,
            material_description='Steel', quantity=Decimal('40.0000'), unit='kg',
            warehouse_document_reference='T51-DOC',
        )
        summary = rebuild_daily_report_summary(project.id, DAY, user=editor)
        assert editor_client.post(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/submit/').status_code == 200
        assert approver_client.post(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/approve/').status_code == 200

        # Mutate warehouse document after approval
        tx.quantity = Decimal('55.0000')
        tx.save(update_fields=['quantity'])

        resp = editor_client.get(f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/materials-reconciliation/')
        assert resp.status_code == 200
        item = resp.data['items'][0]
        assert item['snapshot_status'] == ReconciliationStatus.MATCH
        assert item['snapshot_document_qty'] == '40.0000'
        assert item['status'] == ReconciliationStatus.MISMATCH
        assert item['document_qty'] == '55.0000'
        assert item['drift_detected'] is True


# ---------------------------------------------------------------------------
# T052: Unified stable client_row_id across online create and offline v2 replay
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT052UnifiedClientRowId:
    def test_online_and_offline_v2_share_client_row_id_across_all_4_sections(
        self, project, settings, activity, approved_measurement,
    ):
        settings.V2_OFFLINE_SYNC_ENABLED = True
        editor, client = _make_actor(
            't52-editor', project=project, permissions=['view_reports', 'edit_reports'],
        )
        activity.status = 'in_progress'
        activity.is_deleted = False
        activity.save(update_fields=['status', 'is_deleted'])
        sr = make_sub_report(
            project, editor, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
            status=SubReportStatus.DRAFT, report_date=DAY,
        )
        from projects.models import Stakeholder

        contractor = Stakeholder.objects.create(
            project=project, name='T52 Contractor', role='contractor', created_by=editor,
        )
        sections = [
            (
                'activities',
                'activity',
                {
                    'activity_ref': str(activity.id),
                    'contractor_ref': str(contractor.id),
                    'activity_description': 'Blockwork',
                    'shift': 'shift_1',
                    'foreman_count': 1,
                    'worker_count': 2,
                    'quantity': '12.00',
                    'unit': 'm2',
                },
                lambda: sr.activities.filter(is_deleted=False).count(),
            ),
            (
                'labor',
                'labor',
                {'labor_category': 'direct', 'job_title': 'Mason', 'present_count': 3},
                lambda: sr.labor_entries.filter(is_deleted=False).count(),
            ),
            (
                'machinery',
                'machinery',
                {
                    'equipment_type': 'Mixer',
                    'status_total': 1,
                    'status_active': 1,
                    'operating_hours': '4.00',
                    'stoppage_hours': '0.00',
                    'repair_hours': '0.00',
                },
                lambda: sr.machinery_rows.filter(is_deleted=False).count(),
            ),
            (
                'materials',
                'material',
                {'transaction_type': 'waste', 'material_description': 'Offcuts', 'quantity': '2.0000', 'unit': 'kg'},
                lambda: sr.material_entries.filter(is_deleted=False).count(),
            ),
        ]

        for endpoint_seg, v2_kind, base_payload, count_fn in sections:
            cid = f'client-{endpoint_seg}-1'
            url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{sr.id}/{endpoint_seg}/'
            payload = dict(base_payload, client_row_id=cid)

            # 1. Online create with key A
            first_operation_id = str(uuid.uuid4())
            r1 = client.post(url, payload, format='json', HTTP_IDEMPOTENCY_KEY=first_operation_id)
            assert r1.status_code == 201, r1.data
            assert count_fn() == 1

            # 2. Online retry with DIFFERENT Idempotency-Key B but same client_row_id -> 200 replay, 0 duplicates
            r2 = client.post(url, payload, format='json', HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()))
            assert r2.status_code == 200, r2.data
            assert r2.headers.get('X-Idempotent-Replay') == 'true'
            assert count_fn() == 1

            # 3. Offline v2 replay with same client_id and new operation_id -> reuses canonical row, 0 duplicates
            v2_resp = client.post(
                f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/',
                {
                    'contract_version': 2,
                    'operations': [
                        {
                            'operation_id': str(uuid.uuid4()),
                            'action': 'create',
                            'scope': {
                                'report_id': str(sr.id),
                                'unit': 'buildings',
                                'report_date': DAY.isoformat(),
                            },
                            'target': {
                                'kind': v2_kind,
                                'report_id': str(sr.id),
                                'client_row_id': cid,
                            },
                            'payload': base_payload,
                        }
                    ],
                },
                format='json',
            )
            assert v2_resp.status_code == 200, v2_resp.data
            assert v2_resp.data['results'][0]['outcome'] == 'success', v2_resp.data
            assert v2_resp.data['results'][0]['target']['client_id'] == cid
            assert count_fn() == 1

            from sub_reports.models import OfflineOperationReceipt

            assert OfflineOperationReceipt.objects.filter(
                project=project, result__target__client_id=cid, outcome='success',
            ).count() == 1

            # 4. Distinct client_row_id creates a second distinct row
            r3 = client.post(
                url,
                dict(base_payload, client_row_id=f'client-{endpoint_seg}-2'),
                format='json',
                HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()),
            )
            assert r3.status_code == 201
            assert count_fn() == 2


# ---------------------------------------------------------------------------
# T053 & T054: Reconciliation strictness & stale verification invalidation
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT053AndT054ReconciliationStrictness:
    def test_missing_unit_wrong_material_non_in_tx_and_stale_invalidation(self, project, user):
        unit_kg = _kg_unit()
        mat_no_unit = Material.objects.create(project=project, material_code='T53-NU', material_name='NoUnit', unit=None)
        mat_steel = Material.objects.create(project=project, material_code='T53-ST', material_name='Steel', unit=unit_kg)
        mat_cement = Material.objects.create(project=project, material_code='T53-CM', material_name='Cement', unit=unit_kg)

        # Doc with missing unit on material
        InventoryTransaction.objects.create(
            project=project, material=mat_no_unit, tx_type=TransactionType.IN,
            quantity=Decimal('10.0000'), tx_date=DAY, document_ref='DOC-NO-UNIT', created_by=user,
        )
        # Doc for cement, referenced by steel row (wrong material)
        InventoryTransaction.objects.create(
            project=project, material=mat_cement, tx_type=TransactionType.IN,
            quantity=Decimal('10.0000'), tx_date=DAY, document_ref='DOC-WRONG-MAT', created_by=user,
        )
        # OUT transaction referenced by receipt row (wrong tx_type)
        InventoryTransaction.objects.create(
            project=project, material=mat_steel, tx_type=TransactionType.OUT,
            quantity=Decimal('10.0000'), tx_date=DAY, document_ref='DOC-OUT-TX', created_by=user,
        )
        # Initially valid matching receipt doc
        doc_valid = InventoryTransaction.objects.create(
            project=project, material=mat_steel, tx_type=TransactionType.IN,
            quantity=Decimal('25.0000'), tx_date=DAY, document_ref='DOC-VALID', created_by=user,
        )

        sr = make_sub_report(
            project, user, unit=SpecialtyUnit.WAREHOUSE, discipline=Discipline.CIVIL,
            status=SubReportStatus.APPROVED, report_date=DAY,
        )
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='receipt', material_ref=mat_no_unit,
            material_description='NoUnit Row', quantity=Decimal('10.0000'), unit='kg',
            warehouse_document_reference='DOC-NO-UNIT',
        )
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='receipt', material_ref=mat_steel,
            material_description='WrongMat Row', quantity=Decimal('10.0000'), unit='kg',
            warehouse_document_reference='DOC-WRONG-MAT',
        )
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='receipt', material_ref=mat_steel,
            material_description='OutTx Row', quantity=Decimal('10.0000'), unit='kg',
            warehouse_document_reference='DOC-OUT-TX',
        )
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='receipt', material_ref=mat_steel,
            material_description='Valid Row', quantity=Decimal('25.0000'), unit='kg',
            warehouse_document_reference='DOC-VALID',
        )

        summary = rebuild_daily_report_summary(project.id, DAY, user=user)
        by_desc = {r.material_description: r for r in summary.material_entries.filter(is_deleted=False)}

        assert by_desc['NoUnit Row'].reconciliation_status == ReconciliationStatus.INSUFFICIENT_DATA
        assert by_desc['NoUnit Row'].reconciliation_reason == 'unit_missing'
        assert by_desc['NoUnit Row'].receipt_resolved is False

        assert by_desc['WrongMat Row'].reconciliation_status == ReconciliationStatus.INSUFFICIENT_DATA
        assert by_desc['WrongMat Row'].receipt_resolved is False

        assert by_desc['OutTx Row'].reconciliation_status == ReconciliationStatus.INSUFFICIENT_DATA
        assert by_desc['OutTx Row'].receipt_resolved is False

        assert by_desc['Valid Row'].reconciliation_status == ReconciliationStatus.MATCH
        assert by_desc['Valid Row'].receipt_resolved is True

        # Mutate valid doc quantity -> rebuild flips receipt_resolved to False while keeping document evidence
        doc_valid.quantity = Decimal('30.0000')
        doc_valid.save(update_fields=['quantity'])
        summary = rebuild_daily_report_summary(project.id, DAY, user=user)
        valid_row = summary.material_entries.get(material_description='Valid Row', is_deleted=False)
        assert valid_row.reconciliation_status == ReconciliationStatus.MISMATCH
        assert valid_row.receipt_resolved is False
        assert valid_row.reconciliation_document_id == str(doc_valid.id)
        assert valid_row.reconciliation_document_quantity == Decimal('30.0000')

        # Soft-delete valid doc -> rebuild flips to insufficient_data
        doc_valid.is_deleted = True
        doc_valid.deleted_at = timezone.now()
        doc_valid.save(update_fields=['is_deleted', 'deleted_at'])
        summary = rebuild_daily_report_summary(project.id, DAY, user=user)
        valid_row = summary.material_entries.get(material_description='Valid Row', is_deleted=False)
        assert valid_row.reconciliation_status == ReconciliationStatus.INSUFFICIENT_DATA
        assert valid_row.receipt_resolved is False


# ---------------------------------------------------------------------------
# T055: Incomplete grouped material quantities
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT055IncompleteGroupedQuantities:
    def test_unknown_only_mixed_and_explicit_zero_grouped_summary(self, project, user):
        sr = make_sub_report(
            project, user, unit=SpecialtyUnit.WAREHOUSE, discipline=Discipline.CIVIL,
            status=SubReportStatus.APPROVED, report_date=DAY,
        )
        # Unknown-only material
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='receipt', material_description='Sand',
            quantity=None, unit='m3', warehouse_document_reference='WD-SAND',
        )
        # Mixed known + unknown material
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='consumption', material_description='Gravel',
            quantity=Decimal('10.0000'), unit='m3', consumption_location='Zone A',
        )
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='consumption', material_description='Gravel',
            quantity=None, unit='m3', consumption_location='Zone B',
        )
        # Explicit zero material
        DisciplineSubReportMaterial.objects.create(
            sub_report=sr, transaction_type='waste', material_description='Bricks',
            quantity=Decimal('0.0000'), unit='pcs',
        )

        summary = rebuild_daily_report_summary(project.id, DAY, user=user)
        data = DailyReportDetailSerializer(summary).data
        grouped = {g['material_description']: g for g in data['materials_summary']['grouped_summary']}

        assert grouped['Sand']['total_received'] is None
        assert grouped['Sand']['net_quantity'] is None
        assert grouped['Sand']['quantities_incomplete'] is True
        assert 'received' in grouped['Sand']['incomplete_kinds']

        assert grouped['Gravel']['total_consumed'] == 10.0
        assert grouped['Gravel']['net_quantity'] is None
        assert grouped['Gravel']['quantities_incomplete'] is True
        assert 'consumed' in grouped['Gravel']['incomplete_kinds']

        assert grouped['Bricks']['total_waste'] == 0.0
        assert grouped['Bricks']['net_quantity'] == 0.0
        assert grouped['Bricks']['quantities_incomplete'] is False


# ---------------------------------------------------------------------------
# T056: Legacy DepartmentActivityRecord zero vs unset
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT056LegacyDepartmentActivityRecord:
    def test_executed_quantity_zero_vs_none_and_fingerprint(self, project, user):
        sr = make_sub_report(
            project, user, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
            status=SubReportStatus.APPROVED, report_date=DAY,
        )
        dar_zero = DepartmentActivityRecord.objects.create(
            project=project, date=DAY, department='civil', unit_report=sr,
            activity_description='Zero Qty Task', executed_quantity=Decimal('0.000'),
            unit='m2',
        )
        dar_none = DepartmentActivityRecord.objects.create(
            project=project, date=DAY, department='civil', unit_report=sr,
            activity_description='Unset Qty Task', executed_quantity=None,
            unit='m2',
        )
        summary = rebuild_daily_report_summary(project.id, DAY, user=user)
        fp1 = summary.aggregation_fingerprint
        acts = {a.activity_description: a for a in summary.activities.filter(is_deleted=False)}

        assert acts['Zero Qty Task'].quantity == Decimal('0.000')
        assert acts['Zero Qty Task'].quantity_measured is True
        assert acts['Unset Qty Task'].quantity is None
        assert acts['Unset Qty Task'].quantity_measured is False

        # Edit executed_quantity from None to 5.000 -> fingerprint changes & rebuild updates row
        dar_none.executed_quantity = Decimal('5.000')
        dar_none.save(update_fields=['executed_quantity'])
        summary = rebuild_daily_report_summary(project.id, DAY, user=user)
        fp2 = summary.aggregation_fingerprint
        assert fp2 != fp1
        act_updated = summary.activities.get(activity_description='Unset Qty Task', is_deleted=False)
        assert act_updated.quantity == Decimal('5.000')
        assert act_updated.quantity_measured is True


# ---------------------------------------------------------------------------
# T057: Recompute derived labor work hours on worked-shift changes
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT057WorkedShiftRecompute:
    def test_worked_shift_changes_recompute_derived_labor_work_hours(self, project):
        editor, client = _make_actor(
            't57-editor', project=project, permissions=['view_reports', 'edit_reports'],
        )
        sr = make_sub_report(
            project, editor, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
            status=SubReportStatus.APPROVED, report_date=DAY,
        )
        DisciplineSubReportLabor.objects.create(
            sub_report=sr, labor_category='direct', job_title='Carpenter', present_count=2,
        )
        summary = rebuild_daily_report_summary(project.id, DAY, user=editor)
        lab = summary.labor_entries.get(job_title='Carpenter', is_deleted=False)
        # No worked shift recorded yet -> work_hours is None (unknown)
        assert lab.work_hours is None

        # PATCH worked_shifts via header serializer -> recomputes stored work_hours = 2 * 8 = 16.00
        resp = client.patch(
            f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/',
            {
                'worked_shifts': [
                    {'shift_id': 1, 'actual_duration_hours': '8.00'},
                ]
            },
            format='json',
        )
        assert resp.status_code == 200, resp.data
        lab.refresh_from_db()
        assert lab.work_hours == Decimal('16.00')

        # Measured 0 headcount on recorded shift -> Decimal('0.00')
        lab_zero = DisciplineSubReportLabor.objects.create(
            sub_report=sr, labor_category='direct', job_title='Helper', present_count=0,
        )
        summary = rebuild_daily_report_summary(project.id, DAY, user=editor)
        helper_row = summary.labor_entries.get(job_title='Helper', is_deleted=False)
        assert helper_row.work_hours == Decimal('0.00')


# ---------------------------------------------------------------------------
# T058: Excel & PDF actual person-hours and machinery operating/stoppage/repair
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT058ExcelPdfExports:
    def test_excel_and_pdf_include_actual_person_hours_and_machinery_hours_fa_en(self, project, user):
        sr = make_sub_report(
            project, user, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
            status=SubReportStatus.APPROVED, report_date=DAY,
        )
        DisciplineSubReportLabor.objects.create(
            sub_report=sr, labor_category='direct', job_title='Ironworker', present_count=3,
        )
        DisciplineSubReportMachinery.objects.create(
            sub_report=sr, row_number=1, equipment_type='Excavator 20T',
            status_total=1, status_active=1,
            operating_hours=Decimal('6.00'), stoppage_hours=Decimal('0.00'), repair_hours=Decimal('1.50'),
        )
        summary = rebuild_daily_report_summary(project.id, DAY, user=user)

        # Without worked shift -> Excel shows localized Unknown for actual person-hours
        wb_en_unk = load_workbook(BytesIO(ShirazFile4ExcelBuilder(summary, language='en').build()[0]))
        ws_en_unk = wb_en_unk.active
        vals_unk = [
            cell.value for row in ws_en_unk.iter_rows() for cell in row if cell.value is not None
        ]
        assert any('Actual person-hours' in str(v) for v in vals_unk)
        assert any('Unknown' in str(v) for v in vals_unk)

        # Add worked shift (8h) -> 3 * 8 = 24.0
        DailyReportWorkedShift.objects.create(
            report=summary, shift_id=1, actual_duration_hours=Decimal('8.00'),
        )
        from field_reports.services.daily_report_aggregation import sync_derived_labor_work_hours
        sync_derived_labor_work_hours(summary)
        wb_en = load_workbook(BytesIO(ShirazFile4ExcelBuilder(summary, language='en').build()[0]))
        vals_en = [cell.value for row in wb_en.active.iter_rows() for cell in row if cell.value is not None]
        assert 24.0 in vals_en

        wb_fa = load_workbook(BytesIO(ShirazFile4ExcelBuilder(summary, language='fa').build()[0]))
        vals_fa = [cell.value for row in wb_fa.active.iter_rows() for cell in row if cell.value is not None]
        assert any('نفر-ساعت واقعی' in str(v) for v in vals_fa)
        assert 24.0 in vals_fa

        # PDF generation succeeds in both EN and FA with machinery stoppage/repair & actual person-hours
        pdf_en = generate_daily_report_pdf(summary, language='en')[0]
        pdf_fa = generate_daily_report_pdf(summary, language='fa')[0]
        assert pdf_en.startswith(b'%PDF') and len(pdf_en) > 1000
        assert pdf_fa.startswith(b'%PDF') and len(pdf_fa) > 1000


# ---------------------------------------------------------------------------
# T059: Persisted contributor attribution for eligible empty unit reports
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT059EmptyUnitReportContributorPersistence:
    def test_empty_unit_report_persisted_and_cloned_without_synthetic_rows(self, project, user):
        empty_sr = make_sub_report(
            project, user, unit=SpecialtyUnit.SECURITY, discipline=Discipline.CIVIL,
            status=SubReportStatus.APPROVED, report_date=DAY,
        )
        summary = rebuild_daily_report_summary(project.id, DAY, user=user)

        assert summary.activities.filter(is_deleted=False).count() == 0
        assert summary.labor_entries.filter(is_deleted=False).count() == 0
        assert summary.equipment_entries.filter(is_deleted=False).count() == 0
        assert summary.material_entries.filter(is_deleted=False).count() == 0

        prov = DailyReportDerivedSource.objects.filter(
            daily_report=summary, derived_kind='unit_report', source_report=empty_sr,
        )
        assert prov.count() == 1

        data = DailyReportDetailSerializer(summary).data
        assert len(data['aggregation']['persisted_contributors']) == 1
        assert data['aggregation']['persisted_contributors'][0]['report_id'] == str(empty_sr.id)

        # Approve and open correction -> contributor provenance is cloned onto correction draft
        summary.status = ReportStatus.APPROVED
        summary.save(update_fields=['status'])
        corr = open_correction(source_report=summary, user=user, reason='Keep empty contributor provenance')
        corr_draft = corr.result_report
        assert DailyReportDerivedSource.objects.filter(
            daily_report=corr_draft, derived_kind='unit_report', source_report=empty_sr,
        ).count() == 1


# ---------------------------------------------------------------------------
# T060: Bounded query counts for provenance & reconciliation
# ---------------------------------------------------------------------------


@pytest.mark.django_db
class TestT060BoundedQueryCounts:
    def test_detail_and_reconciliation_queries_do_not_scale_with_row_count(self, project, user):
        unit_kg = _kg_unit()
        sr = make_sub_report(
            project, user, unit=SpecialtyUnit.WAREHOUSE, discipline=Discipline.CIVIL,
            status=SubReportStatus.APPROVED, report_date=DAY,
        )

        def _add_rows(start_idx: int, count: int):
            for i in range(start_idx, start_idx + count):
                mat = Material.objects.create(
                    project=project, material_code=f'T60-M-{i}', material_name=f'Mat {i}', unit=unit_kg,
                )
                InventoryTransaction.objects.create(
                    project=project, material=mat, tx_type=TransactionType.IN,
                    quantity=Decimal('10.0000'), tx_date=DAY, document_ref=f'T60-DOC-{i}', created_by=user,
                )
                DisciplineSubReportMaterial.objects.create(
                    sub_report=sr, transaction_type='receipt', material_ref=mat,
                    material_description=f'Mat {i}', quantity=Decimal('10.0000'), unit='kg',
                    warehouse_document_reference=f'T60-DOC-{i}',
                )

        # 2 rows
        _add_rows(0, 2)
        summary = rebuild_daily_report_summary(project.id, DAY, user=user)

        with CaptureQueriesContext(connection) as ctx_rec_small:
            reconcile_report_materials(summary, persist=False)
        with CaptureQueriesContext(connection) as ctx_ser_small:
            DailyReportDetailSerializer(summary).data

        # Add 8 more rows (total 10 rows)
        _add_rows(2, 8)
        summary = rebuild_daily_report_summary(project.id, DAY, user=user)

        with CaptureQueriesContext(connection) as ctx_rec_large:
            reconcile_report_materials(summary, persist=False)
        with CaptureQueriesContext(connection) as ctx_ser_large:
            DailyReportDetailSerializer(summary).data

        # 0 write queries during persist=False reconciliation
        write_sql = [
            q['sql'] for q in ctx_rec_large.captured_queries
            if q['sql'].lstrip().upper().startswith(('INSERT', 'UPDATE', 'DELETE'))
        ]
        assert write_sql == [], f'Unexpected DB writes on persist=False: {write_sql}'

        # Query counts stay constant (no N+1 growth from 2 rows -> 10 rows)
        assert len(ctx_rec_large) <= len(ctx_rec_small) + 2, (
            f'Reconciliation queries scaled: 2 rows={len(ctx_rec_small)}, 10 rows={len(ctx_rec_large)}'
        )
        assert len(ctx_ser_large) <= len(ctx_ser_small) + 2, (
            f'Serializer queries scaled: 2 rows={len(ctx_ser_small)}, 10 rows={len(ctx_ser_large)}'
        )


@pytest.mark.django_db
def test_phase9_scoped_reporting_observation(project, user):
    own = OrganizationUnit.objects.create(code='P9-OWN', name='Owning unit')
    other = OrganizationUnit.objects.create(code='P9-OTHER', name='Foreign unit')
    project.owning_unit = own
    project.save(update_fields=['owning_unit'])
    _, allowed = _make_actor('phase9-own', org_unit=own, is_admin_group=True)
    _, denied = _make_actor('phase9-other', org_unit=other, is_admin_group=True)
    _, member = _make_actor('phase9-member', project=project, permissions=['view_reports', 'view_procurement'])
    report = DailyReport.objects.create(project=project, report_date=DAY, created_by=user)
    for endpoint in ('activity-log/', 'activity-log/filters/', 'personnel-summary/',
                     'labor-productivity/', f'daily-reports/{report.id}/navigation/',
                     'labor-camp/', 'manpower/', 'weather/', 'equipment-log/',
                     'equipment-log/summary/', 'material-requests/'):
        url = f'/api/v1/projects/{project.id}/{endpoint}'
        assert denied.get(url).status_code == 403, endpoint
        assert allowed.get(url).status_code == 200, endpoint
        assert member.get(url).status_code == 200, endpoint


@pytest.mark.django_db
def test_phase9_head_never_mutates_report_state(project, user):
    _, editor = _make_actor('phase9-head', project=project, permissions=['view_reports', 'edit_reports'])
    report = DailyReport.objects.create(
        project=project, report_date=DAY, status=ReportStatus.APPROVED, created_by=user,
    )
    base = f'/api/v1/projects/{project.id}/daily-reports/'
    for endpoint in ('by-date/?date=2026-10-06', f'{report.id}/correction-requests/',
                     f'{report.id}/materials-reconciliation/'):
        with CaptureQueriesContext(connection) as queries:
            response = editor.head(base + endpoint)
        assert response.status_code in (200, 404, 405), endpoint
        assert not any(
            q['sql'].lstrip().upper().startswith(('INSERT', 'UPDATE', 'DELETE'))
            for q in queries.captured_queries
        ), endpoint
    assert DailyReport.objects.filter(project=project).count() == 1
    assert not DailyReportCorrectionRequest.objects.filter(project=project).exists()


@pytest.mark.django_db
def test_phase9_equipment_sensitive_read_fields(project, user):
    from field_reports.models import Equipment, EquipmentLog

    own = OrganizationUnit.objects.create(code='P10-EQUIP', name='Owning unit')
    other = OrganizationUnit.objects.create(code='P10-EQUIP-OTHER', name='Other unit')
    project.owning_unit = own
    project.save(update_fields=['owning_unit'])
    _, observer = _make_actor('phase10-equipment-observer', org_unit=own, is_admin_group=True)
    _, outsider = _make_actor('phase10-equipment-outsider', org_unit=other, is_admin_group=True)
    _, reader = _make_actor('phase9-equipment-reader', project=project, permissions=['view_reports'])
    _, allowed = _make_actor('phase9-equipment-rate', project=project, permissions=['view_reports', 'view_wage'])
    machine = Equipment.objects.create(
        project=project, equipment_code='P9-E1', equipment_name='Fixture crane', default_hourly_rate=20, created_by=user,
    )
    EquipmentLog.objects.create(
        project=project, log_date=DAY, equipment=machine, equipment_name=machine.equipment_name,
        productive_hours=4, idle_hours=0, hourly_rate=20, fuel_cost=10, created_by=user,
    )
    base = f'/api/v1/projects/{project.id}/'
    assert 'default_hourly_rate' not in reader.get(f'{base}equipment/{machine.id}/').data
    assert allowed.get(f'{base}equipment/{machine.id}/').data['default_hourly_rate'] == '20.00'
    assert 'total_cost' not in reader.get(f'{base}equipment-utilization/summary/').data
    assert 'total_cost' in allowed.get(f'{base}equipment-utilization/summary/').data
    for endpoint, fields in (
        ('equipment/', ('default_hourly_rate',)),
        ('equipment-log/', ('hourly_rate', 'fuel_cost')),
        ('equipment-utilization/', ('total_cost',)),
    ):
        for client, can_view in ((reader, False), (observer, False), (allowed, True)):
            response = client.get(base + endpoint)
            assert response.status_code == 200
            rows = response.data if isinstance(response.data, list) else response.data['results']
            assert len(rows) == 1
            assert all((field in rows[0]) == can_view for field in fields)
        assert outsider.get(base + endpoint).status_code == 403


@pytest.mark.django_db
def test_phase9_warehouse_related_records_stay_project_scoped(project, user):
    from projects.services import create_project_with_creator

    _, editor = _make_actor(
        'phase9-warehouse-editor', project=project, permissions=['view_reports', 'edit_reports'],
    )
    foreign = create_project_with_creator(
        creator=user, project_code='P9-FOREIGN', project_name='Other project',
        employer='Fixture employer', start_date=DAY,
    )
    local_material = Material.objects.create(project=project, material_code='P9-L', material_name='Local', unit=_kg_unit())
    foreign_material = Material.objects.create(project=foreign, material_code='P9-F', material_name='Foreign', unit=_kg_unit())
    tx_url = f'/api/v1/projects/{project.id}/inventory-transactions/'
    body = {'material': str(foreign_material.id), 'tx_date': DAY.isoformat(), 'tx_type': 'in',
            'quantity': '12', 'document_ref': 'P9-DOC'}
    assert editor.post(tx_url, body, format='json').status_code == 400
    body['material'] = str(local_material.id)
    created = editor.post(tx_url, body, format='json')
    assert created.status_code == 201, created.data
    tx = InventoryTransaction.objects.get(pk=created.data['id'])
    assert editor.patch(f'{tx_url}{tx.id}/', {'material': str(foreign_material.id)}).status_code == 400

    InventoryTransaction.objects.create(
        project=foreign, material=local_material, tx_type=TransactionType.IN,
        quantity=99, tx_date=DAY, document_ref='P9-FOREIGN-STOCK', created_by=user,
    )
    InventoryTransaction.objects.create(
        project=project, material=foreign_material, tx_type=TransactionType.IN,
        quantity=12, tx_date=DAY, document_ref='P9-BAD-RELATION', created_by=user,
    )
    report = DailyReport.objects.create(project=project, report_date=DAY, created_by=user)
    for ref, material in (('P9-DOC', local_material), ('P9-BAD-RELATION', None)):
        DailyReportMaterial.objects.create(
            report=report, material_ref=material, transaction_type='receipt',
            material_description='Fixture', quantity=12, unit='kg', warehouse_document_reference=ref,
        )
    result = reconcile_report_materials(report, persist=False)
    by_ref = {row['warehouse_document_reference']: row for row in result['items']}
    assert by_ref['P9-DOC']['cross_check']['global_balance'] == '12.0000'
    assert by_ref['P9-BAD-RELATION']['status'] == 'insufficient_data'
    assert by_ref['P9-BAD-RELATION']['evidence']['resolved_document_id'] is None


@pytest.mark.django_db
def test_phase9_correction_publication_rolls_back_reconciliation(project, user, monkeypatch):
    from field_reports.services import weather_forecast

    editor, editor_client = _make_actor(
        'phase9-publish-editor', project=project, permissions=['view_reports', 'edit_reports'],
    )
    _, approver = _make_actor(
        'phase9-publish-approver', project=project, permissions=['view_reports', 'approve_reports'],
    )
    original = DailyReport.objects.create(
        project=project, report_date=DAY, status=ReportStatus.APPROVED, created_by=user,
    )
    material = Material.objects.create(project=project, material_code='P9-PUB', material_name='Steel', unit=_kg_unit())
    InventoryTransaction.objects.create(
        project=project, material=material, tx_type=TransactionType.IN,
        quantity=15, tx_date=DAY, document_ref='P9-PUB', created_by=user,
    )
    DailyReportMaterial.objects.create(
        report=original, material_ref=material, transaction_type='receipt', material_description='Steel',
        quantity=12, unit='kg', warehouse_document_reference='P9-PUB',
        reconciliation_status='match', reconciliation_document_quantity=12, receipt_resolved=True,
    )
    correction = open_correction(source_report=original, user=editor, reason='Atomic correction fixture')
    draft = correction.result_report
    draft.status = ReportStatus.SUBMITTED
    draft.submitted_by = editor
    draft.save(update_fields=['status', 'submitted_by'])

    def fail_publication(*args, **kwargs):
        raise RuntimeError('Synthetic publication failure')

    monkeypatch.setattr(weather_forecast, 'capture_report_weather', fail_publication)
    with pytest.raises(RuntimeError, match='Synthetic publication failure'):
        approver.post(f'/api/v1/projects/{project.id}/daily-reports/{draft.id}/approve/')
    draft.refresh_from_db()
    assert draft.status == ReportStatus.SUBMITTED
    assert draft.material_entries.get().reconciliation_status == 'match'
    official = editor_client.post(f'/api/v1/projects/{project.id}/daily-reports/by-date/', {'date': DAY.isoformat()})
    assert official.data['report_id'] == str(original.id)
    assert official.data['pending_correction_report_id'] == str(draft.id)


@pytest.mark.django_db
def test_phase9_ambiguous_documents_require_a_unique_matching_line(project, user):
    from field_reports.services.material_reconciliation import evaluate_material_row

    material = Material.objects.create(project=project, material_code='P9-AM1', material_name='Steel', unit=_kg_unit())
    other = Material.objects.create(project=project, material_code='P9-AM2', material_name='Other steel', unit=_kg_unit())
    for item in (material, other):
        InventoryTransaction.objects.create(
            project=project, material=item, tx_type=TransactionType.IN,
            quantity=5, tx_date=DAY, document_ref='P9-AMB', created_by=user,
        )
    report = DailyReport.objects.create(project=project, report_date=DAY, created_by=user)
    row = DailyReportMaterial.objects.create(
        report=report, transaction_type='receipt', material_description='Steel',
        quantity=5, unit='kg', warehouse_document_reference='P9-AMB',
    )
    assert evaluate_material_row(project.id, row).discrepancy_reason == 'document_ambiguous'
    live = reconcile_report_materials(report, persist=False)['items'][0]
    assert live['status'] == 'insufficient_data'
    assert live['evidence']['resolved_document_id'] is None
    row.material_ref = material
    row.save(update_fields=['material_ref'])
    assert reconcile_report_materials(report, persist=False)['items'][0]['status'] == 'match'


@pytest.mark.django_db
def test_phase9_resource_totals_use_official_version_and_actual_hours(project, user):
    from field_reports.services.equipment_utilization import equipment_utilization_list
    from field_reports.services.labor_productivity import labor_productivity_report
    from field_reports.services.personnel_summary import personnel_summary

    original = DailyReport.objects.create(
        project=project, report_date=DAY, status=ReportStatus.APPROVED, created_by=user,
    )
    DailyReportLabor.objects.create(
        report=original, project=project, report_date=DAY, job_title='Fixture labor',
        labor_category='direct', shift_1_count=2, overtime_hours=1,
    )
    DailyReportEquipment.objects.create(
        report=original, equipment_name='Fixture loader', shift='day', status='active',
    )
    assert labor_productivity_report(project.id, group_by='job_title')['total_labor_hours'] is None
    provisional_equipment = equipment_utilization_list(project.id)[0]
    assert provisional_equipment['productive_hours'] is None
    assert provisional_equipment['idle_hours'] is None
    assert provisional_equipment['utilization_rate'] is None
    DailyReportWorkedShift.objects.create(report=original, shift_id=1, actual_duration_hours=5)
    assert labor_productivity_report(project.id, group_by='job_title')['total_labor_hours'] == 11

    request = open_correction(source_report=original, user=user, reason='Correct synthetic resource total')
    draft = request.result_report
    revised_labor = draft.labor_entries.get()
    revised_labor.shift_1_count = 3
    revised_labor.save()
    assert labor_productivity_report(project.id, group_by='job_title')['total_labor_hours'] == 11
    draft.status = ReportStatus.APPROVED
    draft.save(update_fields=['status'])
    request.status = 'approved'
    request.save(update_fields=['status'])
    result = labor_productivity_report(project.id, group_by='job_title')
    assert result['total_labor_hours'] == 16
    assert result['rows'][0]['person_shifts'] == 3
    assert list(personnel_summary(project.id, DAY, DAY)['totals_by_date'].values()) == [3]
    assert len(equipment_utilization_list(project.id)) == 1


@pytest.mark.django_db
def test_phase9_labor_breakdown_and_warehouse_refresh_have_independent_snapshots(project, user):
    from field_reports.services.daily_report_aggregation import build_aggregation_meta

    unit_report = make_sub_report(
        project, user, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
        status=SubReportStatus.SUBMITTED, report_date=DAY,
    )
    source = DisciplineSubReportLabor.objects.create(
        sub_report=unit_report, job_title='Historic mason', labor_category='direct',
        present_count=3, leave_count=1, overtime_hours=2,
    )
    material = Material.objects.create(project=project, material_code='P9-DRIFT', material_name='Steel', unit=_kg_unit())
    doc = InventoryTransaction.objects.create(
        project=project, material=material, tx_type=TransactionType.IN, quantity=5,
        tx_date=DAY, document_ref='P9-DRIFT', created_by=user,
    )
    DisciplineSubReportMaterial.objects.create(
        sub_report=unit_report, transaction_type='receipt', material_ref=material,
        material_description='Steel', quantity=5, unit='kg', warehouse_document_reference='P9-DRIFT',
    )
    report = rebuild_daily_report_summary(project.id, DAY, user=user)
    doc.quantity = 9
    doc.save(update_fields=['quantity'])
    comparison = lambda: build_aggregation_meta(project.id, DAY, report)['snapshot_source_comparison']
    assert comparison() == 'changed'
    reconcile_report_materials(report, persist=True)
    report.refresh_from_db()
    assert comparison() == 'matching_fingerprint'

    source.leave_count = 4
    source.overtime_hours = 9
    source.save(update_fields=['leave_count', 'overtime_hours'])
    reconcile_report_materials(report, persist=True)
    report.refresh_from_db()
    assert comparison() == 'changed'
    report.status = ReportStatus.APPROVED
    report.save(update_fields=['status'])
    source.delete()
    breakdown = DailyReportDetailSerializer(report).data['labor'][0]['per_unit_breakdown'][0]
    assert breakdown['leave_count'] == 1
    assert Decimal(breakdown['overtime_hours']) == 2


@pytest.mark.django_db(transaction=True)
def test_phase9_concurrent_correction_approval_publishes_once(project, user):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    from django.db import close_old_connections

    editor, _ = _make_actor(
        'phase9-concurrent-editor', project=project, permissions=['view_reports', 'edit_reports'],
    )
    approver, _ = _make_actor(
        'phase9-concurrent-approver', project=project, permissions=['view_reports', 'approve_reports'],
    )
    original = DailyReport.objects.create(
        project=project, report_date=DAY, status=ReportStatus.APPROVED, created_by=user,
    )
    correction = open_correction(source_report=original, user=editor, reason='Concurrent approval fixture')
    draft = correction.result_report
    draft.status = ReportStatus.SUBMITTED
    draft.submitted_by = editor
    draft.save(update_fields=['status', 'submitted_by'])
    barrier = Barrier(2)

    def publish():
        close_old_connections()
        try:
            client = APIClient()
            client.force_authenticate(user=approver)
            barrier.wait(timeout=10)
            return client.post(f'/api/v1/projects/{project.pk}/daily-reports/{draft.pk}/approve/').status_code
        finally:
            connection.close()

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(publish) for _ in range(2)]
        assert sorted(future.result(timeout=25) for future in futures) == [200, 400]
    correction.refresh_from_db()
    draft.refresh_from_db()
    assert correction.status == 'approved'
    assert draft.status == ReportStatus.APPROVED
    assert DailyReport.objects.filter(project=project, is_current=True, status=ReportStatus.APPROVED).count() == 1


@pytest.mark.django_db
def test_phase10_authenticated_detail_queries_stay_bounded_for_mixed_resources(project, user):
    from field_reports.models import Equipment
    from project_templates.models import ProjectTemplate
    from project_templates.services import activate_project_reporting_configuration
    from sub_reports.models import DisciplineSubReportConcrete

    template = ProjectTemplate.objects.create(template_name='Phase 10 query fixture', created_by=user)
    config = activate_project_reporting_configuration(
        project=project, template=template, effective_from=DAY, user=user,
    )
    reasons = list(config.stoppage_reasons.values_list('reason_code', flat=True))
    assert reasons
    kg = _kg_unit()

    _, reader = _make_actor(
        'phase9-query-reader', project=project, permissions=['view_reports'],
    )
    report = make_sub_report(
        project, user, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
        status=SubReportStatus.SUBMITTED, report_date=DAY,
    )

    def add_resources(start, count):
        for number in range(start, start + count):
            machine = Equipment.objects.create(
                project=project, equipment_code=f'PHASE9-Q-{number}', equipment_name=f'Fixture machine {number}',
                created_by=user,
            )
            DisciplineSubReportActivity.objects.create(
                sub_report=report, row_number=number, activity_description=f'Work {number}', quantity=0,
            )
            DisciplineSubReportLabor.objects.create(
                sub_report=report, labor_category='direct', job_title=f'Job {number}', present_count=1,
            )
            DisciplineSubReportMachinery.objects.create(
                sub_report=report, row_number=number, equipment_type='Loader', equipment_ref=machine,
                status_total=1, status_active=1,
                stoppage_reason_code=reasons[number % len(reasons)],
            )
            DisciplineSubReportConcrete.objects.create(
                sub_report=report, concrete_description=f'Pour {number}', volume_m3=Decimal('2.000'),
                batching_plant='Query fixture plant',
            )
            material = Material.objects.create(
                project=project, material_code=f'PHASE10-M-{number}', material_name=f'Material {number}',
                unit=kg,
            )
            document_ref = f'PHASE10-DOC-{number}'
            InventoryTransaction.objects.create(
                project=project, material=material, tx_type=TransactionType.WASTE,
                quantity=Decimal('1'), tx_date=DAY, document_ref=document_ref, created_by=user,
            )
            DisciplineSubReportMaterial.objects.create(
                sub_report=report, transaction_type='waste', material_description=f'Waste {number}',
                quantity=1, unit='kg', material_ref=material, warehouse_document_reference=document_ref,
            )

    def query_count(url):
        with CaptureQueriesContext(connection) as queries:
            response = reader.get(url)
        assert response.status_code == 200
        if url.endswith(f'/{summary.id}/'):
            assert all(row['stoppage_reason_label'] for row in response.data['machinery_rows'])
            assert all(row['qc_details'] for row in response.data['concrete_logs'])
        return len(queries)

    add_resources(1, 2)
    summary = rebuild_daily_report_summary(project.id, DAY, user=user)
    base = f'/api/v1/projects/{project.id}/daily-reports/{summary.id}/'
    endpoints = [base, base + 'materials-reconciliation/']
    before = [query_count(url) for url in endpoints]
    add_resources(3, 10)
    with CaptureQueriesContext(connection) as rebuild_queries:
        rebuild_daily_report_summary(project.id, DAY, user=user)
    table = connection.ops.quote_name(InventoryTransaction._meta.db_table)
    document_selects = [
        query['sql'] for query in rebuild_queries
        if query['sql'].lstrip().startswith('SELECT') and f'FROM {table}' in query['sql']
    ]
    assert len(document_selects) <= 2, document_selects
    after = [query_count(url) for url in endpoints]
    assert all(large <= small + 2 for small, large in zip(before, after)), (before, after)


@pytest.mark.django_db
def test_phase10_legacy_sync_conflict_wages_require_explicit_permission(project, user):
    report = DailyReport.objects.create(
        project=project, report_date=DAY, status=ReportStatus.APPROVED, created_by=user,
    )
    DailyReportLabor.objects.create(
        report=report, labor_category='direct', job_title='Welder', shift_1_count=2, daily_rate=150,
    )
    DailyReportEquipment.objects.create(
        report=report, equipment_name='Crane', productive_hours=4, hourly_rate=80, fuel_cost=12,
    )
    standalone = DailyReportDetailSerializer(report).data
    assert 'daily_rate' not in standalone['labor'][0]
    assert 'hourly_rate' not in standalone['equipment'][0]
    assert 'fuel_cost' not in standalone['equipment'][0]
    for can_view in (False, True):
        _, client = _make_actor(
            f'phase10-sync-wage-{can_view}', project=project,
            permissions=['view_reports', 'edit_reports'] + (['view_wage'] if can_view else []),
        )
        response = client.post(
            f'/api/v1/projects/{project.id}/daily-reports/sync-batch/',
            [{'local_id': 'phase10-wages', 'report_date': DAY.isoformat()}], format='json',
        )
        assert response.status_code == 200
        result = response.data['results'][0]
        assert result['status'] == 'conflict'
        snapshot = result['server_payload']
        assert snapshot['labor'][0].get('daily_rate') == ('150.00' if can_view else None)
        assert snapshot['equipment'][0].get('hourly_rate') == ('80.00' if can_view else None)
        assert snapshot['equipment'][0].get('fuel_cost') == ('12.00' if can_view else None)
        if not can_view:
            assert 'daily_rate' not in snapshot['labor'][0]
            assert 'hourly_rate' not in snapshot['equipment'][0]
            assert 'fuel_cost' not in snapshot['equipment'][0]


@pytest.mark.django_db
def test_phase10_offline_errors_follow_locale_including_replays(project, user, settings):
    settings.V2_OFFLINE_SYNC_ENABLED = True
    editor, client = _make_actor(
        'phase10-localization', project=project, permissions=['view_reports', 'edit_reports'],
    )
    unit = make_sub_report(
        project, editor, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
        status=SubReportStatus.DRAFT, report_date=DAY,
    )
    daily = DailyReport.objects.create(project=project, report_date=DAY, created_by=user)
    client_row_id = str(uuid.uuid4())
    payload = {
        'transaction_type': 'waste', 'material_description': 'Original offcuts',
        'quantity': '1.0000', 'unit': 'kg',
    }
    unit_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{unit.id}/materials/'
    created = client.post(
        unit_url, {**payload, 'client_row_id': client_row_id}, format='json',
        HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()),
    )
    assert created.status_code == 201
    url = f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/'
    operations = [
        {
            'operation_id': str(uuid.uuid4()),
            'scope': {'kind': 'project_metadata', 'report_id': str(daily.id), 'report_date': DAY.isoformat()},
            'action': 'create',
            'target': {'kind': 'activity', 'client_id': str(uuid.uuid4())},
            'payload': {'activity_description': 'Unexpected authored row'},
        },
        {
            'operation_id': str(uuid.uuid4()),
            'scope': {'kind': 'unit', 'report_id': str(unit.id), 'unit': 'buildings', 'report_date': DAY.isoformat()},
            'action': 'create',
            'target': {'kind': 'material', 'client_id': client_row_id},
            'payload': {**payload, 'quantity': '2.0000'},
        },
    ]
    expected = {
        'en': (
            'Derived rows are read-only.',
            'This operation identifier was already used with a different payload.',
        ),
        'fa': (
            'ردیف‌های مشتق‌شده فقط‌خواندنی هستند',
            'این شناسه عملیات پیشتر با محتوای دیگری استفاده شده است',
        ),
    }
    for locale, messages in expected.items():
        response = client.post(
            url, {'contract_version': 2, 'operations': operations}, format='json', HTTP_ACCEPT_LANGUAGE=locale,
        )
        assert response.status_code == 200
        assert [result['error'] for result in response.data['results']] == [
            {'code': code, 'message': message}
            for code, message in zip(('derived_readonly', 'operation_id_reused'), messages)
        ]
    assert unit.material_entries.count() == 1


# ---------------------------------------------------------------------------
# Phase 11 Convergence Tests (T088, T089, T090, T092, T094, T095)
# ---------------------------------------------------------------------------


@pytest.mark.django_db
def test_phase11_t088_warehouse_relation_scoping_and_catalog_preservation(project, user):
    from projects.models import Activity, Project, Stakeholder, WBS
    from resources.models import InventoryTransaction, Material, Supplier, TransactionType
    from sub_reports.services.section_validation import find_warehouse_document_candidates

    other_project = Project.objects.create(
        project_name='Other Warehouse Project',
        project_code=f'OWP-{uuid.uuid4().hex[:6]}',
    )
    _, editor = _make_actor('p11-t88', project=project, permissions=['view_reports', 'edit_reports'])
    unit_kg = Unit.objects.create(unit_name='Kilogram P11', unit_symbol='kg-p11')

    catalog_mat = Material.objects.create(
        project=None, material_code='CAT-01', material_name='Catalog Cement', unit=unit_kg,
    )
    foreign_mat = Material.objects.create(
        project=other_project, material_code='FOR-01', material_name='Foreign Steel', unit=unit_kg,
    )
    foreign_supplier = Supplier.objects.create(project=other_project, supplier_name='Foreign Supplier', created_by=user)
    foreign_wbs = WBS.add_root(project=other_project, wbs_code='W-FOR', wbs_name='Foreign WBS')
    foreign_activity = Activity.objects.create(
        project=other_project, wbs=foreign_wbs, activity_code='FA-01', activity_name='Foreign Activity', created_by=user,
    )
    foreign_report = DailyReport.objects.create(project=other_project, report_date=DAY, created_by=user)

    # Valid catalog material tx in project
    valid_tx = InventoryTransaction.objects.create(
        project=project, material=catalog_mat, tx_date=DAY,
        tx_type=TransactionType.IN, quantity=Decimal('25.0000'), document_ref='DOC-CAT-1', created_by=user,
    )
    # Inconsistent tx with foreign material
    InventoryTransaction.objects.create(
        project=project, material=foreign_mat, tx_date=DAY,
        tx_type=TransactionType.IN, quantity=Decimal('100.0000'), document_ref='DOC-BAD-MAT', created_by=user,
    )
    # Inconsistent tx with foreign supplier, foreign activity, and foreign daily_report
    InventoryTransaction.objects.create(
        project=project, material=catalog_mat, supplier=foreign_supplier,
        tx_date=DAY, tx_type=TransactionType.IN, quantity=Decimal('50.0000'), document_ref='DOC-BAD-SUP', created_by=user,
    )
    InventoryTransaction.objects.create(
        project=project, material=catalog_mat, activity=foreign_activity,
        tx_date=DAY, tx_type=TransactionType.IN, quantity=Decimal('50.0000'), document_ref='DOC-BAD-ACT', created_by=user,
    )
    InventoryTransaction.objects.create(
        project=project, material=catalog_mat, daily_report=foreign_report,
        tx_date=DAY, tx_type=TransactionType.IN, quantity=Decimal('50.0000'), document_ref='DOC-BAD-REP', created_by=user,
    )

    # Document reads exclude all 4 inconsistent txs, keep valid catalog tx
    tx_list = editor.get(f'/api/v1/projects/{project.id}/inventory-transactions/')
    assert tx_list.status_code == 200
    items = tx_list.data['results'] if isinstance(tx_list.data, dict) else tx_list.data
    assert [str(item['id']) for item in items] == [str(valid_tx.id)]

    # find_warehouse_document_candidates honors exact same rule
    assert [d.id for d in find_warehouse_document_candidates(project.id, 'DOC-CAT-1')] == [valid_tx.id]
    assert find_warehouse_document_candidates(project.id, 'DOC-BAD-MAT') == []
    assert find_warehouse_document_candidates(project.id, 'DOC-BAD-SUP') == []
    assert find_warehouse_document_candidates(project.id, 'DOC-BAD-ACT') == []
    assert find_warehouse_document_candidates(project.id, 'DOC-BAD-REP') == []

    # Daily report reconciliation & serializer scope foreign identifiers and exclude inconsistent stock
    report = DailyReport.objects.create(project=project, report_date=DAY, created_by=user, is_auto_summary=True)
    good_row = DailyReportMaterial.objects.create(
        report=report, material_ref=catalog_mat, material_description='Catalog Cement',
        quantity=Decimal('25.0000'), unit='kg-p11', transaction_type='receipt',
        warehouse_document_reference='DOC-CAT-1', is_derived=True,
    )
    bad_row = DailyReportMaterial.objects.create(
        report=report, material_ref=foreign_mat, material_description='Foreign Steel',
        quantity=Decimal('50.0000'), unit='kg-p11', transaction_type='receipt',
        warehouse_document_reference='DOC-BAD-SUP',
        reconciliation_document_id=str(valid_tx.id),
        is_derived=True,
    )
    rec = editor.get(f'/api/v1/projects/{project.id}/daily-reports/{report.id}/materials-reconciliation/')
    assert rec.status_code == 200
    by_id = {item['material_entry_id']: item for item in rec.data['items']}
    assert by_id[str(good_row.id)]['status'] == 'match'
    # Advisory balance for catalog_mat only includes valid_tx (25), not the 3 inconsistent 50s
    assert by_id[str(good_row.id)]['cross_check']['global_balance'] == '25.0000'
    assert by_id[str(bad_row.id)]['status'] == 'insufficient_data'
    assert by_id[str(bad_row.id)]['material_ref'] is None

    detail = editor.get(f'/api/v1/projects/{project.id}/daily-reports/{report.id}/')
    assert detail.status_code == 200
    mat_by_id = {m['id']: m for m in detail.data['materials']}
    assert str(mat_by_id[str(good_row.id)]['material_ref']) == str(catalog_mat.id)
    assert mat_by_id[str(bad_row.id)]['material_ref'] is None


@pytest.mark.django_db
def test_phase11_t089_single_warehouse_snapshot_for_eval_and_fingerprint(project, user, monkeypatch):
    from field_reports.services import material_reconciliation as mr
    from resources.models import InventoryTransaction, Material, TransactionType

    unit_kg = Unit.objects.create(unit_name='Kilogram P11-89', unit_symbol='kg-89')
    mat = Material.objects.create(project=project, material_code='M89', material_name='Sand', unit=unit_kg)
    tx = InventoryTransaction.objects.create(
        project=project, material=mat, tx_date=DAY,
        tx_type=TransactionType.IN, quantity=Decimal('10.0000'), document_ref='DOC-89', created_by=user,
    )
    report = DailyReport.objects.create(
        project=project, report_date=DAY, created_by=user, is_auto_summary=True,
        aggregation_input_fingerprints={'units': 'u1', 'warehouse': 'old'},
    )
    row = DailyReportMaterial.objects.create(
        report=report, material_ref=mat, material_description='Sand',
        quantity=Decimal('10.0000'), unit='kg-89', transaction_type='receipt',
        warehouse_document_reference='DOC-89', is_derived=True,
    )

    orig_loader = mr.load_warehouse_document_snapshot

    def mutating_loader(project_id, doc_refs):
        snapshot = orig_loader(project_id, doc_refs)
        # Simulate concurrent warehouse mutation right after snapshot read
        InventoryTransaction.objects.filter(pk=tx.pk).update(quantity=Decimal('99.0000'))
        return snapshot

    monkeypatch.setattr(mr, 'load_warehouse_document_snapshot', mutating_loader)
    res = mr.reconcile_report_materials(report, persist=True)
    assert res['persisted'] is True
    row.refresh_from_db()
    report.refresh_from_db()
    # Evaluated against 10.0000 (match), so stored receipt_resolved=True agrees with saved fingerprint
    assert row.reconciliation_status == 'match'
    assert row.receipt_resolved is True

    # Restore loader and verify the concurrent mutation to 99.0000 is now detected as drift!
    monkeypatch.setattr(mr, 'load_warehouse_document_snapshot', orig_loader)
    live = mr.reconcile_report_materials(report, persist=False)
    assert live['has_drift'] is True
    assert live['items'][0]['status'] == 'mismatch'


@pytest.mark.django_db
def test_phase11_t090_bilingual_excel_and_pdf_exports(project, user):
    from io import BytesIO
    from openpyxl import load_workbook
    from field_reports.models import DailyReportActivity, DailyReportMachineryRow
    from field_reports.pdf import generate_daily_report_pdf

    report = DailyReport.objects.create(project=project, report_date=DAY, created_by=user, is_auto_summary=True)
    DailyReportActivity.objects.create(
        report=report, activity_description='Unmeasured activity', quantity=None, quantity_measured=False, is_derived=True,
    )
    DailyReportMachineryRow.objects.create(
        report=report, equipment_type='Crane', status_total=1, operating_hours=None, is_derived=True,
    )
    material = Material.objects.create(project=project, material_code='P11-EXPORT')
    document = InventoryTransaction.objects.create(
        project=project, material=material, tx_type=TransactionType.IN,
        quantity=0, tx_date=DAY, document_ref='P11-EXPORT', created_by=user,
    )
    DailyReportMaterial.objects.create(
        report=report, material_ref=material, material_description='Verified Cement', quantity=Decimal('0.0000'),
        unit='kg', transaction_type='receipt', receipt_resolved=True, reconciliation_status='match', is_derived=True,
        reconciliation_document_id=str(document.pk), reconciliation_document_quantity=document.quantity,
    )
    DailyReportMaterial.objects.create(
        report=report, material_description='Returned Paint', quantity=None,
        unit='L', transaction_type='return', receipt_resolved=False, is_derived=True,
    )

    # Excel EN & FA
    wb_en = load_workbook(BytesIO(ShirazFile4ExcelBuilder(report, language='en').build()[0]))
    vals_en = [str(c) for row in wb_en.active.iter_rows(values_only=True) for c in row if c is not None]
    assert 'Receipt' in vals_en
    assert 'Return' in vals_en
    assert 'Match' in vals_en
    assert 'Unknown' in vals_en
    assert 'Unknown / unmeasured' in vals_en
    assert any(c == 0 or c == 0.0 for row in wb_en.active.iter_rows(values_only=True) for c in row)

    wb_fa = load_workbook(BytesIO(ShirazFile4ExcelBuilder(report, language='fa').build()[0]))
    vals_fa = [str(c) for row in wb_fa.active.iter_rows(values_only=True) for c in row if c is not None]
    assert 'رسید' in vals_fa
    assert 'برگشت به انبار' in vals_fa
    assert 'مطابق' in vals_fa
    assert 'نامشخص' in vals_fa
    assert 'نامشخص / اندازه‌گیری‌نشده' in vals_fa

    # PDF EN & FA render cleanly
    pdf_en, _ = generate_daily_report_pdf(report, language='en')
    pdf_fa, _ = generate_daily_report_pdf(report, language='fa')
    assert pdf_en.startswith(b'%PDF')
    assert pdf_fa.startswith(b'%PDF')


@pytest.mark.django_db
def test_phase11_t092_repeated_operation_ids_in_single_batch(project, settings):
    settings.V2_OFFLINE_SYNC_ENABLED = True
    editor, client = _make_actor('p11-t92', project=project, permissions=['view_reports', 'edit_reports'])
    unit = make_sub_report(
        project, editor, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
        status=SubReportStatus.DRAFT, report_date=DAY,
    )
    op_id = str(uuid.uuid4())
    client_row_id = str(uuid.uuid4())
    op_a = {
        'operation_id': op_id,
        'scope': {'kind': 'unit', 'report_id': str(unit.id), 'unit': 'buildings', 'report_date': DAY.isoformat()},
        'action': 'create',
        'target': {'kind': 'material', 'client_id': client_row_id},
        'payload': {'transaction_type': 'waste', 'material_description': 'Offcuts', 'quantity': '3.0000', 'unit': 'kg'},
    }
    op_conflict = {
        **op_a,
        'payload': {'transaction_type': 'waste', 'material_description': 'Different', 'quantity': '9.0000', 'unit': 'kg'},
    }
    url = f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/'
    res = client.post(
        url,
        {'contract_version': 2, 'operations': [op_a, op_a, op_conflict]},
        format='json',
        HTTP_ACCEPT_LANGUAGE='en',
    )
    assert res.status_code == 200
    assert res.data['synced_ids'] == [op_id]
    assert len(res.data['results']) == 2
    assert res.data['results'][0]['outcome'] == 'success'
    assert res.data['results'][1]['error']['code'] == 'operation_id_reused'
    assert unit.material_entries.count() == 1
    from sub_reports.models import OfflineOperationReceipt

    assert OfflineOperationReceipt.objects.filter(project=project, actor=editor, operation_id=op_id).count() == 1


@pytest.mark.django_db
def test_phase11_t094_no_implicit_shift1_attribution_and_multishift_unknown(project, user):
    from field_reports.models import DailyReportWorkedShift
    from field_reports.services.daily_report_aggregation import rebuild_daily_report_summary
    from field_reports.services.labor_productivity import labor_productivity_report

    editor_user, editor = _make_actor('p11-t94', project=project, permissions=['view_reports', 'edit_reports'])
    sr = make_sub_report(
        project, editor_user, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
        status=SubReportStatus.SUBMITTED, report_date=DAY,
    )
    DisciplineSubReportLabor.objects.create(
        sub_report=sr, labor_category='direct', job_title='Mason', present_count=4, overtime_hours=Decimal('2.00'),
    )
    report = DailyReport.objects.create(project=project, report_date=DAY, created_by=user, is_auto_summary=True)
    # Single worked shift 2 (10h): attribution IS established -> shift_2_count=4, man_hours=42.00
    ws2 = DailyReportWorkedShift.objects.create(report=report, shift_id=2, actual_duration_hours=Decimal('10.00'))
    rebuild_daily_report_summary(project.id, DAY, user=editor_user, report=report)
    labor_row = report.labor_entries.get(job_title='Mason')
    assert (labor_row.shift_1_count, labor_row.shift_2_count, labor_row.shift_3_count) == (0, 4, 0)
    assert labor_row.total_count == 4
    assert labor_row.work_hours == Decimal('42.00')

    # Add shift 1 (8h) -> multi-shift day without per-shift breakdown: attribution is ambiguous -> unknown
    DailyReportWorkedShift.objects.create(report=report, shift_id=1, actual_duration_hours=Decimal('8.00'))
    rebuild_daily_report_summary(project.id, DAY, user=editor_user, report=report)
    labor_row.refresh_from_db()
    assert (labor_row.shift_1_count, labor_row.shift_2_count, labor_row.shift_3_count) == (0, 0, 0)
    assert labor_row.total_count == 4
    assert labor_row.work_hours is None

    detail = editor.get(f'/api/v1/projects/{project.id}/daily-reports/{report.id}/')
    assert detail.status_code == 200
    assert detail.data['labor'][0]['man_hours'] is None
    assert detail.data['labor'][0]['man_hours_unknown'] is True

    # Approve and verify labor_productivity keeps it unknown
    report.status = ReportStatus.APPROVED
    report.is_current = True
    report.save(update_fields=['status', 'is_current'])
    prod = labor_productivity_report(project.id, date_from=DAY, date_to=DAY)
    assert prod['total_labor_hours'] is None


@pytest.mark.django_db
def test_phase11_t095_correction_approve_blocks_stale_unit_sources(project, user):
    from field_reports.services import approve_report, submit_report
    from field_reports.services.daily_report_aggregation import rebuild_daily_report_summary
    from field_reports.tests.daily_report_summary_helpers import add_activity

    editor_user, editor = _make_actor('p11-t95-ed', project=project, permissions=['view_reports', 'edit_reports'])
    approver, approver_client = _make_actor('p11-t95-ap', project=project, permissions=['view_reports', 'approve_reports'])
    sr = make_sub_report(
        project, editor_user, unit=SpecialtyUnit.BUILDINGS, discipline=Discipline.CIVIL,
        status=SubReportStatus.SUBMITTED, report_date=DAY,
    )
    act = add_activity(sr, description='Initial slab')
    act.quantity = Decimal('10.0000')
    act.save(update_fields=['quantity'])
    v1 = DailyReport.objects.create(project=project, report_date=DAY, created_by=editor_user, is_auto_summary=True)
    rebuild_daily_report_summary(project.id, DAY, user=editor_user, report=v1)
    submit_report(v1, editor_user)
    approve_report(v1, approver)

    open_res = editor.post(
        f'/api/v1/projects/{project.id}/daily-reports/{v1.id}/correction-requests/',
        {'reason': 'Update slab quantity'},
        format='json',
    )
    assert open_res.status_code in (200, 201)
    v2_id = open_res.data['result_report_id']
    v2 = DailyReport.objects.get(pk=v2_id)
    assert editor.post(f'/api/v1/projects/{project.id}/daily-reports/{v2.id}/submit/', {}, format='json').status_code == 200

    # Upstream unit source is edited during review
    act.quantity = Decimal('20.0000')
    act.save(update_fields=['quantity'])

    stale_approve = approver_client.post(
        f'/api/v1/projects/{project.id}/daily-reports/{v2.id}/approve/',
        {},
        format='json',
        HTTP_ACCEPT_LANGUAGE='en',
    )
    assert stale_approve.status_code == 400
    assert stale_approve.data.get('code') == 'correction_sources_stale' or stale_approve.data.get('error', {}).get('code') == 'correction_sources_stale'
    v1.refresh_from_db()
    assert v1.status == ReportStatus.APPROVED

    # Reject -> rebuild -> re-submit -> approve succeeds once
    assert approver_client.post(
        f'/api/v1/projects/{project.id}/daily-reports/{v2.id}/reject/',
        {'reason': 'Unit sources changed; please rebuild.'},
        format='json',
    ).status_code == 200
    assert editor.post(f'/api/v1/projects/{project.id}/daily-reports/{v2.id}/rebuild/', {}, format='json').status_code == 200
    assert editor.post(f'/api/v1/projects/{project.id}/daily-reports/{v2.id}/submit/', {}, format='json').status_code == 200
    assert approver_client.post(f'/api/v1/projects/{project.id}/daily-reports/{v2.id}/approve/', {}, format='json').status_code == 200
    v2.refresh_from_db()
    assert v2.status == ReportStatus.APPROVED
    assert v2.activities.get().quantity == Decimal('20.0000')


@pytest.mark.django_db
def test_phase12_scopes_stored_material_evidence_and_preserves_archived_document(project, user):
    from projects.models import Project

    _, client = _make_actor('p12-material-reader', project=project, permissions=['view_reports'])
    other = Project.objects.create(project_code='P12-OTHER', project_name='Other synthetic project')
    report = DailyReport.objects.create(
        project=project, report_date=DAY, status=ReportStatus.APPROVED, created_by=user,
    )
    foreign_source = make_sub_report(
        other, user, unit=SpecialtyUnit.WAREHOUSE, report_date=DAY,
    )
    for owner, reference in ((project, 'Archived P12'), (other, 'Other P12')):
        material = Material.objects.create(project=owner, material_code=reference, unit=_kg_unit())
        document = InventoryTransaction.objects.create(
            project=owner, material=material, tx_type=TransactionType.IN,
            tx_date=DAY, quantity=12, document_ref=reference, created_by=user,
        )
        row = DailyReportMaterial.objects.create(
            report=report, material_description=reference, transaction_type='receipt', quantity=12,
            unit='kg', warehouse_document_reference=reference, is_derived=True, receipt_resolved=True,
            reconciliation_status='match', reconciliation_document_id=str(document.pk),
            reconciliation_document_quantity=Decimal('12.0000'), reconciliation_document_unit='kg',
        )
        if owner == project:
            document.soft_delete(user=user)
            archived_id = str(row.pk)
            archived_document_id = str(document.pk)
        else:
            unscoped_id = str(row.pk)
            DailyReportDerivedSource.objects.create(
                daily_report=report, derived_kind='material', derived_row_id=unscoped_id,
                source_report=foreign_source, source_report_id_snapshot=foreign_source.pk,
                source_report_version=1, source_unit=SpecialtyUnit.WAREHOUSE,
                source_row_kind='material', source_row_id='legacy-unscoped',
            )

    base = f'/api/v1/projects/{project.pk}/daily-reports/{report.pk}/'
    with CaptureQueriesContext(connection) as capture:
        detail = client.get(base)
        reconciliation = client.get(f'{base}materials-reconciliation/')
    assert detail.status_code == reconciliation.status_code == 200
    assert not [q['sql'] for q in capture if q['sql'].lstrip().upper().startswith(('INSERT', 'UPDATE', 'DELETE'))]
    rows = {r['id']: r for r in detail.data['materials']}
    items = {r['material_entry_id']: r for r in reconciliation.data['items']}
    assert rows[archived_id]['receipt_resolved'] is True
    assert rows[archived_id]['reconciliation_document_id'] == archived_document_id
    assert items[archived_id]['snapshot_document_id'] == archived_document_id
    assert items[archived_id]['snapshot_document_qty'] == '12.0000'
    assert items[archived_id]['snapshot_status'] == 'match'
    assert items[archived_id]['drift_detected'] is True
    assert rows[unscoped_id]['receipt_resolved'] is False
    assert rows[unscoped_id]['reconciliation_status'] == 'insufficient_data'
    assert rows[unscoped_id]['reconciliation_document_id'] is None
    assert rows[unscoped_id]['provenance'] == []
    assert items[unscoped_id]['snapshot_status'] == 'insufficient_data'
    assert items[unscoped_id]['snapshot_document_id'] is None
    assert items[unscoped_id]['snapshot_document_qty'] is None
    assert items[unscoped_id]['snapshot_document_unit'] is None

    workbook = load_workbook(BytesIO(ShirazFile4ExcelBuilder(report, language='en').build()[0]))
    export_statuses = {
        row[1]: row[8] for row in workbook.active.iter_rows(values_only=True)
        if row[1] in {'Archived P12', 'Other P12'}
    }
    assert export_statuses == {'Archived P12': 'Match', 'Other P12': 'Insufficient data'}


@pytest.mark.django_db
def test_phase12_legacy_correction_requires_verified_source_baseline(project, user):
    from field_reports.services.correction_service import official_approved_reports

    editor, editor_client = _make_actor(
        'p12-legacy-editor', project=project, permissions=['view_reports', 'edit_reports'],
    )
    _, approver_client = _make_actor(
        'p12-legacy-approver', project=project, permissions=['view_reports', 'approve_reports'],
    )
    from field_reports.tests.daily_report_summary_helpers import add_activity

    unit = make_sub_report(project, editor, status=SubReportStatus.SUBMITTED, report_date=DAY)
    add_activity(unit, description='Original measured work')
    predecessor = DailyReport.objects.create(
        project=project, report_date=DAY, created_by=editor, is_auto_summary=True,
    )
    predecessor = rebuild_daily_report_summary(project.pk, DAY, user=editor, report=predecessor)
    predecessor.status = ReportStatus.APPROVED
    predecessor.aggregation_input_fingerprints = {}
    predecessor.save(update_fields=['status', 'aggregation_input_fingerprints'])
    correction = open_correction(source_report=predecessor, user=editor, reason='Legacy baseline regression')
    successor = correction.result_report
    base = f'/api/v1/projects/{project.pk}/daily-reports/{successor.pk}/'
    assert editor_client.post(f'{base}submit/').status_code == 200
    rejected = approver_client.post(f'{base}approve/', HTTP_ACCEPT_LANGUAGE='en')
    assert rejected.status_code == 400
    assert rejected.data['error']['code'] == 'correction_sources_stale'
    assert 'rebuild' in rejected.data['error']['message']
    assert list(official_approved_reports(project.pk).values_list('pk', flat=True)) == [predecessor.pk]
    assert approver_client.post(f'{base}reject/', {'reason': 'Rebuild legacy snapshot'}).status_code == 200
    assert editor_client.post(f'{base}rebuild/').status_code == 200
    assert editor_client.post(f'{base}submit/').status_code == 200
    assert approver_client.post(f'{base}approve/').status_code == 200
    assert approver_client.post(f'{base}approve/').status_code == 400
    assert list(official_approved_reports(project.pk).values_list('pk', flat=True)) == [successor.pk]


@pytest.mark.django_db
@pytest.mark.parametrize('flow', ['refresh', 'rebuild', 'publication'])
def test_phase12_warehouse_digest_and_receipt_answer_share_source_read(project, user, monkeypatch, flow):
    from field_reports.services import approve_report, material_reconciliation, submit_report
    from field_reports.services.daily_report_aggregation import warehouse_fingerprint

    material = Material.objects.create(project=project, material_code='P12-DIGEST', unit=_kg_unit())
    reference = 'P12-DIGEST'
    document = InventoryTransaction.objects.create(
        project=project, material=material, tx_date=DAY, tx_type=TransactionType.IN,
        document_ref=reference, quantity=10, created_by=user,
    )
    unit = make_sub_report(project, user, unit=SpecialtyUnit.WAREHOUSE, report_date=DAY)
    unit.status = SubReportStatus.SUBMITTED
    unit.save(update_fields=['status'])
    DisciplineSubReportMaterial.objects.create(
        sub_report=unit, material_ref=material, material_description='P12 sand', quantity=10,
        unit='kg', transaction_type='receipt', warehouse_document_reference=reference,
    )
    report = DailyReport.objects.create(project=project, report_date=DAY, created_by=user, is_auto_summary=True)
    rebuild_daily_report_summary(project.pk, DAY, user=user, report=report)
    report.refresh_from_db()
    if flow == 'publication':
        submit_report(report, user)
        approve_report(report, user)
        report = open_correction(
            source_report=report, user=user, reason='Warehouse digest regression',
        ).result_report
        submit_report(report, user)

    # Move the live document away from the original build to force evaluation,
    # then simulate another warehouse writer immediately after the source read.
    InventoryTransaction.objects.filter(pk=document.pk).update(quantity=11)
    expected_digest = warehouse_fingerprint(project.pk, {reference})
    loader = material_reconciliation.load_warehouse_document_snapshot

    def change_after_read(project_id, references):
        snapshot = loader(project_id, references)
        InventoryTransaction.objects.filter(pk=document.pk).update(quantity=10)
        return snapshot

    with monkeypatch.context() as patch:
        patch.setattr(material_reconciliation, 'load_warehouse_document_snapshot', change_after_read)
        if flow == 'refresh':
            reconcile_report_materials(report, persist=True)
        elif flow == 'rebuild':
            rebuild_daily_report_summary(project.pk, DAY, user=user, report=report)
        else:
            approve_report(report, user)

    report.refresh_from_db()
    receipt = report.material_entries.get()
    assert report.aggregation_input_fingerprints['warehouse'] == expected_digest
    assert receipt.reconciliation_status == 'mismatch'
    assert receipt.reconciliation_document_quantity == Decimal('11.0000')
    assert receipt.receipt_resolved is False
    assert warehouse_fingerprint(project.pk, {reference}) != expected_digest
    live = reconcile_report_materials(report, persist=False)
    assert live['has_drift'] is True
    assert live['items'][0]['status'] == 'match'


@pytest.mark.django_db
def test_phase12_editable_grouped_receipts_follow_live_evidence(project, user):
    material = Material.objects.create(project=project, material_code='P12-GROUP', unit=_kg_unit())
    document = InventoryTransaction.objects.create(
        project=project, material=material, tx_type=TransactionType.IN, quantity=10, tx_date=DAY,
        document_ref='P12-GROUP', created_by=user,
    )
    report = DailyReport.objects.create(project=project, report_date=DAY, created_by=user, is_auto_summary=True)
    for movement, quantity in (('receipt', 10), ('issue', 3)):
        DailyReportMaterial.objects.create(
            report=report, material_ref=material, material_description='Sand', quantity=quantity, unit='kg',
            transaction_type=movement, warehouse_document_reference=document.document_ref if movement == 'receipt' else '',
        )
    reconcile_report_materials(report, persist=True)
    document.soft_delete(user=user)
    live = reconcile_report_materials(report, persist=False)
    assert live['grouped_summary'][0]['total_received'] == 0
    assert live['grouped_summary'][0]['net_quantity'] == -3
    assert report.material_entries.get(transaction_type='receipt').receipt_resolved is True
    assert reconcile_report_materials(report, persist=True)['grouped_summary'] == live['grouped_summary']
    assert report.material_entries.get(transaction_type='receipt').receipt_resolved is False


@pytest.mark.django_db
def test_review_offline_edit_cannot_replace_the_canonical_create_receipt(project, settings):
    from sub_reports.models import OfflineOperationReceipt

    settings.V2_OFFLINE_SYNC_ENABLED = True
    editor, client = _make_actor(
        'a803-review-editor', project=project, permissions=['view_reports', 'edit_reports'],
    )
    report = make_sub_report(project, editor, unit=SpecialtyUnit.WAREHOUSE, report_date=DAY)
    client_row = str(uuid.uuid4())
    endpoint = f'/api/v1/projects/{project.pk}/daily-reports/sync-operations/v2/'
    online_endpoint = f'/api/v1/projects/{project.pk}/units/warehouse/daily-reports/{report.pk}/materials/'

    def send(operation):
        response = client.post(endpoint, {'contract_version': 2, 'operations': [operation]}, format='json')
        assert response.status_code == 200
        return response.data['results'][0]

    create = {
        'operation_id': str(uuid.uuid4()),
        'scope': {'kind': 'unit', 'report_id': str(report.pk), 'unit': 'warehouse', 'report_date': DAY.isoformat()},
        'action': 'create',
        'target': {'kind': 'material', 'client_id': client_row},
        'payload': {'transaction_type': 'waste', 'material_description': 'Original reading', 'quantity': '3.0000', 'unit': 'kg'},
    }
    created = send(create)
    assert created['outcome'] == 'success'
    edited = send({
        **create, 'operation_id': str(uuid.uuid4()), 'action': 'update',
        'target': {**create['target'], 'server_id': created['target']['server_id']},
        'base_revision': created['target']['revision'],
        'payload': {'quantity': '4.0000'},
    })
    assert edited['outcome'] == 'success', edited
    conflicting_payload = {**create['payload'], 'quantity': '8.0000'}
    conflicting_create = send({
        **create, 'operation_id': str(uuid.uuid4()), 'payload': conflicting_payload,
    })
    assert conflicting_create['error']['code'] == 'operation_id_reused', conflicting_create
    online_conflict = client.post(
        online_endpoint, {**conflicting_payload, 'client_row_id': client_row}, format='json',
        HTTP_IDEMPOTENCY_KEY=str(uuid.uuid4()),
    )
    assert online_conflict.status_code == 409, online_conflict.data
    assert online_conflict.data['error']['code'] == 'operation_id_reused'

    retry = {**create, 'operation_id': str(uuid.uuid4())}
    assert send(retry)['target']['server_id'] == created['target']['server_id']
    receipt = OfflineOperationReceipt.objects.get(operation_id=create['operation_id'], project=project)
    assert f"{editor.pk}:{retry['operation_id']}:offline" in receipt.result['operation_aliases']
    assert OfflineOperationReceipt.objects.filter(project=project, outcome='success').count() == 2
    assert report.material_entries.get().quantity == 4


@pytest.mark.django_db
def test_review_first_approval_refreshes_receipt_evidence(project, monkeypatch):
    from field_reports.services.daily_report_aggregation import warehouse_fingerprint
    from field_reports.tests.daily_report_summary_helpers import add_activity

    monkeypatch.setattr('field_reports.services._publish_approved', lambda report: None)
    editor, editor_client = _make_actor(
        'a803-review-creator', project=project, permissions=['view_reports', 'edit_reports'],
    )
    _, approver_client = _make_actor(
        'a803-review-approver', project=project, permissions=['view_reports', 'approve_reports'],
    )
    warehouse = make_sub_report(
        project, editor, unit=SpecialtyUnit.WAREHOUSE, report_date=DAY, status=SubReportStatus.SUBMITTED,
    )
    add_activity(warehouse, description='Synthetic reported work')
    material = Material.objects.create(project=project, material_code='A803-REVIEW-CEMENT', unit=_kg_unit())
    reference = 'A803-REVIEW-RECEIPT'
    document = InventoryTransaction.objects.create(
        project=project, material=material, tx_type=TransactionType.IN,
        tx_date=DAY, quantity=10, document_ref=reference, created_by=editor,
    )
    DisciplineSubReportMaterial.objects.create(
        sub_report=warehouse, material_ref=material, transaction_type='receipt',
        material_description='Synthetic cement receipt', quantity=10, unit='kg', warehouse_document_reference=reference,
    )
    report = DailyReport.objects.create(project=project, report_date=DAY, created_by=editor, is_auto_summary=True)
    rebuild_daily_report_summary(project.pk, DAY, user=editor, report=report)
    assert report.material_entries.get().receipt_resolved is True
    document.quantity = Decimal('12.0000')
    document.save(update_fields=['quantity'])
    base = f'/api/v1/projects/{project.pk}/daily-reports/{report.pk}/'
    draft_reconciliation = editor_client.get(f'{base}materials-reconciliation/')
    assert draft_reconciliation.data['items'][0]['status'] == 'mismatch'
    assert editor_client.post(f'{base}submit/').status_code == 200
    approved = approver_client.post(f'{base}approve/')
    assert approved.status_code == 200, approved.data
    assert approved.data['materials_summary']['main_table'] == []
    receipt = report.material_entries.get()
    assert receipt.reconciliation_status == 'mismatch'
    assert receipt.reconciliation_document_quantity == Decimal('12.0000')
    report.refresh_from_db()
    assert report.aggregation_input_fingerprints['warehouse'] == warehouse_fingerprint(project.pk, {reference})
    document.quantity = Decimal('10.0000')
    document.save(update_fields=['quantity'])
    live = editor_client.get(f'{base}materials-reconciliation/').data['items'][0]
    assert (live['snapshot_status'], live['status'], live['drift_detected']) == ('mismatch', 'match', True)
