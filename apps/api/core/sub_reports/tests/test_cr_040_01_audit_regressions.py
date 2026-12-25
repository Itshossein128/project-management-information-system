"""Permanent audit regression tests for CR-040-01 (Spec 040).

Covers:
- R1: Preserving supervisor technical approval quantity basis in IPC after ActivityQuantityChange,
      new approvals using their own basis, and flagging legacy logs without auditable basis.
- R2: Preventing double-billing of previously finalized IPC quantities (with or without prior
      TechnicalApprovalLog), while keeping new billing strictly dependent on explicit approval.
- R3: Strict unified 100% ceiling comparison across unit-report approval, consolidated DailyReport
      approval, direct daily-report activity entry, manual progress, convertible units, and
      approved ActivityQuantityChange (95 + 5 OK; 95 + 5.005 and 95 + 10 -> 400 progress_exceeds_100).
- R4: Scoping historical recalculate_activity_progress to report_date <= report.report_date for
      both quantity_based and weighted_milestones, preserving history and supervisor approvals.
- Scope: Comparative test ensuring Workflow A2 applies strictly to `buildings` and does NOT
      relax synchronous measurement validation for other specialty units (`electrical`, `mechanical`).
"""
from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from rest_framework.test import APIClient

from common.reporting_units import SpecialtyUnit
from contracts.models import Contract, ContractItem, ContractType, IPC, IPCItem, IPCStatus
from contracts.services.ipc_service import auto_populate_ipc
from field_reports.models import ActivityRowShift, DailyReport, DailyReportActivity, ReportStatus
from field_reports.tasks import recalculate_activity_progress
from master_data.models import (
    Permission,
    ProjectMember,
    ProjectMemberPermissionOverride,
    ProjectMemberRole,
    Role,
    RolePermission,
    Unit,
)
from permissions.constants import DEFAULT_ROLE_PERMISSIONS, PERMISSIONS
from projects.models import Activity, WBS
from schedule.models import ActivityProgress, TechnicalApprovalLog
from schedule.services.measurement_service import (
    approve_definition,
    approve_quantity_change,
    create_quantity_change,
    get_or_create_definition,
    technical_approve_progress,
    update_draft,
)
from sub_reports.models import DisciplineSubReportActivity, SubReportStatus

User = get_user_model()


@pytest.fixture(autouse=True)
def _eager_and_v2(settings):
    settings.CELERY_TASK_ALWAYS_EAGER = True
    settings.V2_OFFLINE_SYNC_ENABLED = True


def _ensure_role(role_name: str) -> Role:
    role, _ = Role.objects.get_or_create(role_name=role_name, project=None)
    for codename, label in PERMISSIONS.items():
        Permission.objects.get_or_create(codename=codename, defaults={'label': label})
    expected = set(DEFAULT_ROLE_PERMISSIONS[role_name])
    existing = set(RolePermission.objects.filter(role=role).values_list('permission_codename', flat=True))
    for missing in expected - existing:
        RolePermission.objects.get_or_create(role=role, permission_codename=missing)
    return role


def _member_client(project, *, username: str, mobile: str, role_name: str, overrides: dict[str, bool] | None = None):
    user = User.objects.create_user(
        username=username,
        mobile=mobile,
        full_name=username,
        password='testpass123',
    )
    role = _ensure_role(role_name)
    member = ProjectMember.objects.create(project=project, user=user, status='active')
    ProjectMemberRole.objects.create(member=member, role=role)
    for codename, granted in (overrides or {}).items():
        Permission.objects.get_or_create(codename=codename, defaults={'label': PERMISSIONS.get(codename, codename)})
        ProjectMemberPermissionOverride.objects.update_or_create(
            member=member,
            permission_codename=codename,
            defaults={'is_granted': granted},
        )
    client = APIClient()
    client.force_authenticate(user=user)
    return user, member, client


def _make_activity(project, user, *, code: str, name: str, total_quantity: Decimal | None = None, unit: Unit | None = None):
    root = WBS.objects.filter(project=project).first() or WBS.add_root(
        project=project, wbs_code='1', wbs_name='فونداسیون',
    )
    return Activity.objects.create(
        project=project,
        wbs=root,
        activity_code=code,
        activity_name=name,
        status='in_progress',
        total_quantity=total_quantity,
        unit=unit,
        weight=Decimal('1.0'),
        created_by=user,
    )


