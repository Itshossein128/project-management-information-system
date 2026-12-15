"""Seed synthetic fixture for A.8.01 unit-to-progress reconciliation."""

from datetime import date, datetime, time
from django.utils import timezone
from decimal import Decimal
from uuid import UUID, uuid5

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand
from django.db import transaction

from cost_control.models import Budget, BudgetLineLevel, BudgetVersion, BudgetVersionKind, BudgetVersionStatus
from field_reports.models import (
    DailyReport,
    DailyReportActivity,
    DailyReportCorrectionRequest,
    DailyReportDerivedSource,
    ReportShift,
    ReportStatus,
)
from master_data.models import ProjectMember, ProjectMemberRole, Unit
from projects.models import Activity, ActivityStatus, Project, WBS
from schedule.models import (
    ActivityMeasurementDefinition,
    ActivityMeasurementVersion,
    BaselineActivity,
    BaselineSchedule,
    MeasurementMethod,
    MeasurementStatus,
)
from schedule.services.measurement_service import build_basis_snapshot
from sub_reports.models import Discipline, DisciplineSubReport, DisciplineSubReportActivity, SubReportStatus

A8_PROJECT_ID = UUID('a8010000-0000-0000-0000-000000000001')
A8_PROJECT_CODE = 'SIM-A8-01'
A8_PROJECT_NAME = '[SYNTHETIC A.8.01 RECONCILIATION] پروژه نمونه تطبیق'

ACTOR_SUBMITTER_ID = UUID('a8010000-0000-0000-0000-000000000002')
ACTOR_APPROVER_ID = UUID('a8010000-0000-0000-0000-000000000003')
ACTOR_CONTROLLER_ID = UUID('a8010000-0000-0000-0000-000000000004')
ACTOR_UNAUTHORIZED_ID = UUID('a8010000-0000-0000-0000-000000000005')
ACTOR_OUTSIDE_ID = UUID('a8010000-0000-0000-0000-000000000006')

ACTIVITY_A_ID = UUID('a8010000-0000-0000-0000-000000000010')
ACTIVITY_B_ID = UUID('a8010000-0000-0000-0000-000000000020')

REPORT_DATE_STR = '2027-05-22'  # 1406-03-01 in Solar Hijri
REPORT_DATE = date(2027, 5, 22)
PREV_DATE = date(2027, 5, 21)
NEXT_DATE = date(2027, 5, 23)

DAILY_REPORT_ID = UUID('a8010000-0000-0000-0000-000000000100')
CORRECTION_REPORT_ID = UUID('a8010000-0000-0000-0000-000000000101')
UNIT_REPORT_CIVIL_ID = UUID('a8010000-0000-0000-0000-000000000200')
UNIT_REPORT_MECH_ID = UUID('a8010000-0000-0000-0000-000000000201')


