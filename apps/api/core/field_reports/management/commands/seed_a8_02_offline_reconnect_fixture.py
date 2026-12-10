"""Seed synthetic fixture for A.8.02 offline reconnect acceptance (SIM-A8-02).

Reuses the A.1 date/contract conventions (Solar Hijri 1406-03 window) and
provisions editable unit drafts with independent registrar/submitter/approver
actors. Does not inject browser queues or conflicts.
"""

import json
import sys
from datetime import date
from decimal import Decimal
from uuid import UUID

from django.contrib.auth import get_user_model
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.db.models import QuerySet

from field_reports.models import DailyReport, DailyReportActivity, DailyReportDerivedSource
from master_data.models import ProjectMember, ProjectMemberRole, Role
from projects.models import Activity, ActivityStatus, Project, Stakeholder, WBS
from schedule.services import measurement_service
from sub_reports.models import (
    Discipline,
    DisciplineSubReport,
    DisciplineSubReportActivity,
    DisciplineSubReportLabor,
    DisciplineSubReportMaterial,
    OfflineOperationReceipt,
    SubReportStatus,
    UnitReportStatusEvent,
)

A8_PROJECT_ID = UUID("a8020000-0000-0000-0000-000000000001")
A8_PROJECT_CODE = "SIM-A8-02"
A8_PROJECT_NAME = "[SYNTHETIC A.8.02 OFFLINE] پروژه قطع و وصل شبکه"

REGISTRAR_ID = UUID("a8020000-0000-0000-0000-000000000002")
SUBMITTER_ID = UUID("a8020000-0000-0000-0000-000000000003")
APPROVER_ID = UUID("a8020000-0000-0000-0000-000000000004")
UNAUTHORIZED_ID = UUID("a8020000-0000-0000-0000-000000000005")

ACTIVITY_ID = UUID("a8020000-0000-0000-0000-000000000010")
STAKEHOLDER_ID = UUID("a8020000-0000-0000-0000-000000000020")

# US1 / US2 / US3 editable mechanical drafts (A.1 calendar window + offset days)
US1_DATE = date(2027, 5, 24)  # 1406-03-03
US2_DATE = date(2027, 5, 25)
US3_DATE = date(2027, 5, 26)

US1_REPORT_ID = UUID("a8020000-0000-0000-0000-000000000100")
US2_REPORT_ID = UUID("a8020000-0000-0000-0000-000000000101")
US3_REPORT_ID = UUID("a8020000-0000-0000-0000-000000000102")

CONTROL_ACTIVITY_ID = UUID("a8020000-0000-0000-0000-000000000200")
CONTROL_LABOR_ID = UUID("a8020000-0000-0000-0000-000000000201")
CONTROL_MATERIAL_ID = UUID("a8020000-0000-0000-0000-000000000202")
ACTORS = ("registrar", "submitter", "approver", "unauthorized")


