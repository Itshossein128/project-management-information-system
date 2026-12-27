"""Tests for ExecutionLocation integration on Buildings (ابنیه) unit report activities, nested API, rollups, offline sync, and exports."""
from __future__ import annotations

import io
import subprocess
import uuid
from datetime import date

import openpyxl
import pytest
from django.utils import timezone

from common.reporting_units import SpecialtyUnit
from field_reports.models import DailyReport, DailyReportActivity
from field_reports.pdf import _fa
from field_reports.services.daily_report_aggregation import rebuild_daily_report_summary
from projects.models import ExecutionLocation, ExecutionLocationType, Project, Stakeholder
from sub_reports.models import (
    DisciplineSubReport,
    DisciplineSubReportActivity,
    SubReportStatus,
)
from sub_reports.pdf import generate_unit_report_pdf
from sub_reports.serializers import SubReportActivitySerializer, UnitReportActivitySectionSerializer
from sub_reports.services.offline_sync import dispatch_operations
from sub_reports.services.section_validation import (
    SectionContractError,
    update_activity_row,
    validate_activity_rows,
)
from sub_reports.shiraz_subreport_excel import ShirazSubReportExcelBuilder


pytestmark = pytest.mark.django_db


def _activities_url(project_id, unit, report_id, row_id=None) -> str:
    base = f'/api/v1/projects/{project_id}/units/{unit}/daily-reports/{report_id}/activities/'
    return f'{base}{row_id}/' if row_id else base


def _unit_report_url(project_id, unit, report_id) -> str:
    return f'/api/v1/projects/{project_id}/units/{unit}/daily-reports/{report_id}/'


def _locations_url(project_id, loc_id=None) -> str:
    base = f'/api/v1/projects/{project_id}/execution-locations/'
    return f'{base}{loc_id}/' if loc_id else base


@pytest.fixture
def buildings_report(db, project, user):
    return DisciplineSubReport.objects.create(
        project=project,
        report_date=date(2025, 4, 15),
        unit=SpecialtyUnit.BUILDINGS,
        discipline='civil',
        status=SubReportStatus.DRAFT,
        lineage_id=uuid.uuid4(),
        version_number=1,
        is_current=True,
        created_by=user,
    )


@pytest.fixture
def electrical_report(db, project, user):
    return DisciplineSubReport.objects.create(
        project=project,
        report_date=date(2025, 4, 15),
        unit=SpecialtyUnit.ELECTRICAL,
        discipline='electrical',
        status=SubReportStatus.DRAFT,
        lineage_id=uuid.uuid4(),
        version_number=1,
        is_current=True,
        created_by=user,
    )


@pytest.fixture
def contractor(db, project, user):
    return Stakeholder.objects.create(
        project=project,
        name='پیمانکار ابنیه نمونه',
        role='contractor',
        created_by=user,
    )


@pytest.fixture
def active_activity(db, activity, approved_measurement):
    activity.status = 'in_progress'
    activity.is_deleted = False
    activity.save()
    return activity


@pytest.fixture
def location_tree(db, project, user):
    parcel = ExecutionLocation.objects.create(
        project=project,
        code='P10',
        name='قطعه ۱۰',
        location_type=ExecutionLocationType.PARCEL,
        created_by=user,
    )
    block = ExecutionLocation.objects.create(
        project=project,
        parent=parcel,
        code='B32',
        name='بلوک ۳۲',
        location_type=ExecutionLocationType.BLOCK,
        created_by=user,
    )
    floor = ExecutionLocation.objects.create(
        project=project,
        parent=block,
        code='F02',
        name='طبقه دوم',
        location_type=ExecutionLocationType.FLOOR,
        elevation='+6.40 m',
        created_by=user,
    )
    zone = ExecutionLocation.objects.create(
        project=project,
        parent=floor,
        code='Z-N',
        name='زون شمالی',
        location_type=ExecutionLocationType.ZONE,
        grid_axis='A-C / 1-4',
        created_by=user,
    )
    return {'parcel': parcel, 'block': block, 'floor': floor, 'zone': zone}