class Command(BaseCommand):
    help = 'Seed the labeled SIM-A8-01 synthetic project, activities, baselines, budget, unit and daily reports.'

    def add_arguments(self, parser):
        parser.add_argument('--reset', action='store_true', help='Reset the A.8.01 fixture.')

    @transaction.atomic
    def handle(self, *args, **options):
        reset = options.get('reset', False)
        User = get_user_model()

        # 1. Create or retrieve users
        def get_or_create_user(uid, username, mobile, full_name, is_staff=False):
            u = User.objects.filter(pk=uid).first() or User.objects.filter(mobile=mobile).first()
            if not u:
                u = User.objects.create_user(
                    pk=uid,
                    username=username,
                    mobile=mobile,
                    full_name=full_name,
                    is_active=True,
                    is_staff=is_staff,
                )
                u.set_password('devpass123')
                u.save()
            return u

        submitter = get_or_create_user(ACTOR_SUBMITTER_ID, 'a8_submitter', '+18880000001', 'A8 Submitter')
        approver = get_or_create_user(ACTOR_APPROVER_ID, 'a8_approver', '+18880000002', 'A8 Approver')
        controller = get_or_create_user(ACTOR_CONTROLLER_ID, 'a8_controller', '+18880000003', 'A8 Controller')
        unauth = get_or_create_user(ACTOR_UNAUTHORIZED_ID, 'a8_unauth', '+18880000004', 'A8 Unauthorized Member')
        outside = get_or_create_user(ACTOR_OUTSIDE_ID, 'a8_outside', '+18880000005', 'A8 Outside Actor')

        # 2. Project
        project, _ = Project.objects.get_or_create(
            project_code=A8_PROJECT_CODE,
            defaults={
                'id': A8_PROJECT_ID,
                'project_name': A8_PROJECT_NAME,
                'start_date': date(2027, 5, 11),
                'planned_finish_date': date(2027, 12, 29),
                'contract_amount': Decimal('1000000000.00'),
                'currency': 'IRR',
                'status': 'active',
                'project_manager': approver,
            },
        )
        if reset:
            project.project_name = A8_PROJECT_NAME
            project.start_date = date(2027, 5, 11)
            project.planned_finish_date = date(2027, 12, 29)
            project.status = 'active'
            project.project_manager = approver
            project.save()

        # Assign project members with roles
        from master_data.models import Role
        def assign_role(user, role_codename):
            pm, _ = ProjectMember.objects.get_or_create(
                project=project,
                user=user,
                defaults={'status': 'active'},
            )
            role_obj = Role.objects.filter(role_name=role_codename).first()
            if role_obj:
                ProjectMemberRole.objects.get_or_create(member=pm, role=role_obj)

        assign_role(submitter, 'site_supervisor')
        assign_role(approver, 'project_manager')
        assign_role(controller, 'project_controls')
        assign_role(unauth, 'viewer')

        # 2.5 WBS root node
        wbs_root = WBS.objects.filter(project=project, depth=1).first()
        if not wbs_root:
            wbs_root = WBS.add_root(
                project=project,
                wbs_code='WBS-A8-ROOT',
                wbs_name='ریشه ساختار شکست کار A8',
                created_by=approver,
            )

        # 3. Activities: A (duration 1, cost 300, total_qty 2), B (duration 3, cost 100, total_qty 1)
        act_a, _ = Activity.objects.get_or_create(
            id=ACTIVITY_A_ID,
            project=project,
            defaults={
                'wbs': wbs_root,
                'activity_code': 'ACT-A8-A',
                'activity_name': 'فعالیت نمونه A (US1.2)',
                'duration_days': 1,
                'total_quantity': Decimal('2.00'),
                'status': ActivityStatus.IN_PROGRESS,
                'created_by': approver,
            },
        )
        act_b, _ = Activity.objects.get_or_create(
            id=ACTIVITY_B_ID,
            project=project,
            defaults={
                'wbs': wbs_root,
                'activity_code': 'ACT-A8-B',
                'activity_name': 'فعالیت نمونه B (US1.2)',
                'duration_days': 3,
                'total_quantity': Decimal('1.00'),
                'status': ActivityStatus.IN_PROGRESS,
                'created_by': approver,
            },
        )

        # 4. Baseline Schedule (approved and locked)
        baseline, _ = BaselineSchedule.objects.get_or_create(
            project=project,
            version_name='BL-A8-01',
            defaults={
                'is_current': True,
                'is_locked': True,
                'approved_at': timezone.now(),
                'approved_by': approver,
                'locked_at': timezone.now(),
                'locked_by': approver,
                'created_by': approver,
            },
        )
        BaselineActivity.objects.get_or_create(
            baseline=baseline,
            activity=act_a,
            defaults={
                'planned_duration': 1,
                'planned_quantity': Decimal('2.00'),
            },
        )
        BaselineActivity.objects.get_or_create(
            baseline=baseline,
            activity=act_b,
            defaults={
                'planned_duration': 3,
                'planned_quantity': Decimal('1.00'),
            },
        )

        # 5. Budget (Approved Control Version with Activity-level lines)
        budget_ver, _ = BudgetVersion.objects.get_or_create(
            project=project,
            version_number=1,
            defaults={
                'name': 'CTRL-A8-01',
                'kind': BudgetVersionKind.APPROVED,
                'status': BudgetVersionStatus.APPROVED,
                'is_control': True,
                'approved_at': timezone.now(),
                'approved_by': approver,
                'created_by': approver,
            },
        )
        Budget.objects.get_or_create(
            version=budget_ver,
            project=project,
            activity=act_a,
            defaults={
                'level': BudgetLineLevel.ACTIVITY,
                'budget_amount': Decimal('300.00'),
                'currency': 'IRR',
                'created_by': approver,
            },
        )
        Budget.objects.get_or_create(
            version=budget_ver,
            project=project,
            activity=act_b,
            defaults={
                'level': BudgetLineLevel.ACTIVITY,
                'budget_amount': Decimal('100.00'),
                'currency': 'IRR',
                'created_by': approver,
            },
        )

        # 6. Activity Measurement Definitions (Quantity-based, approved)
        unit_m3 = Unit.objects.filter(unit_symbol__in=['m3', 'm³']).first()
        if unit_m3 is None:
            unit_m3 = Unit.objects.create(unit_name='Cubic meter', unit_symbol='m3')

        def set_measurement(act, total_qty):
            defn, _ = ActivityMeasurementDefinition.objects.get_or_create(
                project=project,
                activity=act,
                defaults={
                    'method': MeasurementMethod.QUANTITY_BASED,
                    'status': MeasurementStatus.APPROVED,
                    'total_quantity': total_qty,
                    'unit': unit_m3,
                    'approved_at': timezone.now(),
                    'approved_by': approver,
                    'created_by': approver,
                },
            )
            ver, _ = ActivityMeasurementVersion.objects.get_or_create(
                definition=defn,
                version_number=1,
                defaults={
                    'method': MeasurementMethod.QUANTITY_BASED,
                    'basis_snapshot': build_basis_snapshot(defn),
                    'approved_at': timezone.now(),
                    'approved_by': approver,
                },
            )
            defn.current_version = ver
            defn.save(update_fields=['current_version'])

        set_measurement(act_a, Decimal('2.00'))
        set_measurement(act_b, Decimal('1.00'))

        # 7. Sub-reports (Discipline reports: Civil and Mechanical)
        unit_civil, _ = DisciplineSubReport.objects.get_or_create(
            pk=UNIT_REPORT_CIVIL_ID,
            defaults={
                'project': project,
                'report_date': REPORT_DATE,
                'discipline': Discipline.CIVIL,
                'unit': 'buildings',
                'status': SubReportStatus.APPROVED,
                'created_by': submitter,
                'submitted_by': submitter,
                'approved_by': approver,
                'is_current': True,
                'version_number': 1,
            },
        )
        unit_act_a, _ = DisciplineSubReportActivity.objects.get_or_create(
            sub_report=unit_civil,
            activity_ref=act_a,
            defaults={
                'row_number': 1,
                'activity_description': 'عملیات خاکی و پی (فعالیت A)',
                'quantity': Decimal('1.00'),
                'unit': 'm³',
            },
        )

        sub_mech, _ = DisciplineSubReport.objects.get_or_create(
            pk=UNIT_REPORT_MECH_ID,
            defaults={
                'project': project,
                'report_date': REPORT_DATE,
                'discipline': Discipline.MECHANICAL,
                'unit': 'mechanical',
                'status': SubReportStatus.APPROVED,
                'created_by': submitter,
                'submitted_by': submitter,
                'approved_by': approver,
                'is_current': True,
                'version_number': 1,
            },
        )
        unit_mech_act, _ = DisciplineSubReportActivity.objects.get_or_create(
            sub_report=sub_mech,
            activity_ref=act_b,
            defaults={
                'row_number': 1,
                'activity_description': 'تأسیسات مکانیکی (فعالیت B)',
                'quantity': Decimal('1.00'),
                'unit': 'm³',
            },
        )

        # 8. Daily Report on REPORT_DATE (Approved)
        daily_report, _ = DailyReport.objects.get_or_create(
            pk=DAILY_REPORT_ID,
            defaults={
                'project': project,
                'report_date': REPORT_DATE,
                'status': ReportStatus.APPROVED,
                'shift': ReportShift.FULL,
                'is_current': True,
                'created_by': submitter,
                'approved_by': approver,
                'approved_at': timezone.now(),
            },
        )

        dra_a, _ = DailyReportActivity.objects.get_or_create(
            report=daily_report,
            activity_ref=act_a,
            defaults={
                'activity_description': 'فعالیت A تجمیع‌شده',
                'quantity': Decimal('1.00'),
                'quantity_measured': True,
                'unit': 'm³',
                'is_derived': True,
                'source_discipline': 'buildings',
            },
        )
        dra_b, _ = DailyReportActivity.objects.get_or_create(
            report=daily_report,
            activity_ref=act_b,
            defaults={
                'activity_description': 'فعالیت B تجمیع‌شده',
                'quantity': Decimal('1.00'),
                'quantity_measured': True,
                'unit': 'm³',
                'is_derived': True,
                'source_discipline': 'mechanical',
            },
        )

        # 9. DailyReportDerivedSource links
        DailyReportDerivedSource.objects.get_or_create(
            daily_report=daily_report,
            derived_kind='activity',
            derived_row_id=str(dra_a.pk),
            source_report_id_snapshot=UNIT_REPORT_CIVIL_ID,
            source_row_kind='activity',
            source_row_id=str(unit_act_a.pk),
            defaults={
                'source_report': unit_civil,
                'source_report_version': 1,
                'source_unit': 'buildings',
                'contribution_value': Decimal('1.00'),
                'ordinal': 1,
            },
        )
        DailyReportDerivedSource.objects.get_or_create(
            daily_report=daily_report,
            derived_kind='activity',
            derived_row_id=str(dra_b.pk),
            source_report_id_snapshot=UNIT_REPORT_MECH_ID,
            source_row_kind='activity',
            source_row_id=str(unit_mech_act.pk),
            defaults={
                'source_report': sub_mech,
                'source_report_version': 1,
                'source_unit': 'mechanical',
                'contribution_value': Decimal('1.00'),
                'ordinal': 1,
            },
        )

        self.stdout.write(self.style.SUCCESS(f'Successfully seeded A.8.01 synthetic fixture {A8_PROJECT_CODE}'))