class Command(BaseCommand):
    help = "Seed SIM-A8-02 offline reconnect fixture with draft unit reports and role-separated actors."

    def add_arguments(self, parser):
        parser.add_argument("--reset", action="store_true", help="Reset the A.8.02 fixture rows.")
        credentials = parser.add_mutually_exclusive_group(required=True)
        credentials.add_argument("--passwords-stdin", action="store_true", help="Read a JSON object of four actor passwords from stdin.")
        credentials.add_argument("--local-dev-passwords", action="store_true", help="Use the development passwords in a disposable environment.")

    @transaction.atomic
    def handle(self, *args, **options):
        reset = options.get("reset", False)
        User = get_user_model()
        if options["passwords_stdin"]:
            try:
                passwords = json.load(sys.stdin)
            except ValueError as exc:
                raise CommandError("Expected JSON credentials on stdin.") from exc
            if (
                not isinstance(passwords, dict)
                or set(passwords) != set(ACTORS)
                or any(not isinstance(value, str) or len(value) < 24 for value in passwords.values())
                or len(set(passwords.values())) != len(ACTORS)
            ):
                raise CommandError("Provide a distinct password of at least 24 characters for each actor.")
        else:
            passwords = dict.fromkeys(ACTORS, "devpass123")

        def get_or_create_user(role, uid, mobile, full_name):
            username = f"a802_{role}"
            user = User.objects.filter(pk=uid).first()
            if user and (user.mobile != mobile or user.username != username or user.is_staff or user.is_superuser):
                raise CommandError(f"Fixture identity does not match the expected {role} account.")
            if not user:
                if User.objects.filter(mobile=mobile).exists() or User.objects.filter(username=username).exists():
                    raise CommandError(f"Fixture account identifiers are already in use for {role}.")
                user = User.objects.create_user(
                    pk=uid,
                    username=username,
                    mobile=mobile,
                    full_name=full_name,
                    is_active=True,
                    password=passwords[role],
                )
            elif reset:
                user.set_password(passwords[role])
                user.is_active = True
                user.full_name = full_name
                user.save()
            return user

        registrar = get_or_create_user("registrar", REGISTRAR_ID, "+18880000201", "A802 Registrar")
        submitter = get_or_create_user("submitter", SUBMITTER_ID, "+18880000202", "A802 Submitter")
        approver = get_or_create_user("approver", APPROVER_ID, "+18880000203", "A802 Approver")
        unauthorized = get_or_create_user(
            "unauthorized", UNAUTHORIZED_ID, "+18880000204", "A802 Unauthorized"
        )
        project, _ = Project.objects.get_or_create(
            project_code=A8_PROJECT_CODE,
            defaults={
                "id": A8_PROJECT_ID,
                "project_name": A8_PROJECT_NAME,
                "start_date": date(2027, 5, 11),
                "planned_finish_date": date(2027, 12, 29),
                "contract_amount": Decimal("1000000000.00"),
                "currency": "IRR",
                "status": "active",
                "project_manager": approver,
            },
        )
        if project.pk != A8_PROJECT_ID:
            raise CommandError("The synthetic project code is already in use by a different project.")
        if reset:
            project.project_name = A8_PROJECT_NAME
            project.status = "active"
            project.project_manager = approver
            project.save()

        def assign_role(user, role_codename):
            member, _ = ProjectMember.objects.get_or_create(
                project=project,
                user=user,
                defaults={"status": "active"},
            )
            role_obj = Role.objects.filter(role_name=role_codename, project__isnull=True).first()
            if role_obj is None:
                raise CommandError(f"Missing project role {role_codename}.")
            ProjectMemberRole.objects.get_or_create(member=member, role=role_obj)

        assign_role(registrar, "site_supervisor")
        assign_role(submitter, "site_supervisor")
        assign_role(approver, "project_manager")
        assign_role(unauthorized, "viewer")

        wbs_root = WBS.objects.filter(project=project, depth=1).first()
        if not wbs_root:
            wbs_root = WBS.add_root(
                project=project,
                wbs_code="WBS-A802-ROOT",
                wbs_name="ریشه A.8.02",
                created_by=approver,
            )

        activity, _ = Activity.objects.get_or_create(
            id=ACTIVITY_ID,
            project=project,
            defaults={
                "wbs": wbs_root,
                "activity_code": "ACT-A802-1",
                "activity_name": "فعالیت مرجع آفلاین A.8.02",
                "duration_days": 2,
                "total_quantity": Decimal("10.00"),
                "status": ActivityStatus.IN_PROGRESS,
                "created_by": approver,
            },
        )
        if measurement_service.get_current_approved_version(activity) is None:
            definition = measurement_service.get_or_create_definition(activity, approver)
            measurement_service.update_draft(
                definition,
                {"method": "evidence_based", "evidence_rules": "Synthetic activity progress for A.8.02"},
                approver,
            )
            measurement_service.approve_definition(definition, approver)

        stakeholder = Stakeholder.objects.filter(pk=STAKEHOLDER_ID).first()
        if not stakeholder:
            stakeholder = Stakeholder.objects.create(
                id=STAKEHOLDER_ID,
                project=project,
                name="A802 Crew",
                role="contractor",
                created_by=approver,
            )

        if reset:
            QuerySet.delete(OfflineOperationReceipt.objects.filter(project=project))

        def ensure_draft(report_id, report_date, with_control=False):
            # Hard-delete any non-canonical mechanical reports (e.g. US3 v2 correction
            # leftovers) and derived daily reports on this synthetic date so
            # unique_current_unit_report_per_key and lineage history reset cleanly.
            if reset:
                dr_qs = DailyReport.all_objects.filter(project=project, report_date=report_date)
                dr_ids = list(dr_qs.values_list("id", flat=True))
                if dr_ids:
                    QuerySet.delete(DailyReportDerivedSource.objects.filter(daily_report_id__in=dr_ids))
                    dra_mgr = getattr(DailyReportActivity, "all_objects", DailyReportActivity.objects)
                    QuerySet.delete(dra_mgr.filter(report_id__in=dr_ids))
                    QuerySet.delete(dr_qs)
                extra_reports = DisciplineSubReport.all_objects.filter(
                    project=project,
                    report_date=report_date,
                    unit="mechanical",
                ).exclude(pk=report_id)
                QuerySet.delete(extra_reports)
            report, created = DisciplineSubReport.all_objects.get_or_create(
                pk=report_id,
                defaults={
                    "project": project,
                    "report_date": report_date,
                    "discipline": Discipline.MECHANICAL,
                    "unit": "mechanical",
                    "status": SubReportStatus.DRAFT,
                    "created_by": registrar,
                    "is_current": True,
                    "version_number": 1,
                    "form_code": f"A802-{report_date.isoformat()}",
                },
            )
            if reset and not created:
                report.status = SubReportStatus.DRAFT
                report.is_current = True
                report.is_deleted = False
                report.version_number = 1
                report.supersedes = None
                report.submitted_by = None
                report.submitted_at = None
                report.approved_by = None
                report.approved_at = None
                report.rejected_by = None
                report.rejected_at = None
                report.rejection_reason = ""
                report.general_notes = ""
                report.linked_daily_report = None
                report.form_code = f"A802-{report_date.isoformat()}"
                report.save()
                QuerySet.delete(UnitReportStatusEvent.objects.filter(report_version=report))
                QuerySet.delete(
                    DisciplineSubReportLabor.objects.filter(sub_report=report).exclude(
                        job_title="A802-CONTROL-LABOR"
                    )
                )
                QuerySet.delete(
                    DisciplineSubReportMaterial.objects.filter(sub_report=report).exclude(
                        material_description="A802-CONTROL-MATERIAL"
                    )
                )
                QuerySet.delete(
                    DisciplineSubReportActivity.objects.filter(sub_report=report).exclude(
                        activity_description="A802-CONTROL-ACTIVITY"
                    )
                )
            if with_control:
                if not report.labor_entries.filter(is_deleted=False).exists():
                    DisciplineSubReportLabor.objects.create(
                        sub_report=report,
                        labor_category="direct",
                        job_title="A802-CONTROL-LABOR",
                        present_count=2,
                        leave_count=0,
                        overtime_hours=Decimal("0"),
                        contractor_ref=stakeholder,
                    )
                if not report.material_entries.filter(is_deleted=False).exists():
                    DisciplineSubReportMaterial.objects.create(
                        sub_report=report,
                        material_description="A802-CONTROL-MATERIAL",
                        quantity=Decimal("5.00"),
                        unit="kg",
                        transaction_type="consumption",
                        consumption_location="Yard",
                    )
                if not report.activities.filter(is_deleted=False).exists():
                    DisciplineSubReportActivity.objects.create(
                        sub_report=report,
                        row_number=1,
                        shift="shift_1",
                        crew_name="CONTROL",
                        activity_description="A802-CONTROL-ACTIVITY",
                        activity_ref=activity,
                        quantity=Decimal("1.00"),
                        unit="m3",
                        contractor_ref=stakeholder,
                    )
            return report

        ensure_draft(US1_REPORT_ID, US1_DATE, with_control=True)
        ensure_draft(US2_REPORT_ID, US2_DATE, with_control=True)
        # US3 also needs at least one activity/labor row so submit/approve is allowed.
        ensure_draft(US3_REPORT_ID, US3_DATE, with_control=True)

        self.stdout.write(
            self.style.SUCCESS(
                f"Seeded {A8_PROJECT_CODE} project={project.id} "
                f"us1={US1_REPORT_ID} us2={US2_REPORT_ID} us3={US3_REPORT_ID}"
            )
        )