class TestBuildingsActivityExecutionLocation:
    def test_create_activity_with_leaf_location_auto_derives_spatial_fields(
        self, buildings_report, active_activity, contractor, location_tree
    ):
        saved = validate_activity_rows(
            buildings_report,
            [
                {
                    'shift': 'shift_1',
                    'activity_ref': str(active_activity.id),
                    'activity_description': 'آرماتوربندی سقف',
                    'contractor_ref': str(contractor.id),
                    'foreman_count': 1,
                    'worker_count': 4,
                    'execution_location_ref': str(location_tree['zone'].id),
                    'quantity': '12.5',
                    'unit': 'm2',
                    'notes': 'کنار ستون C4',
                }
            ],
        )
        assert len(saved) == 1
        row = saved[0]
        assert row.execution_location_ref_id == location_tree['zone'].id
        assert row.parcel == 'قطعه ۱۰'
        assert row.block == 'بلوک ۳۲'
        assert row.floor == 'طبقه دوم'
        assert row.zone == 'زون شمالی'
        assert row.execution_location_path_snapshot == 'قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی'

        data = UnitReportActivitySectionSerializer(row).data
        assert data['execution_location_ref'] == str(location_tree['zone'].id)
        assert data['execution_location_code'] == 'Z-N'
        assert data['execution_location_path'] == 'قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی'
        assert data['execution_location_grid_axis'] == 'A-C / 1-4'
        assert data['execution_location_is_active'] is True

    def test_create_activity_at_intermediate_level_block(
        self, buildings_report, active_activity, contractor, location_tree
    ):
        saved = validate_activity_rows(
            buildings_report,
            [
                {
                    'shift': 'shift_1',
                    'activity_ref': str(active_activity.id),
                    'activity_description': 'گودبرداری کل بلوک',
                    'contractor_ref': str(contractor.id),
                    'execution_location_ref': str(location_tree['block'].id),
                }
            ],
        )
        row = saved[0]
        assert row.parcel == 'قطعه ۱۰'
        assert row.block == 'بلوک ۳۲'
        assert row.floor is None
        assert row.zone is None

    def test_partial_update_omitting_link_enforces_canonical_spatial_and_clear_resets(
        self, auth_client, buildings_report, active_activity, contractor, location_tree
    ):
        # Create linked activity row via REST endpoint
        r_create = auth_client.post(
            _activities_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'shift': 'shift_1',
                'activity_ref': str(active_activity.id),
                'contractor_ref': str(contractor.id),
                'execution_location_ref': str(location_tree['zone'].id),
                'notes': 'initial',
            },
            format='json',
        )
        assert r_create.status_code == 201, r_create.data
        row_id = r_create.data[0]['id']

        # Partial update omitting execution_location_ref while attempting to spoof parcel/block
        r_patch = auth_client.patch(
            _activities_url(buildings_report.project_id, 'buildings', buildings_report.id, row_id),
            {'notes': 'edited', 'parcel': 'SPOOFED', 'block': 'HACK'},
            format='json',
        )
        assert r_patch.status_code == 200, r_patch.data
        assert r_patch.data['notes'] == 'edited'
        assert r_patch.data['parcel'] == 'قطعه ۱۰'
        assert r_patch.data['block'] == 'بلوک ۳۲'
        assert r_patch.data['floor'] == 'طبقه دوم'
        assert r_patch.data['zone'] == 'زون شمالی'

        # Explicit clear (execution_location_ref: null) clears stale derived spatial values
        r_clear = auth_client.patch(
            _activities_url(buildings_report.project_id, 'buildings', buildings_report.id, row_id),
            {'execution_location_ref': None},
            format='json',
        )
        assert r_clear.status_code == 200, r_clear.data
        assert r_clear.data['execution_location_ref'] is None
        assert r_clear.data['execution_location_path'] is None
        assert r_clear.data['parcel'] is None
        assert r_clear.data['block'] is None
        assert r_clear.data['floor'] is None
        assert r_clear.data['zone'] is None

    def test_nested_unit_report_patch_validates_and_preserves_locations_and_legacy_rows(
        self, auth_client, buildings_report, active_activity, contractor, location_tree, user
    ):
        zone = location_tree['zone']
        # 1. Nested replacement with valid structured location + legacy free-text row
        r_valid = auth_client.patch(
            _unit_report_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'activities': [
                    {
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_description': 'قالب‌بندی با موقعیت',
                        'activity_ref': str(active_activity.id),
                        'execution_location_ref': str(zone.id),
                        'parcel': 'SPOOFED',
                    },
                    {
                        'row_number': 2,
                        'shift': 'shift_1',
                        'activity_description': 'دیوارچینی قدیم',
                        'parcel': 'قطعه ۵',
                        'block': 'بلوک قدیم',
                        'floor': 'همکف',
                        'zone': 'غربی',
                    },
                ],
            },
            format='json',
        )
        assert r_valid.status_code == 200, r_valid.data
        rows = list(buildings_report.activities.filter(is_deleted=False).order_by('row_number'))
        assert len(rows) == 2
        assert rows[0].execution_location_ref_id == zone.id
        assert rows[0].parcel == 'قطعه ۱۰'  # canonical derived, not SPOOFED
        assert rows[0].block == 'بلوک ۳۲'
        assert rows[0].execution_location_path_snapshot == 'قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی'
        assert rows[1].execution_location_ref_id is None
        assert rows[1].parcel == 'قطعه ۵'
        assert rows[1].zone == 'غربی'

        # SubReportActivitySerializer serializes canonical execution_location_* metadata
        ser_data = SubReportActivitySerializer(rows[0]).data
        assert ser_data['execution_location_path'] == 'قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی'
        assert ser_data['execution_location_code'] == 'Z-N'

        # 2. Deactivate zone; nested replacement keeping unchanged inactive zone succeeds
        zone.is_active = False
        zone.save(update_fields=['is_active'])
        r_keep_inactive = auth_client.patch(
            _unit_report_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'activities': [
                    {
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_description': 'قالب‌بندی اصلاح‌شده',
                        'execution_location_ref': str(zone.id),
                    },
                ],
            },
            format='json',
        )
        assert r_keep_inactive.status_code == 200, r_keep_inactive.data

        # 3. Newly referencing a different inactive location in nested replacement is rejected
        other_inactive = ExecutionLocation.objects.create(
            project=buildings_report.project,
            code='Z-INACT',
            name='زون غیرفعال جدید',
            location_type=ExecutionLocationType.ZONE,
            is_active=False,
            created_by=user,
        )
        r_reject_inactive = auth_client.patch(
            _unit_report_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'activities': [
                    {
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_description': 'تلاش نامعتبر',
                        'execution_location_ref': str(other_inactive.id),
                    },
                ],
            },
            format='json',
        )
        assert r_reject_inactive.status_code == 400
        assert r_reject_inactive.data['error']['code'] == 'location_inactive'

        # 4. Foreign project location in nested replacement is rejected
        foreign_project = Project.objects.create(
            project_code='PRJ-NESTED-FOR',
            project_name='Foreign Nested',
            employer='Employer',
        )
        foreign_loc = ExecutionLocation.objects.create(
            project=foreign_project,
            code='FL1',
            name='Foreign',
            location_type=ExecutionLocationType.ZONE,
            created_by=user,
        )
        r_reject_foreign = auth_client.patch(
            _unit_report_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'activities': [
                    {
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_description': 'خارج از پروژه',
                        'execution_location_ref': str(foreign_loc.id),
                    },
                ],
            },
            format='json',
        )
        assert r_reject_foreign.status_code == 400
        assert r_reject_foreign.data['error']['code'] == 'location_not_in_project_scope'

    def test_rejects_foreign_project_location_and_localizes_bilingual_422(
        self, auth_client, buildings_report, active_activity, contractor, user
    ):
        foreign_project = Project.objects.create(
            project_code='PRJ-OTHER-SUB',
            project_name='Foreign',
            employer='Employer',
        )
        foreign_loc = ExecutionLocation.objects.create(
            project=foreign_project,
            code='F-LOC',
            name='Foreign Zone',
            location_type=ExecutionLocationType.ZONE,
            created_by=user,
        )

        # English 422 response
        r_en = auth_client.post(
            _activities_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'shift': 'shift_1',
                'activity_ref': str(active_activity.id),
                'contractor_ref': str(contractor.id),
                'execution_location_ref': str(foreign_loc.id),
            },
            format='json',
            HTTP_ACCEPT_LANGUAGE='en',
        )
        assert r_en.status_code == 422
        assert r_en.data['error']['code'] == 'location_not_in_project_scope'
        assert 'does not belong to this project' in r_en.data['error']['message'].lower()

        # Persian 422 response
        r_fa = auth_client.post(
            _activities_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'shift': 'shift_1',
                'activity_ref': str(active_activity.id),
                'contractor_ref': str(contractor.id),
                'execution_location_ref': str(foreign_loc.id),
            },
            format='json',
            HTTP_ACCEPT_LANGUAGE='fa',
        )
        assert r_fa.status_code == 422
        assert r_fa.data['error']['code'] == 'location_not_in_project_scope'
        assert 'پروژه' in r_fa.data['error']['message']

    def test_rejects_inactive_location_on_create_but_allows_editing_existing_row(
        self, buildings_report, active_activity, contractor, location_tree
    ):
        zone = location_tree['zone']
        # Create while active
        row = validate_activity_rows(
            buildings_report,
            [
                {
                    'shift': 'shift_1',
                    'activity_ref': str(active_activity.id),
                    'contractor_ref': str(contractor.id),
                    'execution_location_ref': str(zone.id),
                    'notes': 'initial',
                }
            ],
        )[0]

        # Deactivate parent block -> zone becomes effectively inactive
        block = location_tree['block']
        block.is_active = False
        block.save(update_fields=['is_active'])

        # New row cannot select inactive zone
        with pytest.raises(SectionContractError) as exc:
            validate_activity_rows(
                buildings_report,
                [
                    {
                        'shift': 'shift_1',
                        'activity_ref': str(active_activity.id),
                        'contractor_ref': str(contractor.id),
                        'execution_location_ref': str(zone.id),
                    }
                ],
            )
        assert 'location_inactive' in exc.value.codes

        # Existing historical row can still update notes while keeping its deactivated location
        updated = update_activity_row(
            buildings_report,
            row,
            {'notes': 'updated note', 'execution_location_ref': str(zone.id)},
        )
        assert updated.notes == 'updated note'
        assert updated.execution_location_ref_id == zone.id
        data = UnitReportActivitySectionSerializer(updated).data
        assert data['execution_location_is_active'] is False
        assert data['execution_location_path'] == 'قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی'

    def test_execution_units_support_structured_location_and_non_execution_units_reject(
        self, auth_client, project, user, electrical_report, active_activity, contractor, location_tree
    ):
        mechanical_report = DisciplineSubReport.objects.create(
            project=project,
            report_date=date(2025, 4, 15),
            unit=SpecialtyUnit.MECHANICAL,
            discipline='mechanical',
            status=SubReportStatus.DRAFT,
            lineage_id=uuid.uuid4(),
            version_number=1,
            is_current=True,
            created_by=user,
        )
        machinery_report = DisciplineSubReport.objects.create(
            project=project,
            report_date=date(2025, 4, 15),
            unit=SpecialtyUnit.MACHINERY,
            discipline='mechanical',
            status=SubReportStatus.DRAFT,
            lineage_id=uuid.uuid4(),
            version_number=1,
            is_current=True,
            created_by=user,
        )

        # Electrical and Mechanical units match Buildings: accept execution_location_ref + location_detail
        for unit_slug, report in (
            ('electrical', electrical_report),
            ('mechanical', mechanical_report),
        ):
            r_structured = auth_client.post(
                _activities_url(report.project_id, unit_slug, report.id),
                {
                    'shift': 'shift_1',
                    'activity_ref': str(active_activity.id),
                    'contractor_ref': str(contractor.id),
                    'execution_location_ref': str(location_tree['zone'].id),
                    'location_detail': 'رایزر شرقی',
                },
                format='json',
            )
            assert r_structured.status_code == 201, r_structured.data
            assert r_structured.data[0]['execution_location_ref'] == str(location_tree['zone'].id)
            assert r_structured.data[0]['parcel'] == 'قطعه ۱۰'
            assert r_structured.data[0]['block'] == 'بلوک ۳۲'
            assert r_structured.data[0]['floor'] == 'طبقه دوم'
            assert r_structured.data[0]['zone'] == 'زون شمالی'
            assert r_structured.data[0]['location_detail'] == 'رایزر شرقی'

        # Electrical unit still accepts legacy free-text block/floor/zone when execution_location_ref is omitted
        r_free = auth_client.post(
            _activities_url(electrical_report.project_id, 'electrical', electrical_report.id),
            {
                'shift': 'shift_1',
                'activity_ref': str(active_activity.id),
                'contractor_ref': str(contractor.id),
                'block': 'بلوک برق ۱',
                'floor': 'طبقه ۳',
                'zone': 'رایزر شرقی',
            },
            format='json',
        )
        assert r_free.status_code == 201, r_free.data
        assert r_free.data[0]['execution_location_ref'] is None
        assert r_free.data[0]['block'] == 'بلوک برق ۱'
        assert r_free.data[0]['floor'] == 'طبقه ۳'
        assert r_free.data[0]['zone'] == 'رایزر شرقی'

        # Non-execution units (e.g. machinery) still reject structured execution_location_ref
        r_rejected = auth_client.post(
            _activities_url(machinery_report.project_id, 'machinery', machinery_report.id),
            {
                'shift': 'shift_1',
                'activity_ref': str(active_activity.id),
                'contractor_ref': str(contractor.id),
                'execution_location_ref': str(location_tree['zone'].id),
            },
            format='json',
            HTTP_ACCEPT_LANGUAGE='en',
        )
        assert r_rejected.status_code == 422
        assert r_rejected.data['error']['code'] == 'location_not_supported_for_unit'
        assert 'buildings' in r_rejected.data['error']['message'].lower()

    def test_ancestor_rename_syncs_draft_but_preserves_approved_history_and_export_values(
        self, auth_client, project, user, active_activity, contractor, location_tree
    ):
        # 1. Create an approved historical Buildings report on 2025-04-14
        approved_report = DisciplineSubReport.objects.create(
            project=project,
            report_date=date(2025, 4, 14),
            unit=SpecialtyUnit.BUILDINGS,
            discipline='civil',
            status=SubReportStatus.DRAFT,
            lineage_id=uuid.uuid4(),
            version_number=1,
            is_current=True,
            created_by=user,
        )
        approved_row = validate_activity_rows(
            approved_report,
            [
                {
                    'shift': 'shift_1',
                    'activity_ref': str(active_activity.id),
                    'activity_description': 'بتن‌ریزی تاییدشده',
                    'contractor_ref': str(contractor.id),
                    'execution_location_ref': str(location_tree['zone'].id),
                }
            ],
        )[0]
        # Legacy free-text row on the same approved report
        DisciplineSubReportActivity.objects.create(
            sub_report=approved_report,
            row_number=2,
            shift='shift_1',
            activity_ref=active_activity,
            contractor_ref=contractor,
            activity_description='دیوارچینی قدیم',
            parcel='قطعه ۵',
            block='بلوک قدیم',
            floor='همکف',
            zone='غربی',
        )
        approved_report.status = SubReportStatus.APPROVED
        approved_report.approved_at = timezone.now()
        approved_report.save(update_fields=['status', 'approved_at'])

        # 2. Create a draft Buildings report on 2025-04-15 referencing the same zone
        draft_report = DisciplineSubReport.objects.create(
            project=project,
            report_date=date(2025, 4, 15),
            unit=SpecialtyUnit.BUILDINGS,
            discipline='civil',
            status=SubReportStatus.DRAFT,
            lineage_id=uuid.uuid4(),
            version_number=1,
            is_current=True,
            created_by=user,
        )
        draft_row = validate_activity_rows(
            draft_report,
            [
                {
                    'shift': 'shift_1',
                    'activity_ref': str(active_activity.id),
                    'activity_description': 'قالب‌بندی پیش‌نویس',
                    'contractor_ref': str(contractor.id),
                    'execution_location_ref': str(location_tree['zone'].id),
                }
            ],
        )[0]

        # 3. Rename ancestor Block via API -> must sync draft row, NOT approved historical row!
        r_rename = auth_client.patch(
            _locations_url(project.id, location_tree['block'].id),
            {'name': 'بلوک ۳۲-جدید'},
            format='json',
        )
        assert r_rename.status_code == 200, r_rename.data

        draft_row.refresh_from_db()
        approved_row.refresh_from_db()

        # Draft row reflects updated ancestor across stored fields AND path snapshot
        assert draft_row.block == 'بلوک ۳۲-جدید'
        assert draft_row.execution_location_path_snapshot == 'قطعه ۱۰ › بلوک ۳۲-جدید › طبقه دوم › زون شمالی'
        draft_ser = UnitReportActivitySectionSerializer(draft_row).data
        assert draft_ser['execution_location_path'] == 'قطعه ۱۰ › بلوک ۳۲-جدید › طبقه دوم › زون شمالی'

        # Approved historical row preserves original block AND original path snapshot (zero mismatch!)
        assert approved_row.block == 'بلوک ۳۲'
        assert approved_row.execution_location_path_snapshot == 'قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی'
        approved_ser = UnitReportActivitySectionSerializer(approved_row).data
        assert approved_ser['execution_location_path'] == 'قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی'

        # 4. Daily report aggregation rollup asserts actual legacy + structured spatial values
        daily_report = DailyReport.objects.create(
            project=project,
            report_date=date(2025, 4, 14),
            created_by=user,
        )
        rebuild_daily_report_summary(
            project.id, date(2025, 4, 14), user=user, report=daily_report
        )
        agg_rows = list(
            DailyReportActivity.objects.filter(report=daily_report, is_deleted=False)
        )
        by_desc = {r.activity_description: r for r in agg_rows}
        assert 'بتن‌ریزی تاییدشده' in by_desc
        assert by_desc['بتن‌ریزی تاییدشده'].parcel == 'قطعه ۱۰'
        assert by_desc['بتن‌ریزی تاییدشده'].block == 'بلوک ۳۲'
        assert by_desc['بتن‌ریزی تاییدشده'].floor == 'طبقه دوم'
        assert by_desc['بتن‌ریزی تاییدشده'].zone == 'زون شمالی'
        assert 'دیوارچینی قدیم' in by_desc
        assert by_desc['دیوارچینی قدیم'].parcel == 'قطعه ۵'
        assert by_desc['دیوارچینی قدیم'].block == 'بلوک قدیم'
        assert by_desc['دیوارچینی قدیم'].floor == 'همکف'
        assert by_desc['دیوارچینی قدیم'].zone == 'غربی'

        # 5. Shiraz Excel retains BOTH parcel AND zone when both exist!
        excel_bytes, _filename = ShirazSubReportExcelBuilder(approved_report).build()
        ws = openpyxl.load_workbook(io.BytesIO(excel_bytes)).active
        excel_rows = {
            row[8].value: row
            for row in ws.iter_rows(min_row=9, max_col=11)
            if row[8].value
        }
        structured_excel = excel_rows['بتن‌ریزی تاییدشده']
        assert structured_excel[5].value == 'قطعه ۱۰ / زون شمالی'  # parcel AND zone retained
        assert structured_excel[6].value == 'بلوک ۳۲'
        assert structured_excel[7].value == 'طبقه دوم'

        legacy_excel = excel_rows['دیوارچینی قدیم']
        assert legacy_excel[5].value == 'قطعه ۵ / غربی'
        assert legacy_excel[6].value == 'بلوک قدیم'
        assert legacy_excel[7].value == 'همکف'

        # 6. PDF exports succeed in both fa and en with actual location data
        pdf_fa, pdf_name_fa = generate_unit_report_pdf(approved_report, language='fa')
        assert pdf_fa.startswith(b'%PDF') and len(pdf_fa) > 1000
        assert pdf_name_fa.endswith('.pdf')
        pdf_en, _ = generate_unit_report_pdf(approved_report, language='en')
        assert pdf_en.startswith(b'%PDF') and len(pdf_en) > 1000

    def test_offline_sync_activity_create_update_and_reconnect_validation(
        self, project, user, buildings_report, active_activity, contractor, location_tree
    ):
        zone = location_tree['zone']
        op_create_id = str(uuid.uuid4())
        op_update_id = str(uuid.uuid4())
        client_row_id = str(uuid.uuid4())

        # 1. Queued create + update replay returns canonical location metadata
        sync_resp = dispatch_operations(
            project=project,
            actor=user,
            body={
                'contract_version': 2,
                'operations': [
                    {
                        'operation_id': op_create_id,
                        'local_report_id': str(buildings_report.id),
                        'scope': {
                            'kind': 'unit',
                            'unit': SpecialtyUnit.BUILDINGS,
                            'report_id': str(buildings_report.id),
                        },
                        'action': 'create',
                        'target': {'kind': 'activity', 'client_id': client_row_id},
                        'payload': {
                            'shift': 'shift_1',
                            'activity_ref': str(active_activity.id),
                            'activity_description': 'ثبت آفلاین با موقعیت',
                            'contractor_ref': str(contractor.id),
                            'execution_location_ref': str(zone.id),
                            'notes': 'آفلاین ۱',
                        },
                    },
                    {
                        'operation_id': op_update_id,
                        'local_report_id': str(buildings_report.id),
                        'depends_on': [op_create_id],
                        'scope': {
                            'kind': 'unit',
                            'unit': SpecialtyUnit.BUILDINGS,
                            'report_id': str(buildings_report.id),
                        },
                        'action': 'update',
                        'target': {'kind': 'activity', 'client_id': client_row_id},
                        'payload': {'notes': 'آفلاین ۲'},
                    },
                ],
            },
        )
        assert len(sync_resp['synced_ids']) == 2, sync_resp
        create_res, update_res = sync_resp['results']
        assert create_res['outcome'] == 'success'
        assert create_res['location']['execution_location_ref'] == str(zone.id)
        assert create_res['location']['execution_location_code'] == 'Z-N'
        assert (
            create_res['location']['execution_location_path']
            == 'قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی'
        )
        assert create_res['location']['parcel'] == 'قطعه ۱۰'
        assert create_res['location']['zone'] == 'زون شمالی'

        assert update_res['outcome'] == 'success'
        assert update_res['location']['execution_location_ref'] == str(zone.id)
        assert update_res['location']['block'] == 'بلوک ۳۲'

        # 2. Deactivate parent block before reconnect -> queued create referencing zone is rejected!
        location_tree['block'].is_active = False
        location_tree['block'].save(update_fields=['is_active'])

        op_stale_create = str(uuid.uuid4())
        stale_resp = dispatch_operations(
            project=project,
            actor=user,
            body={
                'contract_version': 2,
                'operations': [
                    {
                        'operation_id': op_stale_create,
                        'local_report_id': str(buildings_report.id),
                        'scope': {
                            'kind': 'unit',
                            'unit': SpecialtyUnit.BUILDINGS,
                            'report_id': str(buildings_report.id),
                        },
                        'action': 'create',
                        'target': {'kind': 'activity', 'client_id': str(uuid.uuid4())},
                        'payload': {
                            'shift': 'shift_1',
                            'activity_ref': str(active_activity.id),
                            'contractor_ref': str(contractor.id),
                            'execution_location_ref': str(zone.id),
                        },
                    }
                ],
            },
        )
        assert stale_resp['synced_ids'] == []
        assert stale_resp['results'][0]['outcome'] == 'validation_error'
        assert stale_resp['results'][0]['error']['code'] == 'location_inactive'

    def test_nested_replacement_scopes_inactive_retention_strictly_to_same_row_and_rolls_back(
        self, auth_client, buildings_report, active_activity, location_tree, user
    ):
        zone_a = location_tree['zone']
        zone_b = ExecutionLocation.objects.create(
            project=buildings_report.project,
            parent=location_tree['floor'],
            code='Z-S',
            name='زون جنوبی',
            location_type=ExecutionLocationType.ZONE,
            created_by=user,
        )
        # Seed 2 existing rows: Row 1 on zone_a, Row 2 on zone_b
        r_seed = auth_client.patch(
            _unit_report_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'activities': [
                    {
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_description': 'ردیف اول',
                        'activity_ref': str(active_activity.id),
                        'execution_location_ref': str(zone_a.id),
                    },
                    {
                        'row_number': 2,
                        'shift': 'shift_1',
                        'activity_description': 'ردیف دوم',
                        'activity_ref': str(active_activity.id),
                        'execution_location_ref': str(zone_b.id),
                    },
                ],
            },
            format='json',
        )
        assert r_seed.status_code == 200, r_seed.data
        seeded = list(buildings_report.activities.filter(is_deleted=False).order_by('row_number'))
        row1, row2 = seeded[0], seeded[1]

        # Directly deactivate zone_a
        zone_a.is_active = False
        zone_a.save(update_fields=['is_active'])

        # 1. Keeping Row 1 on zone_a while changing Row 2 to zone_a is REJECTED atomically
        r_change_row2 = auth_client.patch(
            _unit_report_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'activities': [
                    {
                        'id': str(row1.id),
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_description': 'ردیف اول حفظ‌شده',
                        'execution_location_ref': str(zone_a.id),
                    },
                    {
                        'id': str(row2.id),
                        'row_number': 2,
                        'shift': 'shift_1',
                        'activity_description': 'ردیف دوم تغییریافته به غیرفعال',
                        'execution_location_ref': str(zone_a.id),
                    },
                ],
            },
            format='json',
        )
        assert r_change_row2.status_code == 400
        assert r_change_row2.data['error']['code'] == 'location_inactive'
        # Atomicity check: original 2 rows remain intact and un-mutated
        after_fail = list(buildings_report.activities.filter(is_deleted=False).order_by('row_number'))
        assert [r.id for r in after_fail] == [row1.id, row2.id]
        assert after_fail[1].execution_location_ref_id == zone_b.id

        # 2. Piggybacking row2's id onto row_number=1 is REJECTED
        r_piggyback = auth_client.patch(
            _unit_report_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'activities': [
                    {
                        'id': str(row2.id),
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_description': 'تلاش سوءاستفاده از شماره ردیف',
                        'execution_location_ref': str(zone_a.id),
                    },
                ],
            },
            format='json',
        )
        assert r_piggyback.status_code == 400
        assert r_piggyback.data['error']['code'] == 'location_inactive'

        # 3. Duplicating row_number=1 twice without id cannot claim row1 twice
        r_dup_claim = auth_client.patch(
            _unit_report_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'activities': [
                    {
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_description': 'اول',
                        'execution_location_ref': str(zone_a.id),
                    },
                    {
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_description': 'تکرار ردیف اول',
                        'execution_location_ref': str(zone_a.id),
                    },
                ],
            },
            format='json',
        )
        assert r_dup_claim.status_code == 400
        assert r_dup_claim.data['error']['code'] == 'location_inactive'

        # 4. Adding a brand-new Row 3 pointing to zone_a is REJECTED
        r_new_row = auth_client.patch(
            _unit_report_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'activities': [
                    {
                        'id': str(row1.id),
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_description': 'ردیف اول',
                        'execution_location_ref': str(zone_a.id),
                    },
                    {
                        'id': str(row2.id),
                        'row_number': 2,
                        'shift': 'shift_1',
                        'activity_description': 'ردیف دوم',
                        'execution_location_ref': str(zone_b.id),
                    },
                    {
                        'row_number': 3,
                        'shift': 'shift_1',
                        'activity_description': 'ردیف جدید روی غیرفعال',
                        'execution_location_ref': str(zone_a.id),
                    },
                ],
            },
            format='json',
        )
        assert r_new_row.status_code == 400
        assert r_new_row.data['error']['code'] == 'location_inactive'

        # 5. Same test with ancestor deactivation: reactivate zone_a, deactivate parent block
        zone_a.is_active = True
        zone_a.save(update_fields=['is_active'])
        location_tree['block'].is_active = False
        location_tree['block'].save(update_fields=['is_active'])

        # Preserving both Row 1 (zone_a) and Row 2 (zone_b) on their SAME existing links succeeds
        r_keep_ancestor_inactive = auth_client.patch(
            _unit_report_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'activities': [
                    {
                        'id': str(row1.id),
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_description': 'ردیف اول اصلاح توضیح',
                        'execution_location_ref': str(zone_a.id),
                    },
                    {
                        'id': str(row2.id),
                        'row_number': 2,
                        'shift': 'shift_1',
                        'activity_description': 'ردیف دوم اصلاح توضیح',
                        'execution_location_ref': str(zone_b.id),
                    },
                ],
            },
            format='json',
        )
        assert r_keep_ancestor_inactive.status_code == 200, r_keep_ancestor_inactive.data

        # Swapping Row 1 to zone_b (ancestor-inactive) is REJECTED
        current_rows = list(buildings_report.activities.filter(is_deleted=False).order_by('row_number'))
        r_swap_ancestor_inactive = auth_client.patch(
            _unit_report_url(buildings_report.project_id, 'buildings', buildings_report.id),
            {
                'activities': [
                    {
                        'id': str(current_rows[0].id),
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_description': 'تغییر به موقعیت با والد غیرفعال',
                        'execution_location_ref': str(zone_b.id),
                    },
                ],
            },
            format='json',
        )
        assert r_swap_ancestor_inactive.status_code == 400
        assert r_swap_ancestor_inactive.data['error']['code'] == 'location_inactive'

    def test_six_level_max_length_breadcrumb_survives_without_clipping_and_backfill_preserves_history(
        self, auth_client, project, user, buildings_report, active_activity, contractor
    ):
        # Build 6 levels (depth 0..5) near the 160-char ExecutionLocation.name limit => full path > 900 chars (> 500!)
        tier_specs = [
            (ExecutionLocationType.PARCEL, 'L0', 'قطعه-بزرگ-' + 'ا' * 145),
            (ExecutionLocationType.PHASE, 'L1', 'فاز-عملیاتی-' + 'ب' * 145),
            (ExecutionLocationType.BLOCK, 'L2', 'بلوک-اصلی-' + 'ج' * 145),
            (ExecutionLocationType.FLOOR, 'L3', 'طبقه-سازه-' + 'د' * 145),
            (ExecutionLocationType.ZONE, 'L4', 'زون-اجرایی-' + 'ه' * 145),
            (ExecutionLocationType.SPACE, 'L5', 'اتاق-برگزارکننده-نهایی-LEAF-999-' + 'و' * 125),
        ]
        nodes = []
        parent = None
        for ltype, code, name in tier_specs:
            node = ExecutionLocation.objects.create(
                project=project,
                parent=parent,
                code=code,
                name=name,
                location_type=ltype,
                created_by=user,
            )
            nodes.append(node)
            parent = node

        leaf = nodes[-1]
        expected_full_path = ' › '.join(n.name for n in nodes)
        assert len(expected_full_path) > 750

        # Save Buildings activity at 6th level leaf
        saved_row = validate_activity_rows(
            buildings_report,
            [
                {
                    'shift': 'shift_1',
                    'activity_ref': str(active_activity.id),
                    'activity_description': 'نازک‌کاری سطح ششم',
                    'contractor_ref': str(contractor.id),
                    'execution_location_ref': str(leaf.id),
                }
            ],
        )[0]
        assert saved_row.execution_location_path_snapshot == expected_full_path
        assert 'LEAF-999' in saved_row.execution_location_path_snapshot

        # Re-read & edit preserves full unclipped 6-level breadcrumb
        updated_row = update_activity_row(buildings_report, saved_row, {'notes': 'ویرایش توضیح'})
        ser = UnitReportActivitySectionSerializer(updated_row).data
        assert ser['execution_location_path'] == expected_full_path
        assert 'LEAF-999' in ser['execution_location_path']

        # Rename level 0 ancestor on draft -> syncs complete unclipped path (no 500-char clipping!)
        new_root_name = 'قطعه-ویرایش‌شده-' + 'ا' * 140
        r_rename = auth_client.patch(
            _locations_url(project.id, nodes[0].id),
            {'name': new_root_name},
            format='json',
        )
        assert r_rename.status_code == 200
        updated_row.refresh_from_db()
        assert updated_row.execution_location_path_snapshot.startswith(new_root_name)
        assert 'LEAF-999' in updated_row.execution_location_path_snapshot
        assert len(updated_row.execution_location_path_snapshot) > 750

        # Verify 0024 backfill restores simulated 500-char clipped snapshot on approved verifiable row
        # and does NOT overwrite an approved diverged row
        from importlib import import_module
        from django.apps import apps as django_apps

        mig = import_module(
            'sub_reports.migrations.0024_activity_execution_location_path_snapshot_text'
        )
        buildings_report.status = SubReportStatus.APPROVED
        buildings_report.save(update_fields=['status'])
        DisciplineSubReportActivity.objects.filter(pk=updated_row.pk).update(
            execution_location_path_snapshot=updated_row.execution_location_path_snapshot[:500]
        )
        mig.backfill_execution_location_path_snapshots(django_apps, None)
        updated_row.refresh_from_db()
        assert 'LEAF-999' in updated_row.execution_location_path_snapshot
        assert len(updated_row.execution_location_path_snapshot) > 750

        # Now rename root AFTER approval -> snapshot diverges from live path; backfill must NOT overwrite approved history!
        approved_snapshot_before = updated_row.execution_location_path_snapshot
        nodes[0].name = 'قطعه-تغییریافته-بعد-تایید'
        nodes[0].save(update_fields=['name'])
        # Also create a legacy free-text row on the approved report
        legacy_row = DisciplineSubReportActivity.objects.create(
            sub_report=buildings_report,
            row_number=2,
            shift='shift_1',
            activity_ref=active_activity,
            contractor_ref=contractor,
            activity_description='ردیف قدیمی',
            parcel='قطعه ۱',
            block='بلوک الف',
            floor='طبقه ۲',
            zone='زون قدیم',
        )
        mig.backfill_execution_location_path_snapshots(django_apps, None)
        updated_row.refresh_from_db()
        legacy_row.refresh_from_db()
        assert updated_row.execution_location_path_snapshot == approved_snapshot_before
        assert legacy_row.execution_location_path_snapshot == ''
        assert legacy_row.parcel == 'قطعه ۱' and legacy_row.zone == 'زون قدیم'

    def test_pdf_renders_actual_structured_retired_and_legacy_location_values_bilingually(
        self, auth_client, project, user, active_activity, contractor
    ):
        # Create an active bilingual tree AND a retired tree
        p_en = ExecutionLocation.objects.create(
            project=project, code='EN-P1', name='Parcel Alpha',
            location_type=ExecutionLocationType.PARCEL, created_by=user,
        )
        b_en = ExecutionLocation.objects.create(
            project=project, parent=p_en, code='EN-B1', name='Block Bravo',
            location_type=ExecutionLocationType.BLOCK, created_by=user,
        )
        f_en = ExecutionLocation.objects.create(
            project=project, parent=b_en, code='EN-F1', name='Floor Two',
            location_type=ExecutionLocationType.FLOOR, created_by=user,
        )
        z_active = ExecutionLocation.objects.create(
            project=project, parent=f_en, code='EN-Z1', name='North Wing',
            location_type=ExecutionLocationType.ZONE, created_by=user,
        )

        p_fa = ExecutionLocation.objects.create(
            project=project, code='FA-P1', name='قطعه ده',
            location_type=ExecutionLocationType.PARCEL, created_by=user,
        )
        b_fa = ExecutionLocation.objects.create(
            project=project, parent=p_fa, code='FA-B1', name='بلوک سی',
            location_type=ExecutionLocationType.BLOCK, created_by=user,
        )
        z_retired = ExecutionLocation.objects.create(
            project=project, parent=b_fa, code='FA-Z1', name='زون بازنشسته',
            location_type=ExecutionLocationType.ZONE, created_by=user,
        )

        report = DisciplineSubReport.objects.create(
            project=project,
            report_date=date(2025, 4, 20),
            unit=SpecialtyUnit.BUILDINGS,
            discipline='civil',
            status=SubReportStatus.DRAFT,
            lineage_id=uuid.uuid4(),
            version_number=1,
            is_current=True,
            created_by=user,
        )
        validate_activity_rows(
            report,
            [
                {
                    'shift': 'shift_1',
                    'activity_ref': str(active_activity.id),
                    'activity_description': 'Active structured work',
                    'contractor_ref': str(contractor.id),
                    'execution_location_ref': str(z_active.id),
                },
                {
                    'shift': 'shift_1',
                    'activity_ref': str(active_activity.id),
                    'activity_description': 'Retired structured work',
                    'contractor_ref': str(contractor.id),
                    'execution_location_ref': str(z_retired.id),
                },
            ],
        )
        # Legacy free-text row
        DisciplineSubReportActivity.objects.create(
            sub_report=report,
            row_number=3,
            shift='shift_1',
            activity_ref=active_activity,
            contractor_ref=contractor,
            activity_description='Legacy text work',
            parcel='LegacyParcel5',
            block='LegacyBlock9',
            floor='LegacyFloor1',
            zone='LegacyZoneWest',
        )
        # Approve report, then retire z_retired AND rename b_fa -> approved PDF must retain original 'بلوک سی'!
        report.status = SubReportStatus.APPROVED
        report.approved_at = timezone.now()
        report.save(update_fields=['status', 'approved_at'])

        auth_client.patch(
            _locations_url(project.id, b_fa.id),
            {'name': 'بلوک تغییریافته بعد تایید'},
            format='json',
        )
        auth_client.patch(
            _locations_url(project.id, z_retired.id),
            {'is_active': False},
            format='json',
        )

        def _extract_pdf_text(pdf_bytes: bytes) -> str:
            import re
            import unicodedata

            proc = subprocess.run(
                ['pdftotext', '-', '-'],
                input=pdf_bytes,
                capture_output=True,
                check=True,
            )
            raw = proc.stdout.decode('utf-8')
            # pdftotext converts visual RTL glyphs back to logical reading order using
            # Arabic presentation forms; NFKC normalizes those glyphs back to canonical Persian/Latin.
            normalized = unicodedata.normalize('NFKC', raw)
            cleaned = re.sub(r'[\u200c\u200d\u200e\u200f\u202a-\u202e\u2066-\u2069]', '', normalized)
            return re.sub(r'\s+', ' ', cleaned)

        pdf_fa, _ = generate_unit_report_pdf(report, language='fa')
        text_fa = _extract_pdf_text(pdf_fa)
        pdf_en, _ = generate_unit_report_pdf(report, language='en')
        text_en = _extract_pdf_text(pdf_en)

        # Verify distinct language headers are rendered
        assert 'فعالیتهای اجرایی' in text_fa
        assert 'Executed activities' in text_en

        for lang_label, pdf_text in (('fa', text_fa), ('en', text_en)):
            # 1. Active structured location tiers actually rendered
            for token in ('Parcel', 'Alpha', 'Block', 'Bravo', 'Floor', 'Two', 'North', 'Wing'):
                assert token in pdf_text, f'[{lang_label}] Expected "{token}" in PDF text: {pdf_text}'
            # 2. Retired historical location preserves pre-rename approved path (not renamed block)
            for fa_word in ('قطعه', 'ده', 'بلوک', 'سی', 'زون', 'بازنشسته'):
                assert fa_word in pdf_text, f'[{lang_label}] Expected "{fa_word}" in PDF text: {pdf_text}'
            assert 'تغییریافته' not in pdf_text
            # 3. Legacy free-text location tiers actually rendered
            for legacy_token in ('LegacyParcel5', 'LegacyBlock9', 'LegacyFloor1', 'LegacyZoneWest'):
                assert legacy_token in pdf_text, f'[{lang_label}] Expected legacy "{legacy_token}" in PDF text'