def _open_unit_report(client, project, unit: str, report_date: str) -> str:
    resp = client.post(
        f'/api/v1/projects/{project.id}/units/{unit}/daily-reports/open/',
        {'report_date': report_date},
        format='json',
    )
    assert resp.status_code in (200, 201), resp.data
    return resp.data['id']


def _make_contract_and_item(project, user, activity, unit):
    contract = Contract.objects.create(
        project=project,
        contract_number=f'CNT-{activity.activity_code}',
        counterparty='پیمانکار ابنیه',
        contract_type=ContractType.SUBCONTRACT,
        original_amount=Decimal('2000000'),
        adjusted_amount=Decimal('2000000'),
        created_by=user,
        updated_by=user,
    )
    item = ContractItem.objects.create(
        contract=contract,
        boq_code=f'BOQ-{activity.activity_code}',
        description=activity.activity_name,
        unit=unit,
        quantity=Decimal('100'),
        unit_price=Decimal('10000'),
        activity=activity,
        created_by=user,
        updated_by=user,
    )
    return contract, item


@pytest.mark.django_db
class TestCR04001AuditRegressions:
    # ------------------------------------------------------------------ R1
    def test_r1_ipc_preserves_supervisor_approval_quantity_basis_after_ceiling_change(self, project):
        sup_user, _, _ = _member_client(
            project,
            username='sup_r1',
            mobile='+989121001001',
            role_name='site_supervisor',
            overrides={'approve_reports': True},
        )
        tech_user, _, _ = _member_client(
            project,
            username='tech_r1',
            mobile='+989121001002',
            role_name='technical_office',
        )
        unit_ea = Unit.objects.create(unit_name='عدد', unit_symbol='عدد')
        act = _make_activity(
            project, sup_user, code='R1-01', name='کاشت میلگرد فونداسیون',
            total_quantity=Decimal('100'), unit=unit_ea,
        )
        defn = get_or_create_definition(act, tech_user)
        update_draft(defn, {'method': 'quantity_based', 'total_quantity': 100, 'unit_id': str(unit_ea.id)}, tech_user)
        version = approve_definition(defn, tech_user)

        contract, item = _make_contract_and_item(project, sup_user, act, unit_ea)

        # Record 40% actual progress on basis 100 and obtain explicit supervisor technical approval (40 units)
        ActivityProgress.objects.create(
            activity=act,
            report_date=date(2026, 5, 10),
            actual_progress=Decimal('0.400'),
            cumulative_quantity=Decimal('40'),
            measurement_version=version,
            source=ActivityProgress.ProgressSource.DAILY_REPORT,
            updated_by=sup_user,
        )
        technical_approve_progress(
            act,
            sup_user,
            report_date=date(2026, 5, 10),
            data={'approved_progress_pct': 40, 'basis': 'survey_log'},
        )

        ipc = IPC.objects.create(
            project=project,
            contract=contract,
            ipc_number=1,
            period_start=date(2026, 5, 1),
            period_end=date(2026, 5, 31),
            status=IPCStatus.DRAFT,
            created_by=sup_user,
            updated_by=sup_user,
        )
        auto_populate_ipc(ipc.id)
        ipc_item = ipc.items.get(contract_item=item)
        assert float(ipc_item.qty_current) == pytest.approx(40.0)

        # Approve ActivityQuantityChange raising ceiling from 100 -> 200
        change = create_quantity_change(act, {'new_total': 200, 'reason': 'توسعه فونداسیون'}, sup_user)
        approve_quantity_change(change, sup_user)

        # Recalculating draft IPC with the SAME prior approval MUST keep 40 units (NOT inflate to 80!)
        auto_populate_ipc(ipc.id)
        ipc_item.refresh_from_db()
        assert float(ipc_item.qty_current) == pytest.approx(40.0)
        assert float(ipc_item.qty_cumulative) == pytest.approx(40.0)
        assert float(ipc_item.amount_current) == pytest.approx(400000.0)

        # Now finalize IPC #1 at 40 units, and record a NEW approval under the new ceiling (200):
        # 50% of 200 = 100 cumulative approved units -> Period 2 IPC #2 must bill 100 - 40 = 60 units!
        ipc.status = IPCStatus.APPROVED
        ipc.save(update_fields=['status'])

        ActivityProgress.objects.create(
            activity=act,
            report_date=date(2026, 6, 10),
            actual_progress=Decimal('0.500'),
            cumulative_quantity=Decimal('100'),
            measurement_version=version,
            source=ActivityProgress.ProgressSource.DAILY_REPORT,
            updated_by=sup_user,
        )
        technical_approve_progress(
            act,
            sup_user,
            report_date=date(2026, 6, 10),
            data={'approved_progress_pct': 50, 'basis': 'survey_log'},
        )
        ipc2 = IPC.objects.create(
            project=project,
            contract=contract,
            ipc_number=2,
            period_start=date(2026, 6, 1),
            period_end=date(2026, 6, 30),
            status=IPCStatus.DRAFT,
            created_by=sup_user,
            updated_by=sup_user,
        )
        auto_populate_ipc(ipc2.id)
        ipc2_item = ipc2.items.get(contract_item=item)
        assert float(ipc2_item.qty_previous) == pytest.approx(40.0)
        assert float(ipc2_item.qty_current) == pytest.approx(60.0)
        assert float(ipc2_item.qty_cumulative) == pytest.approx(100.0)

    def test_r1_legacy_approval_without_auditable_basis_is_flagged_not_guessed(self, project):
        sup_user, _, _ = _member_client(
            project,
            username='sup_r1_legacy',
            mobile='+989121001003',
            role_name='site_supervisor',
            overrides={'approve_reports': True},
        )
        unit_ea = Unit.objects.create(unit_name='عدد', unit_symbol='عدد')
        act = _make_activity(
            project, sup_user, code='R1-LEG', name='کاشت میلگرد قدیمی',
            total_quantity=Decimal('200'), unit=unit_ea,
        )
        contract, item = _make_contract_and_item(project, sup_user, act, unit_ea)

        # Legacy ActivityProgress + TechnicalApprovalLog with NO measurement_version, NO basis_total_quantity,
        # NO approved_quantity, and NO evidence_refs basis -> cannot prove basis; must NOT guess 40% * 200 = 80!
        prog = ActivityProgress.objects.create(
            activity=act,
            report_date=date(2026, 5, 10),
            actual_progress=Decimal('0.400'),
            approved_progress=Decimal('0.400'),
            measurement_version=None,
            source=ActivityProgress.ProgressSource.MANUAL,
            updated_by=sup_user,
        )
        TechnicalApprovalLog.objects.create(
            activity=act,
            progress=prog,
            approved_by=sup_user,
            approved_progress=Decimal('0.400'),
            basis='survey_log',
            evidence_refs={},
        )
        ipc = IPC.objects.create(
            project=project,
            contract=contract,
            ipc_number=1,
            period_start=date(2026, 5, 1),
            period_end=date(2026, 5, 31),
            status=IPCStatus.DRAFT,
            created_by=sup_user,
            updated_by=sup_user,
        )
        auto_populate_ipc(ipc.id)
        ipc_item = ipc.items.get(contract_item=item)
        assert float(ipc_item.qty_current) == 0.0
        assert ipc_item.audit_warning_code == 'approval_basis_unverified'

        # A reprocessed progress record can link to a method created after the
        # supervisor signed. That later version is not evidence for the old log.
        definition = get_or_create_definition(act, sup_user)
        update_draft(
            definition,
            {'method': 'quantity_based', 'total_quantity': 200, 'unit_id': str(unit_ea.id)},
            sup_user,
        )
        approve_definition(definition, sup_user)
        definition.refresh_from_db()
        prog.measurement_version_id = definition.current_version_id
        prog.save(update_fields=['measurement_version'])

        auto_populate_ipc(ipc.id)
        ipc_item.refresh_from_db()
        assert ipc_item.qty_current == Decimal('0')
        assert ipc_item.audit_warning_code == 'approval_basis_unverified'

    # ------------------------------------------------------------------ R2
    def test_r2_ipc_does_not_double_bill_finalized_prior_ipc_without_log(self, project):
        sup_user, _, _ = _member_client(
            project,
            username='sup_r2',
            mobile='+989121002001',
            role_name='site_supervisor',
            overrides={'approve_reports': True},
        )
        tech_user, _, _ = _member_client(
            project,
            username='tech_r2',
            mobile='+989121002002',
            role_name='technical_office',
        )
        unit_ea = Unit.objects.create(unit_name='عدد', unit_symbol='عدد')
        act = _make_activity(
            project, sup_user, code='R2-01', name='کاشت میلگرد فونداسیون',
            total_quantity=Decimal('100'), unit=unit_ea,
        )
        defn = get_or_create_definition(act, tech_user)
        update_draft(defn, {'method': 'quantity_based', 'total_quantity': 100, 'unit_id': str(unit_ea.id)}, tech_user)
        version = approve_definition(defn, tech_user)
        contract, item = _make_contract_and_item(project, sup_user, act, unit_ea)

        # Finalized IPC #1 billed 30 units with NO TechnicalApprovalLog
        ipc1 = IPC.objects.create(
            project=project,
            contract=contract,
            ipc_number=1,
            period_start=date(2026, 4, 1),
            period_end=date(2026, 4, 30),
            status=IPCStatus.APPROVED,
            gross_amount=Decimal('300000'),
            created_by=sup_user,
            updated_by=sup_user,
        )
        IPCItem.objects.create(
            ipc=ipc1,
            contract_item=item,
            description=item.description,
            unit='عدد',
            unit_price=Decimal('10000'),
            qty_previous=Decimal('0'),
            qty_current=Decimal('30'),
            qty_cumulative=Decimal('30'),
            amount_current=Decimal('300000'),
            amount_cumulative=Decimal('300000'),
            created_by=sup_user,
            updated_by=sup_user,
        )

        # Draft IPC #2 BEFORE any supervisor approval in Period 2 -> qty_current MUST stay 0, qty_cumulative = 30
        ipc2 = IPC.objects.create(
            project=project,
            contract=contract,
            ipc_number=2,
            period_start=date(2026, 5, 1),
            period_end=date(2026, 5, 31),
            status=IPCStatus.DRAFT,
            created_by=sup_user,
            updated_by=sup_user,
        )
        ActivityProgress.objects.create(
            activity=act,
            report_date=date(2026, 5, 15),
            actual_progress=Decimal('0.400'),
            cumulative_quantity=Decimal('40'),
            measurement_version=version,
            source=ActivityProgress.ProgressSource.DAILY_REPORT,
            updated_by=sup_user,
        )
        auto_populate_ipc(ipc2.id)
        ipc2_item = ipc2.items.get(contract_item=item)
        assert float(ipc2_item.qty_previous) == pytest.approx(30.0)
        assert float(ipc2_item.qty_current) == pytest.approx(0.0)
        assert float(ipc2_item.qty_cumulative) == pytest.approx(30.0)

        # Supervisor explicitly approves cumulative 40 units (40% of 100)
        technical_approve_progress(
            act,
            sup_user,
            report_date=date(2026, 5, 15),
            data={'approved_progress_pct': 40, 'basis': 'survey_log'},
        )
        auto_populate_ipc(ipc2.id)
        ipc2_item.refresh_from_db()
        assert float(ipc2_item.qty_previous) == pytest.approx(30.0)
        assert float(ipc2_item.qty_current) == pytest.approx(10.0)
        assert float(ipc2_item.qty_cumulative) == pytest.approx(40.0)

        # Re-running auto_populate_ipc gives identical result and finalized IPC #1 is preserved
        auto_populate_ipc(ipc2.id)
        ipc2_item.refresh_from_db()
        assert float(ipc2_item.qty_current) == pytest.approx(10.0)
        assert float(ipc2_item.qty_cumulative) == pytest.approx(40.0)
        assert float(ipc1.items.get(contract_item=item).qty_current) == pytest.approx(30.0)

        # Even if Period 1 ALSO had a TechnicalApprovalLog of 30 units, the 30 units are deducted ONLY ONCE!
        prog_p1 = ActivityProgress.objects.create(
            activity=act,
            report_date=date(2026, 4, 20),
            actual_progress=Decimal('0.300'),
            cumulative_quantity=Decimal('30'),
            measurement_version=version,
            source=ActivityProgress.ProgressSource.DAILY_REPORT,
            updated_by=sup_user,
        )
        technical_approve_progress(
            act,
            sup_user,
            report_date=date(2026, 4, 20),
            data={'approved_progress_pct': 30, 'basis': 'survey_log'},
        )
        auto_populate_ipc(ipc2.id)
        ipc2_item.refresh_from_db()
        assert float(ipc2_item.qty_previous) == pytest.approx(30.0)
        assert float(ipc2_item.qty_current) == pytest.approx(10.0)
        assert float(ipc2_item.qty_cumulative) == pytest.approx(40.0)
        assert prog_p1.report_date == date(2026, 4, 20)

    # ------------------------------------------------------------------ R3
    def test_r3_strict_unified_100_ceiling_rejects_95_plus_5_005_and_supports_units_and_change(
        self, project, django_capture_on_commit_callbacks,
    ):
        site_user, _, site_client = _member_client(
            project, username='site_r3', mobile='+989121003001', role_name='site_supervisor',
        )
        approver_user, _, approver_client = _member_client(
            project,
            username='approver_r3',
            mobile='+989121003002',
            role_name='site_supervisor',
            overrides={'approve_reports': True, 'edit_activities': True},
        )
        unit_ton = Unit.objects.create(unit_name='تن', unit_symbol='ton')
        act = _make_activity(
            project, site_user, code='R3-01', name='کاشت میلگرد وزنی',
            total_quantity=Decimal('100'), unit=unit_ton,
        )
        defn = get_or_create_definition(act, approver_user)
        update_draft(defn, {'method': 'quantity_based', 'total_quantity': 100, 'unit_id': str(unit_ton.id)}, approver_user)
        approve_definition(defn, approver_user)

        # Day 1: Approve 95 ton
        r1 = _open_unit_report(site_client, project, SpecialtyUnit.BUILDINGS, '2026-05-10')
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r1}/activities/',
            {'shift': 'shift_1', 'activity_ref': str(act.id), 'quantity': '95', 'unit': 'ton'},
            format='json',
        ).status_code == 201
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r1}/submit/', {}, format='json',
        ).status_code == 200
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r1}/approve/', {}, format='json',
        ).status_code == 200
        dr1 = DailyReport.objects.get(project=project, report_date=date(2026, 5, 10), is_deleted=False)
        site_client.post(f'/api/v1/projects/{project.id}/daily-reports/{dr1.id}/submit/', {}, format='json')
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{dr1.id}/approve/', {}, format='json',
        ).status_code == 200

        # Day 2: 95 + 5.005 = 100.005 > 100 -> MUST be rejected with 400 progress_exceeds_100 in BOTH approval paths!
        r2 = _open_unit_report(site_client, project, SpecialtyUnit.BUILDINGS, '2026-05-11')
        r2_act_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/activities/'
        row_5005 = site_client.post(
            r2_act_url,
            {'shift': 'shift_1', 'activity_ref': str(act.id), 'quantity': '5.005', 'unit': 'ton'},
            format='json',
        )
        assert row_5005.status_code == 201
        row2_id = row_5005.data[0]['id']
        assert row_5005.data[0]['measurement_readiness_status'] == 'exceeds_ceiling'
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/submit/', {}, format='json',
        ).status_code == 200

        unit_reject = approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/approve/', {}, format='json',
        )
        assert unit_reject.status_code == 400, unit_reject.data
        assert unit_reject.data['error']['code'] == 'progress_exceeds_100'

        dr2 = DailyReport.objects.get(project=project, report_date=date(2026, 5, 11), is_deleted=False)
        site_client.post(f'/api/v1/projects/{project.id}/daily-reports/{dr2.id}/submit/', {}, format='json')
        dr_reject = approver_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{dr2.id}/approve/', {}, format='json',
        )
        assert dr_reject.status_code == 400, dr_reject.data
        assert dr_reject.data['error']['code'] == 'progress_exceeds_100'

        # Pre-approval status, user's 5.005 quantity, and absence of Day 2 ActivityProgress are all preserved!
        dr2.refresh_from_db()
        assert dr2.status == ReportStatus.SUBMITTED
        assert DisciplineSubReportActivity.objects.get(pk=row2_id).quantity == Decimal('5.0050')
        assert not ActivityProgress.objects.filter(activity=act, report_date=date(2026, 5, 11)).exists()

        # Direct consolidated daily-report activity POST with 5.005 ALSO rejects with 400 progress_exceeds_100!
        direct_dr = DailyReport.objects.create(
            project=project, report_date=date(2026, 5, 12), created_by=approver_user, updated_by=approver_user,
        )
        direct_reject = approver_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{direct_dr.id}/activities/',
            {'activity_ref': str(act.id), 'activity_description': 'تست سقف', 'shift': 'shift_1', 'quantity': '5.005', 'unit': 'ton'},
            format='json',
        )
        assert direct_reject.status_code == 400
        assert direct_reject.data['error']['code'] == 'progress_exceeds_100'

        # Convertible unit test: 5005 kg (= 5.005 ton) -> rejected; 5000 kg (= 5.0 ton -> 95 + 5 = 100) -> accepted!
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{dr2.id}/reject/',
            {'reason': 'مقدار بیش از سقف ۱۰۰ است و باید اصلاح شود'},
            format='json',
        ).status_code == 200
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/reject/',
            {'rejection_reason': 'اصلاح مقدار بیش از سقف'},
            format='json',
        ).status_code == 200

        # Update to 5005 kg -> still exceeds ceiling!
        assert site_client.patch(
            f'{r2_act_url}{row2_id}/', {'quantity': '5005', 'unit': 'kg'}, format='json',
        ).status_code == 200
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/submit/', {}, format='json',
        ).status_code == 200
        kg_over = approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/approve/', {}, format='json',
        )
        assert kg_over.status_code == 400
        assert kg_over.data['error']['code'] == 'progress_exceeds_100'

        # Fix to 5000 kg (= 5 ton -> 95 + 5 = 100 exact) -> ACCEPTED in BOTH paths!
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/reject/',
            {'rejection_reason': 'اصلاح به ۵۰۰۰ کیلوگرم'},
            format='json',
        ).status_code == 200
        assert site_client.patch(
            f'{r2_act_url}{row2_id}/', {'quantity': '5000', 'unit': 'kg'}, format='json',
        ).status_code == 200
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/submit/', {}, format='json',
        ).status_code == 200
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/approve/', {}, format='json',
        ).status_code == 200
        assert site_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{dr2.id}/submit/', {}, format='json',
        ).status_code == 200
        with django_capture_on_commit_callbacks(execute=True):
            assert approver_client.post(
                f'/api/v1/projects/{project.id}/daily-reports/{dr2.id}/approve/', {}, format='json',
            ).status_code == 200
        prog2 = ActivityProgress.objects.get(activity=act, report_date=date(2026, 5, 11))
        assert float(prog2.cumulative_quantity) == pytest.approx(100.0)
        assert float(prog2.actual_progress) == pytest.approx(1.0)

        # Approved ActivityQuantityChange (100 -> 115) permits Day 3 = 10 ton (100 + 10 = 110 <= 115)
        change = create_quantity_change(act, {'new_total': 115, 'reason': 'تغییر نقشه مصوب'}, approver_user)
        approve_quantity_change(change, approver_user)
        r3 = _open_unit_report(site_client, project, SpecialtyUnit.BUILDINGS, '2026-05-13')
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r3}/activities/',
            {'shift': 'shift_1', 'activity_ref': str(act.id), 'quantity': '10', 'unit': 'ton'},
            format='json',
        ).status_code == 201
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r3}/submit/', {}, format='json',
        ).status_code == 200
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r3}/approve/', {}, format='json',
        ).status_code == 200

    # ------------------------------------------------------------------ R4
    def test_r4_recalculate_historical_report_scoped_to_report_date_quantity_and_milestones(self, project):
        sup_user, _, _ = _member_client(
            project,
            username='sup_r4',
            mobile='+989121004001',
            role_name='site_supervisor',
            overrides={'approve_reports': True},
        )
        unit_ea = Unit.objects.create(unit_name='عدد', unit_symbol='عدد')

        # 1. Quantity-based activity
        act_qty = _make_activity(
            project, sup_user, code='R4-QTY', name='کاشت میلگرد تاریخی',
            total_quantity=Decimal('100'), unit=unit_ea,
        )
        defn_q = get_or_create_definition(act_qty, sup_user)
        update_draft(defn_q, {'method': 'quantity_based', 'total_quantity': 100, 'unit_id': str(unit_ea.id)}, sup_user)
        approve_definition(defn_q, sup_user)

        # 2. Weighted milestones activity
        act_ms = _make_activity(project, sup_user, code='R4-MS', name='فعالیت نقطه‌عطفی')
        defn_m = get_or_create_definition(act_ms, sup_user)
        update_draft(
            defn_m,
            {
                'method': 'weighted_milestones',
                'milestones': [
                    {'name': 'سوراخ‌کاری', 'weight': 0.30},
                    {'name': 'تزریق و کاشت', 'weight': 0.40},
                    {'name': 'تست کشش', 'weight': 0.30},
                ],
            },
            sup_user,
        )
        approve_definition(defn_m, sup_user)

        dr1 = DailyReport.objects.create(
            project=project, report_date=date(2026, 5, 10), status=ReportStatus.APPROVED,
            approved_by=sup_user, created_by=sup_user, updated_by=sup_user,
        )
        DailyReportActivity.objects.create(
            report=dr1, activity_ref=act_qty, activity_description='روز اول',
            shift=ActivityRowShift.SHIFT_1, quantity=Decimal('30'), quantity_measured=True, unit='عدد',
        )
        DailyReportActivity.objects.create(
            report=dr1, activity_ref=act_ms, activity_description='عطف اول',
            shift=ActivityRowShift.SHIFT_1, achieved_milestones=['سوراخ‌کاری'],
        )
        recalculate_activity_progress(str(dr1.id))

        # Supervisor explicitly approves Day 1 at 25%
        technical_approve_progress(
            act_qty, sup_user, report_date=date(2026, 5, 10),
            data={'approved_progress_pct': 25, 'basis': 'survey_log'},
        )

        dr2 = DailyReport.objects.create(
            project=project, report_date=date(2026, 5, 11), status=ReportStatus.APPROVED,
            approved_by=sup_user, created_by=sup_user, updated_by=sup_user,
        )
        DailyReportActivity.objects.create(
            report=dr2, activity_ref=act_qty, activity_description='روز دوم',
            shift=ActivityRowShift.SHIFT_1, quantity=Decimal('20'), quantity_measured=True, unit='عدد',
        )
        DailyReportActivity.objects.create(
            report=dr2, activity_ref=act_ms, activity_description='عطف دوم',
            shift=ActivityRowShift.SHIFT_1, achieved_milestones=['تزریق و کاشت'],
        )
        recalculate_activity_progress(str(dr2.id))

        # Re-run historical recalculation of Day 1 AFTER Day 2 is already approved!
        recalculate_activity_progress(str(dr1.id))
        recalculate_activity_progress(str(dr1.id))

        # Quantity-based assertions: Day 1 stays 30 (30%), Day 2 stays 50 (50%), count == 2, technical approval intact!
        assert ActivityProgress.objects.filter(activity=act_qty).count() == 2
        p1 = ActivityProgress.objects.get(activity=act_qty, report_date=date(2026, 5, 10))
        p2 = ActivityProgress.objects.get(activity=act_qty, report_date=date(2026, 5, 11))
        assert float(p1.cumulative_quantity) == pytest.approx(30.0)
        assert float(p1.actual_progress) == pytest.approx(0.30)
        assert float(p1.approved_progress) == pytest.approx(0.25)
        assert TechnicalApprovalLog.objects.filter(activity=act_qty).count() == 1
        assert float(p2.cumulative_quantity) == pytest.approx(50.0)
        assert float(p2.actual_progress) == pytest.approx(0.50)

        # Weighted milestones assertions: Day 1 stays 30%, Day 2 stays 70%, count == 2!
        assert ActivityProgress.objects.filter(activity=act_ms).count() == 2
        m1 = ActivityProgress.objects.get(activity=act_ms, report_date=date(2026, 5, 10))
        m2 = ActivityProgress.objects.get(activity=act_ms, report_date=date(2026, 5, 11))
        assert float(m1.actual_progress) == pytest.approx(0.30)
        assert float(m2.actual_progress) == pytest.approx(0.70)

    # ------------------------------------------------------------------ Scope A2
    def test_a2_scope_applies_to_execution_units_and_other_units_keep_synchronous_rejection(self, project):
        site_user, _, site_client = _member_client(
            project, username='site_scope', mobile='+989121005001', role_name='site_supervisor',
        )
        act = _make_activity(project, site_user, code='SCP-01', name='فعالیت بدون روش تأییدشده')
        payload = {
            'shift': 'shift_1',
            'activity_ref': str(act.id),
            'activity_description': 'فعالیت بدون روش تأییدشده',
            'quantity': '10',
            'unit': 'عدد',
        }

        # 1. Execution units (ابنیه، تأسیسات برقی، تأسیسات مکانیکی) ALL allow A2 pending capture
        # across section POST, nested PATCH, and offline v2
        for exec_unit in (
            SpecialtyUnit.BUILDINGS,
            SpecialtyUnit.ELECTRICAL,
            SpecialtyUnit.MECHANICAL,
        ):
            r_exec = _open_unit_report(site_client, project, exec_unit, '2026-05-15')
            exec_post = site_client.post(
                f'/api/v1/projects/{project.id}/units/{exec_unit}/daily-reports/{r_exec}/activities/',
                payload,
                format='json',
            )
            assert exec_post.status_code == 201, exec_post.data
            assert exec_post.data[0]['measurement_readiness_status'] == 'pending_measurement_approval'

            exec_patch = site_client.patch(
                f'/api/v1/projects/{project.id}/units/{exec_unit}/daily-reports/{r_exec}/',
                {'activities': [{'row_number': 1, **payload}]},
                format='json',
            )
            assert exec_patch.status_code == 200, exec_patch.data
            assert exec_patch.data['measurement_approval_blockers'][0]['code'] == 'measurement_not_approved'

        # 2. Non-execution units (e.g. machinery) STILL synchronously reject unapproved measurement!
        r_mach = _open_unit_report(site_client, project, SpecialtyUnit.MACHINERY, '2026-05-15')
        mach_post = site_client.post(
            f'/api/v1/projects/{project.id}/units/machinery/daily-reports/{r_mach}/activities/',
            payload,
            format='json',
        )
        assert mach_post.status_code in (400, 422), mach_post.data
        assert mach_post.data['error']['code'] == 'measurement_not_approved'
        assert DisciplineSubReportActivity.objects.filter(sub_report_id=r_mach, is_deleted=False).count() == 0

        # Nested PATCH on machinery ALSO preserves synchronous rejection
        mach_patch = site_client.patch(
            f'/api/v1/projects/{project.id}/units/machinery/daily-reports/{r_mach}/',
            {'activities': [{'row_number': 1, **payload}]},
            format='json',
        )
        assert mach_patch.status_code == 400, mach_patch.data
        assert mach_patch.data['error']['code'] == 'measurement_not_approved'
        assert DisciplineSubReportActivity.objects.filter(sub_report_id=r_mach, is_deleted=False).count() == 0

        # Offline v2 on machinery ALSO preserves synchronous rejection
        mach_sync = site_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/',
            {
                'contract_version': 2,
                'operations': [
                    {
                        'operation_id': str(uuid.uuid4()),
                        'local_report_id': str(uuid.uuid4()),
                        'scope': {
                            'kind': 'unit',
                            'unit': SpecialtyUnit.MACHINERY,
                            'report_date': '2026-05-15',
                            'report_id': r_mach,
                        },
                        'action': 'create',
                        'target': {'kind': 'activity', 'client_id': str(uuid.uuid4())},
                        'base_revision': None,
                        'depends_on': [],
                        'payload': payload,
                    }
                ],
            },
            format='json',
        )
        assert mach_sync.status_code == 200
        assert mach_sync.data['results'][0]['outcome'] != 'success'
        assert DisciplineSubReportActivity.objects.filter(sub_report_id=r_mach, is_deleted=False).count() == 0
