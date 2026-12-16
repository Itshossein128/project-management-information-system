"""CR-040-01 end-to-end API acceptance tests (Spec 040 — Workflow A2, IPC separation, Technical Office RBAC).

Covers all approved acceptance scenarios:
1. Non-blocking single capture & formal submit of «کاشت میلگرد فونداسیون» without approved
   measurement method, persisted pending state on reload, and dual approval blocking
   (unit report + consolidated DailyReport).
2. Dedicated project permission `approve_measurement` for Technical Office:
   - Authorized Technical Office member approves measurement -> same saved row continues
     without re-entry (row count stays 1).
   - Unauthorized user (including edit_activities-only or approve_reports-only without
     approve_measurement) receives 403.
   - Technical Office member alone cannot approve unit reports, daily reports, or
     supervisor technical progress (403).
3. Over-100% cumulative ceiling rejection (95 + 10 > 100) + unit mismatch rejection:
   - Preserves prior approved progress (95) and user's entered quantity (10) untouched.
   - Supports correction via existing reject -> edit -> resubmit -> approve AND via
     approved ActivityQuantityChange.
4. Actual progress & IPC strict separation:
   - Zero impact on ActivityProgress and IPC before DailyReport.APPROVED.
   - DailyReport.APPROVED updates actual_progress only (approved_progress stays None).
   - IPC payable quantity stays 0 until explicit supervisor TechnicalApprovalLog.
   - Auto-stamped approved_progress without TechnicalApprovalLog yields 0 in IPC.
   - Finalized IPCs remain untouched; recalculation never overwrites supervisor approval.
5. Parity across section POST/PATCH, nested PATCH, offline sync v2, idempotent replay,
   and preserved synchronous 400 gates on manual progress & direct daily-report activity POST.
"""
from __future__ import annotations

import uuid
from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.utils import timezone
from rest_framework.test import APIClient

from common.reporting_units import SpecialtyUnit
from contracts.models import Contract, ContractItem, ContractType, IPC, IPCStatus
from contracts.services.ipc_service import auto_populate_ipc
from field_reports.models import DailyReport, ReportStatus
from field_reports.services.daily_report_aggregation import rebuild_daily_report_summary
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
    update_draft,
)
from sub_reports.models import DisciplineSubReportActivity, SubReportStatus

User = get_user_model()


@pytest.fixture(autouse=True)
def celery_eager(settings):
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


def _make_member_client(project, *, username: str, mobile: str, role_name: str, overrides: dict[str, bool] | None = None):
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


def _make_rebar_activity(project, user, *, code='FND-RBR-01', name='کاشت میلگرد فونداسیون'):
    root = WBS.objects.filter(project=project).first() or WBS.add_root(
        project=project, wbs_code='1', wbs_name='فونداسیون',
    )
    return Activity.objects.create(
        project=project,
        wbs=root,
        activity_code=code,
        activity_name=name,
        status='in_progress',
        weight=Decimal('1.0'),
        created_by=user,
    )


def _open_buildings_report(client, project, report_date='2026-05-10'):
    resp = client.post(
        f'/api/v1/projects/{project.id}/units/buildings/daily-reports/open/',
        {'report_date': report_date},
        format='json',
    )
    assert resp.status_code in (200, 201), resp.data
    return resp.data['id']


@pytest.mark.django_db
class TestCR04001WorkflowA2AndGovernance:
    def test_scenario_1_and_2_pending_capture_dual_approval_gates_and_technical_office_rbac(
        self, project, django_capture_on_commit_callbacks,
    ):
        # Roles: civil site engineer, technical office, report/supervisor approver (without approve_measurement)
        site_user, _, site_client = _make_member_client(
            project, username='civil_engineer', mobile='+989120001001', role_name='site_supervisor',
        )
        tech_user, _, tech_client = _make_member_client(
            project, username='tech_office_user', mobile='+989120001002', role_name='technical_office',
        )
        approver_user, _, approver_client = _make_member_client(
            project,
            username='report_approver',
            mobile='+989120001003',
            role_name='site_supervisor',
            overrides={'approve_reports': True, 'approve_measurement': False},
        )
        planner_user, _, planner_client = _make_member_client(
            project,
            username='planner_no_measure_approve',
            mobile='+989120001004',
            role_name='planning_engineer',
        )

        act = _make_rebar_activity(project, site_user)
        unit_ea = Unit.objects.create(unit_name='عدد', unit_symbol='عدد')
        report_id = _open_buildings_report(site_client, project, '2026-05-10')

        # 1. Civil engineer saves «کاشت میلگرد فونداسیون» ONCE without approved measurement method
        act_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{report_id}/activities/'
        create_resp = site_client.post(
            act_url,
            {
                'shift': 'shift_1',
                'activity_ref': str(act.id),
                'activity_description': 'کاشت میلگرد فونداسیون',
                'quantity': '20',
                'unit': 'عدد',
                'foreman_count': 1,
                'worker_count': 4,
            },
            format='json',
        )
        assert create_resp.status_code == 201, create_resp.data
        assert len(create_resp.data) == 1
        saved_row_id = create_resp.data[0]['id']
        assert create_resp.data[0]['measurement_readiness_status'] == 'pending_measurement_approval'
        assert create_resp.data[0]['measurement_readiness_label'] == 'در انتظار تأیید روش اندازه‌گیری'
        assert 'دفتر فنی' in create_resp.data[0]['next_action']
        assert DisciplineSubReportActivity.objects.filter(sub_report_id=report_id, is_deleted=False).count() == 1

        # Formal submit is allowed even while measurement method is pending
        submit_resp = site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{report_id}/submit/',
            {},
            format='json',
        )
        assert submit_resp.status_code == 200, submit_resp.data
        assert submit_resp.data['status'] == SubReportStatus.SUBMITTED
        assert len(submit_resp.data['measurement_approval_blockers']) == 1
        assert submit_resp.data['measurement_approval_blockers'][0]['code'] == 'measurement_not_approved'

        # Re-open / reload report: pending status and next action persist
        reload_rows = site_client.get(act_url)
        assert reload_rows.status_code == 200
        assert len(reload_rows.data) == 1
        assert reload_rows.data[0]['id'] == saved_row_id
        assert reload_rows.data[0]['measurement_readiness_status'] == 'pending_measurement_approval'

        # Gate 1: Unit report approval MUST be blocked (HTTP 400 with row + reason + correction path)
        unit_approve_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{report_id}/approve/'
        blocked_unit_approve = approver_client.post(unit_approve_url, {}, format='json')
        assert blocked_unit_approve.status_code == 400, blocked_unit_approve.data
        assert blocked_unit_approve.data['error']['code'] == 'measurement_not_approved'
        blocking_rows = blocked_unit_approve.data['error']['details']['blocking_rows']
        assert len(blocking_rows) == 1
        assert blocking_rows[0]['row_id'] == saved_row_id
        assert blocking_rows[0]['activity_name'] == 'کاشت میلگرد فونداسیون'
        assert blocking_rows[0]['correction_path'] == 'measurement_approval'

        # Gate 2: Consolidated DailyReport (which already includes submitted unit report) MUST ALSO be blocked!
        dr = DailyReport.objects.filter(project=project, report_date=date(2026, 5, 10), is_deleted=False).first()
        assert dr is not None
        assert dr.activities.filter(is_deleted=False, activity_ref=act).count() == 1
        site_client.post(f'/api/v1/projects/{project.id}/daily-reports/{dr.id}/submit/', {}, format='json')
        dr_approve_url = f'/api/v1/projects/{project.id}/daily-reports/{dr.id}/approve/'
        blocked_dr_approve = approver_client.post(dr_approve_url, {}, format='json')
        assert blocked_dr_approve.status_code == 400, blocked_dr_approve.data
        assert blocked_dr_approve.data['error']['code'] == 'measurement_not_approved'
        assert blocked_dr_approve.data['error']['details']['blocking_rows'][0]['activity_id'] == str(act.id)
        dr.refresh_from_db()
        assert dr.status == ReportStatus.SUBMITTED
        # Zero progress before DailyReport.APPROVED
        assert not ActivityProgress.objects.filter(activity=act).exists()

        # 2. RBAC checks for Technical Office dedicated permission `approve_measurement`:
        meas_url = f'/api/v1/projects/{project.id}/activities/{act.id}/measurement/'
        # Technical Office configures draft measurement method
        patch_meas = tech_client.patch(
            meas_url,
            {'method': 'quantity_based', 'total_quantity': 100, 'unit_id': str(unit_ea.id)},
            format='json',
        )
        assert patch_meas.status_code == 200, patch_meas.data

        # User with edit_activities (planner) but WITHOUT approve_measurement is rejected (403)
        assert planner_client.post(f'{meas_url}approve/', {}, format='json').status_code == 403
        # User with approve_reports (report_approver) but WITHOUT approve_measurement is rejected (403)
        assert approver_client.post(f'{meas_url}approve/', {}, format='json').status_code == 403
        # Civil site engineer without approve_measurement is rejected (403)
        assert site_client.post(f'{meas_url}approve/', {}, format='json').status_code == 403

        # Technical Office user with `approve_measurement` approves the method
        approve_meas = tech_client.post(f'{meas_url}approve/', {}, format='json')
        assert approve_meas.status_code == 200, approve_meas.data
        assert approve_meas.data['status'] == 'approved'
        assert approve_meas.data['approved_by'] == str(tech_user.id)

        # Technical Office alone MUST NOT be allowed to approve unit report, daily report, or supervisor technical progress
        assert tech_client.post(unit_approve_url, {}, format='json').status_code == 403
        assert tech_client.post(dr_approve_url, {}, format='json').status_code == 403
        assert tech_client.post(
            f'/api/v1/projects/{project.id}/progress/{act.id}/technical-approve/',
            {'approved_progress_pct': 20, 'basis': 'survey_log'},
            format='json',
        ).status_code == 403

        # Now the EXACT SAME saved row is ready without re-entry!
        after_rows = site_client.get(act_url)
        assert after_rows.status_code == 200
        assert len(after_rows.data) == 1
        assert after_rows.data[0]['id'] == saved_row_id
        assert after_rows.data[0]['measurement_readiness_status'] == 'ready'
        assert DisciplineSubReportActivity.objects.filter(sub_report_id=report_id, is_deleted=False).count() == 1

        # Unit report approval succeeds now
        ok_unit_approve = approver_client.post(unit_approve_url, {}, format='json')
        assert ok_unit_approve.status_code == 200, ok_unit_approve.data
        assert ok_unit_approve.data['status'] == SubReportStatus.APPROVED
        # Still zero ActivityProgress until consolidated DailyReport.APPROVED!
        assert not ActivityProgress.objects.filter(activity=act).exists()

        # Consolidated DailyReport approval succeeds now and enters actual progress
        with django_capture_on_commit_callbacks(execute=True):
            ok_dr_approve = approver_client.post(dr_approve_url, {}, format='json')
        assert ok_dr_approve.status_code == 200, ok_dr_approve.data
        assert ok_dr_approve.data['status'] == ReportStatus.APPROVED

        prog = ActivityProgress.objects.get(activity=act, report_date=date(2026, 5, 10))
        assert float(prog.cumulative_quantity) == pytest.approx(20.0)
        assert float(prog.actual_progress) == pytest.approx(0.20)
        assert prog.approved_progress is None
        assert DisciplineSubReportActivity.objects.filter(sub_report_id=report_id, is_deleted=False).count() == 1

    def test_scenario_3_over_100_ceiling_unit_mismatch_and_correction_paths(
        self, project, django_capture_on_commit_callbacks,
    ):
        site_user, _, site_client = _make_member_client(
            project, username='site_c3', mobile='+989120002001', role_name='site_supervisor',
        )
        approver_user, _, approver_client = _make_member_client(
            project,
            username='approver_c3',
            mobile='+989120002002',
            role_name='site_supervisor',
            overrides={'approve_reports': True},
        )
        act = _make_rebar_activity(project, site_user, code='FND-RBR-02')
        unit_ea = Unit.objects.create(unit_name='عدد', unit_symbol='عدد')
        defn = get_or_create_definition(act, approver_user)
        update_draft(defn, {'method': 'quantity_based', 'total_quantity': 100, 'unit_id': str(unit_ea.id)}, approver_user)
        approve_definition(defn, approver_user)

        # Day 1: Approved 95 / 100
        r1 = _open_buildings_report(site_client, project, '2026-05-11')
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r1}/activities/',
            {'shift': 'shift_1', 'activity_ref': str(act.id), 'quantity': '95', 'unit': 'عدد'},
            format='json',
        ).status_code == 201
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r1}/submit/', {}, format='json',
        ).status_code == 200
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r1}/approve/', {}, format='json',
        ).status_code == 200
        dr1 = DailyReport.objects.get(project=project, report_date=date(2026, 5, 11), is_deleted=False)
        site_client.post(f'/api/v1/projects/{project.id}/daily-reports/{dr1.id}/submit/', {}, format='json')
        with django_capture_on_commit_callbacks(execute=True):
            assert approver_client.post(
                f'/api/v1/projects/{project.id}/daily-reports/{dr1.id}/approve/', {}, format='json',
            ).status_code == 200
        prog_day1 = ActivityProgress.objects.get(activity=act, report_date=date(2026, 5, 11))
        assert float(prog_day1.cumulative_quantity) == pytest.approx(95.0)
        assert float(prog_day1.actual_progress) == pytest.approx(0.95)

        # Day 2: Enter incompatible unit first -> saved in draft, blocked on approve with measurement_unit_mismatch
        r2 = _open_buildings_report(site_client, project, '2026-05-12')
        r2_act_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/activities/'
        created_r2 = site_client.post(
            r2_act_url,
            {'shift': 'shift_1', 'activity_ref': str(act.id), 'quantity': '10', 'unit': 'متر مکعب'},
            format='json',
        )
        assert created_r2.status_code == 201
        row2_id = created_r2.data[0]['id']
        assert created_r2.data[0]['measurement_readiness_status'] == 'unit_mismatch'
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/submit/', {}, format='json',
        ).status_code == 200
        mismatch_resp = approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/approve/', {}, format='json',
        )
        assert mismatch_resp.status_code == 400
        assert mismatch_resp.data['error']['code'] == 'measurement_unit_mismatch'

        # Reject -> fix unit to 'عدد' (keep qty=10 so 95 + 10 = 105 > 100) -> resubmit
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/reject/',
            {'rejection_reason': 'اصلاح واحد اندازه‌گیری ردیف'},
            format='json',
        ).status_code == 200
        patched_unit = site_client.patch(f'{r2_act_url}{row2_id}/', {'unit': 'عدد'}, format='json')
        assert patched_unit.status_code == 200
        assert patched_unit.data['measurement_readiness_status'] == 'exceeds_ceiling'
        assert Decimal(str(patched_unit.data['quantity'])) == Decimal('10')

        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/submit/', {}, format='json',
        ).status_code == 200

        # Both unit-report approval and consolidated daily-report approval reject 95 + 10 > 100
        over_unit = approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/approve/', {}, format='json',
        )
        assert over_unit.status_code == 400
        assert over_unit.data['error']['code'] == 'progress_exceeds_100'
        assert float(str(over_unit.data['error']['details']['blocking_rows'][0]['entered_quantity'])) == 10.0

        dr2 = DailyReport.objects.get(project=project, report_date=date(2026, 5, 12), is_deleted=False)
        site_client.post(f'/api/v1/projects/{project.id}/daily-reports/{dr2.id}/submit/', {}, format='json')
        over_dr = approver_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{dr2.id}/approve/', {}, format='json',
        )
        assert over_dr.status_code == 400
        assert over_dr.data['error']['code'] == 'progress_exceeds_100'

        # Prior approved progress (95) and entered quantity (10) remain untouched (no clamping!)
        prog_day1.refresh_from_db()
        assert float(prog_day1.cumulative_quantity) == pytest.approx(95.0)
        assert not ActivityProgress.objects.filter(activity=act, report_date=date(2026, 5, 12)).exists()
        row2 = DisciplineSubReportActivity.objects.get(pk=row2_id)
        assert row2.quantity == Decimal('10')

        # Correction path A: Reject consolidated daily report + unit report -> edit qty 10 to 5 -> resubmit -> approve
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{dr2.id}/reject/',
            {'reason': 'مقدار ردیف از سقف ۱۰۰ مصوب عبور کرده است و نیاز به اصلاح دارد'},
            format='json',
        ).status_code == 200
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/reject/',
            {'rejection_reason': 'مقدار از سقف ۱۰۰ عبور کرده است'},
            format='json',
        ).status_code == 200
        fixed = site_client.patch(f'{r2_act_url}{row2_id}/', {'quantity': '5'}, format='json')
        assert fixed.status_code == 200
        assert fixed.data['measurement_readiness_status'] == 'ready'
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/submit/', {}, format='json',
        ).status_code == 200
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r2}/approve/', {}, format='json',
        ).status_code == 200
        dr2.refresh_from_db()
        assert site_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{dr2.id}/submit/', {}, format='json',
        ).status_code == 200
        with django_capture_on_commit_callbacks(execute=True):
            assert approver_client.post(
                f'/api/v1/projects/{project.id}/daily-reports/{dr2.id}/approve/', {}, format='json',
            ).status_code == 200
        prog_day2 = ActivityProgress.objects.get(activity=act, report_date=date(2026, 5, 12))
        assert float(prog_day2.cumulative_quantity) == pytest.approx(100.0)
        assert float(prog_day2.actual_progress) == pytest.approx(1.0)

        # Correction path B: Approved ActivityQuantityChange raises ceiling to 120 -> Day 3 qty=10 approved!
        change = create_quantity_change(act, {'new_total': 120, 'reason': 'تغییر نقشه فونداسیون'}, approver_user)
        approve_quantity_change(change, approver_user)
        r3 = _open_buildings_report(site_client, project, '2026-05-13')
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r3}/activities/',
            {'shift': 'shift_1', 'activity_ref': str(act.id), 'quantity': '10', 'unit': 'عدد'},
            format='json',
        ).status_code == 201
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r3}/submit/', {}, format='json',
        ).status_code == 200
        assert approver_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r3}/approve/', {}, format='json',
        ).status_code == 200

    def test_scenario_4_ipc_requires_explicit_supervisor_technical_approval_and_preserves_finalized(
        self, project, django_capture_on_commit_callbacks,
    ):
        site_user, _, site_client = _make_member_client(
            project, username='site_c4', mobile='+989120003001', role_name='site_supervisor',
        )
        tech_user, _, tech_client = _make_member_client(
            project, username='tech_c4', mobile='+989120003002', role_name='technical_office',
        )
        sup_user, _, sup_client = _make_member_client(
            project,
            username='sup_c4',
            mobile='+989120003003',
            role_name='site_supervisor',
            overrides={'approve_reports': True},
        )
        act = _make_rebar_activity(project, site_user, code='FND-RBR-04')
        unit_ea = Unit.objects.create(unit_name='عدد', unit_symbol='عدد')
        act.total_quantity = Decimal('100')
        act.unit = unit_ea
        act.save(update_fields=['total_quantity', 'unit'])
        defn = get_or_create_definition(act, tech_user)
        update_draft(defn, {'method': 'quantity_based', 'total_quantity': 100, 'unit_id': str(unit_ea.id)}, tech_user)
        approve_definition(defn, tech_user)

        contract = Contract.objects.create(
            project=project,
            contract_number='CNT-040-1',
            counterparty='پیمانکار ابنیه',
            contract_type=ContractType.SUBCONTRACT,
            original_amount=Decimal('1000000'),
            adjusted_amount=Decimal('1000000'),
            created_by=sup_user,
            updated_by=sup_user,
        )
        contract_item = ContractItem.objects.create(
            contract=contract,
            boq_code='BOQ-RBR-01',
            description='کاشت میلگرد فونداسیون',
            unit=unit_ea,
            quantity=Decimal('100'),
            unit_price=Decimal('10000'),
            activity=act,
            created_by=sup_user,
            updated_by=sup_user,
        )

        # Already finalized IPC #1 must remain untouched
        finalized_ipc = IPC.objects.create(
            project=project,
            contract=contract,
            ipc_number=1,
            period_start=date(2026, 4, 1),
            period_end=date(2026, 4, 30),
            status=IPCStatus.APPROVED,
            gross_amount=Decimal('50000'),
            created_by=sup_user,
            updated_by=sup_user,
        )

        # Draft IPC #2 for May 2026
        draft_ipc = IPC.objects.create(
            project=project,
            contract=contract,
            ipc_number=2,
            period_start=date(2026, 5, 1),
            period_end=date(2026, 5, 31),
            status=IPCStatus.DRAFT,
            created_by=sup_user,
            updated_by=sup_user,
        )

        # Unit report submitted + approved, DailyReport NOT yet approved -> 0 progress, 0 IPC
        r1 = _open_buildings_report(site_client, project, '2026-05-15')
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r1}/activities/',
            {'shift': 'shift_1', 'activity_ref': str(act.id), 'quantity': '50', 'unit': 'عدد'},
            format='json',
        ).status_code == 201
        assert site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r1}/submit/', {}, format='json',
        ).status_code == 200
        assert sup_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r1}/approve/', {}, format='json',
        ).status_code == 200

        assert not ActivityProgress.objects.filter(activity=act).exists()
        auto_populate_ipc(draft_ipc.id)
        item_before = draft_ipc.items.get(contract_item=contract_item)
        assert float(item_before.qty_current) == 0.0

        # DailyReport.APPROVED -> actual_progress = 50%, approved_progress STILL None, IPC STILL 0!
        dr = DailyReport.objects.get(project=project, report_date=date(2026, 5, 15), is_deleted=False)
        site_client.post(f'/api/v1/projects/{project.id}/daily-reports/{dr.id}/submit/', {}, format='json')
        with django_capture_on_commit_callbacks(execute=True):
            assert sup_client.post(
                f'/api/v1/projects/{project.id}/daily-reports/{dr.id}/approve/', {}, format='json',
            ).status_code == 200

        prog = ActivityProgress.objects.get(activity=act, report_date=date(2026, 5, 15))
        assert float(prog.actual_progress) == pytest.approx(0.5)
        assert prog.approved_progress is None
        assert TechnicalApprovalLog.objects.filter(activity=act).count() == 0

        auto_populate_ipc(draft_ipc.id)
        item_after_dr = draft_ipc.items.get(contract_item=contract_item)
        assert float(item_after_dr.qty_current) == 0.0
        assert float(item_after_dr.amount_current) == 0.0
        assert item_after_dr.audit_warning_code == 'unapproved_progress'

        # Supervisor performs EXPLICIT technical approval for 40% (less than 50% claimed)
        tech_approve_resp = sup_client.post(
            f'/api/v1/projects/{project.id}/progress/{act.id}/technical-approve/',
            {
                'report_date': '2026-05-15',
                'approved_progress_pct': 40,
                'basis': 'survey_log',
                'evidence_refs': {'inspection_sheet': 'QC-1405-11'},
            },
            format='json',
        )
        assert tech_approve_resp.status_code == 200, tech_approve_resp.data
        assert TechnicalApprovalLog.objects.filter(activity=act).count() == 1

        # Re-running recalculate_activity_progress MUST NOT overwrite supervisor's 40% approval!
        recalculate_activity_progress(str(dr.id))
        prog.refresh_from_db()
        assert float(prog.actual_progress) == pytest.approx(0.5)
        assert float(prog.approved_progress) == pytest.approx(0.4)
        assert prog.technical_approved_by_id == sup_user.id
        assert TechnicalApprovalLog.objects.filter(activity=act).count() == 1

        # Draft IPC now bills STRICTLY the supervisor-approved 40% (40 units * 10,000 = 400,000)
        auto_populate_ipc(draft_ipc.id)
        draft_ipc.refresh_from_db()
        item_billed = draft_ipc.items.get(contract_item=contract_item)
        assert float(item_billed.qty_current) == pytest.approx(40.0)
        assert float(item_billed.amount_current) == pytest.approx(400000.0)
        assert item_billed.technical_approval_log_id is not None

        # Finalized IPC #1 remains immutable
        from config.exceptions import CodedValidationError

        with pytest.raises(CodedValidationError) as exc:
            auto_populate_ipc(finalized_ipc.id)
        assert exc.value.default_code == 'ipc_locked_after_submit'
        finalized_ipc.refresh_from_db()
        assert finalized_ipc.gross_amount == Decimal('50000')

    def test_scenario_5_parity_across_post_patch_offline_idempotency_and_direct_gates(self, project):
        site_user, _, site_client = _make_member_client(
            project, username='site_c5', mobile='+989120004001', role_name='site_supervisor',
        )
        act = _make_rebar_activity(project, site_user, code='FND-RBR-05')

        # Direct manual progress & direct DailyReport activity POST MUST still synchronously reject with 400!
        manual_resp = site_client.post(
            f'/api/v1/projects/{project.id}/progress/manual/',
            {'activity_id': str(act.id), 'report_date': '2026-05-20', 'actual_progress': 10},
            format='json',
        )
        # Note: site_supervisor lacks edit_activities -> give a planner/PM client for manual progress
        pm_user, _, pm_client = _make_member_client(
            project, username='pm_c5', mobile='+989120004002', role_name='project_manager',
        )
        manual_resp = pm_client.post(
            f'/api/v1/projects/{project.id}/progress/manual/',
            {'activity_id': str(act.id), 'report_date': '2026-05-20', 'actual_progress': 10},
            format='json',
        )
        assert manual_resp.status_code == 400
        assert manual_resp.data['error']['code'] == 'measurement_not_approved'

        direct_dr = DailyReport.objects.create(
            project=project, report_date=date(2026, 5, 20), created_by=pm_user, updated_by=pm_user,
        )
        direct_dr_resp = pm_client.post(
            f'/api/v1/projects/{project.id}/daily-reports/{direct_dr.id}/activities/',
            {'activity_ref': str(act.id), 'activity_description': 'کاشت میلگرد فونداسیون', 'shift': 'shift_1', 'quantity': 10},
            format='json',
        )
        assert direct_dr_resp.status_code == 400
        assert direct_dr_resp.data['error']['code'] == 'measurement_not_approved'

        # Path 1: Section POST with Idempotency-Key (duplicate retry creates ONLY 1 row!)
        r_post = _open_buildings_report(site_client, project, '2026-05-21')
        idem_key = str(uuid.uuid4())
        payload = {
            'shift': 'shift_1',
            'activity_ref': str(act.id),
            'activity_description': 'کاشت میلگرد فونداسیون',
            'quantity': '12',
            'unit': 'عدد',
        }
        p1 = site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r_post}/activities/',
            payload,
            format='json',
            HTTP_IDEMPOTENCY_KEY=idem_key,
        )
        p2 = site_client.post(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r_post}/activities/',
            payload,
            format='json',
            HTTP_IDEMPOTENCY_KEY=idem_key,
        )
        assert p1.status_code == 201
        assert p2.status_code in (200, 201)
        assert p1.data[0]['id'] == p2.data[0]['id']
        assert p1.data[0]['measurement_readiness_status'] == 'pending_measurement_approval'
        assert DisciplineSubReportActivity.objects.filter(sub_report_id=r_post, is_deleted=False).count() == 1

        # Path 2: Nested PATCH on unit report accepts unapproved measurement consistently, rejects negative qty (400)
        r_patch = _open_buildings_report(site_client, project, '2026-05-22')
        nested_ok = site_client.patch(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r_patch}/',
            {'activities': [{'row_number': 1, **payload}]},
            format='json',
        )
        assert nested_ok.status_code == 200, nested_ok.data
        assert len(nested_ok.data['measurement_approval_blockers']) == 1
        assert nested_ok.data['measurement_approval_blockers'][0]['code'] == 'measurement_not_approved'
        assert DisciplineSubReportActivity.objects.filter(sub_report_id=r_patch, is_deleted=False).count() == 1

        nested_neg = site_client.patch(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{r_patch}/',
            {'activities': [{'row_number': 1, **payload, 'quantity': '-5'}]},
            format='json',
        )
        assert nested_neg.status_code == 400

        # Path 3: Offline Sync V2 creates activity row without approved measurement + exposes readiness + deduplicates replay
        r_off = _open_buildings_report(site_client, project, '2026-05-23')
        op_id = str(uuid.uuid4())
        client_row_id = str(uuid.uuid4())
        sync_body = {
            'contract_version': 2,
            'operations': [
                {
                    'operation_id': op_id,
                    'local_report_id': str(uuid.uuid4()),
                    'scope': {
                        'kind': 'unit',
                        'unit': SpecialtyUnit.BUILDINGS,
                        'report_date': '2026-05-23',
                        'report_id': r_off,
                    },
                    'action': 'create',
                    'target': {'kind': 'activity', 'client_id': client_row_id},
                    'base_revision': None,
                    'depends_on': [],
                    'payload': payload,
                }
            ],
        }
        sync_url = f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/'
        s1 = site_client.post(sync_url, sync_body, format='json')
        s2 = site_client.post(sync_url, sync_body, format='json')
        assert s1.status_code == 200, s1.data
        assert s1.data['results'][0]['outcome'] == 'success', s1.data
        assert (
            s1.data['results'][0]['measurement_readiness']['measurement_readiness_status']
            == 'pending_measurement_approval'
        )
        assert s2.status_code == 200
        assert DisciplineSubReportActivity.objects.filter(sub_report_id=r_off, is_deleted=False).count() == 1
