"""Tests for V3 (shift_hours omission on PATCH), V4 (multipart attachments), and V7/V8 (location_detail)."""
from __future__ import annotations

from datetime import date
from decimal import Decimal
from io import BytesIO
from unittest.mock import MagicMock, patch
from uuid import uuid4

import openpyxl
import pytest
from django.core.files.uploadedfile import SimpleUploadedFile
from PIL import Image
from rest_framework import status
from rest_framework.test import APIClient

from common.reporting_units import SpecialtyUnit
from field_reports.models import DailyReportActivity
from field_reports.services import daily_report_aggregation
from field_reports.services.daily_report_aggregation import rebuild_daily_report_summary
from projects.location_models import ExecutionLocation, ExecutionLocationType
from projects.models import Stakeholder
from sub_reports.models import (
    DisciplineSubReport,
    DisciplineSubReportActivity,
    SubReportStatus,
    SubcontractorLaborLedgerEntry,
    UnitReportAttachment,
)
from sub_reports.pdf import generate_unit_report_pdf
from sub_reports.shiraz_subreport_excel import ShirazSubReportExcelBuilder

pytestmark = pytest.mark.django_db

REPORT_DATE = date(2026, 11, 15)


def _png_bytes() -> bytes:
    buf = BytesIO()
    Image.new('RGB', (4, 4), color='red').save(buf, format='PNG')
    return buf.getvalue()


def _jpeg_bytes() -> bytes:
    buf = BytesIO()
    Image.new('RGB', (4, 4), color='blue').save(buf, format='JPEG')
    return buf.getvalue()


@pytest.fixture
def contractor(db, project, user):
    return Stakeholder.objects.create(
        project=project,
        name='Test Contractor Co',
        role='contractor',
        created_by=user,
    )


@pytest.fixture
def sched_activity(db, activity, approved_measurement):
    activity.status = 'in_progress'
    activity.is_deleted = False
    activity.save()
    return activity


@pytest.fixture
def buildings_report(db, project, user):
    return DisciplineSubReport.objects.create(
        project=project,
        report_date=REPORT_DATE,
        unit=SpecialtyUnit.BUILDINGS,
        discipline='civil',
        sub_discipline='CIVIL',
        lineage_id=uuid4(),
        version_number=1,
        is_current=True,
        status=SubReportStatus.DRAFT,
        created_by=user,
    )


@pytest.fixture
def execution_location(db, project, user):
    return ExecutionLocation.objects.create(
        project=project,
        code='BLK-A',
        name='Block A',
        location_type=ExecutionLocationType.BLOCK,
        is_active=True,
        created_by=user,
    )


# ---------------------------------------------------------------------------
# V3: Shift hours omission on PATCH preserves historical shift_hours & ledger
# ---------------------------------------------------------------------------


class TestShiftHoursOmissionPreservation:
    def test_row_patch_omitting_shift_hours_preserves_historical_value_and_ledger(
        self, auth_client, project_approver_client, project, buildings_report, sched_activity, contractor, approved_measurement,
    ):
        row = DisciplineSubReportActivity.objects.create(
            sub_report=buildings_report,
            row_number=1,
            shift='shift_1',
            activity_ref=sched_activity,
            activity_description='Historical shift activity',
            contractor_ref=contractor,
            foreman_count=1,
            worker_count=3,
            shift_hours=Decimal('10.50'),
            quantity=Decimal('5.0'),
            unit=approved_measurement.unit.unit_symbol,
        )
        patch_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{buildings_report.id}/activities/{row.id}/'
        res = auth_client.patch(patch_url, {'worker_count': 4}, format='json')
        assert res.status_code == status.HTTP_200_OK
        row.refresh_from_db()
        assert row.shift_hours == Decimal('10.50')
        assert row.worker_count == 4

        submit_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{buildings_report.id}/submit/'
        assert auth_client.post(submit_url, format='json').status_code == status.HTTP_200_OK

        approve_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{buildings_report.id}/approve/'
        assert project_approver_client.post(approve_url, format='json').status_code == status.HTTP_200_OK

        ledger = SubcontractorLaborLedgerEntry.objects.get(activity_row=row)
        assert ledger.shift_hours == Decimal('10.50')
        assert ledger.total_person_hours == Decimal('52.50')

    def test_nested_report_patch_omitting_shift_hours_preserves_historical_value(
        self, auth_client, project, buildings_report, sched_activity, contractor, approved_measurement,
    ):
        row = DisciplineSubReportActivity.objects.create(
            sub_report=buildings_report,
            row_number=1,
            shift='shift_1',
            activity_ref=sched_activity,
            activity_description='Historical nested activity',
            contractor_ref=contractor,
            foreman_count=2,
            worker_count=2,
            shift_hours=Decimal('11.00'),
            location_detail='قطعه شمالی',
            quantity=Decimal('4.0'),
            unit=approved_measurement.unit.unit_symbol,
        )
        report_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{buildings_report.id}/'
        res = auth_client.patch(
            report_url,
            {
                'activities': [
                    {
                        'id': str(row.id),
                        'row_number': 1,
                        'shift': 'shift_1',
                        'activity_ref': str(sched_activity.id),
                        'activity_description': 'Updated nested activity',
                        'contractor_ref': str(contractor.id),
                        'foreman_count': 2,
                        'worker_count': 3,
                        'quantity': '4.0',
                        'unit': approved_measurement.unit.unit_symbol,
                    }
                ]
            },
            format='json',
        )
        assert res.status_code == status.HTTP_200_OK
        new_row = buildings_report.activities.filter(is_deleted=False).get()
        assert new_row.shift_hours == Decimal('11.00')
        assert new_row.location_detail == 'قطعه شمالی'


# ---------------------------------------------------------------------------
# V4: Real multipart uploads of report-level and activity images
# ---------------------------------------------------------------------------


class TestMultipartAttachmentUploads:
    def test_multipart_report_level_and_activity_uploads(
        self, auth_client, project, buildings_report, sched_activity, approved_measurement,
    ):
        mock_s3 = MagicMock()
        mock_s3.generate_presigned_url.return_value = 'https://s3.local/presigned'
        url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{buildings_report.id}/attachments/'

        with patch('sub_reports.services.attachments.storage.s3_client', return_value=mock_s3):
            # 1. Report-level photo before any saved activity rows (empty row_id, Jalali capture_date)
            report_photo = SimpleUploadedFile('site.png', _png_bytes(), content_type='image/png')
            res_report = auth_client.post(
                url,
                {
                    'file': report_photo,
                    'row_kind': 'report',
                    'row_id': '',
                    'capture_date': '1405/08/24',
                    'work_front': 'North Wing',
                },
                format='multipart',
            )
            assert res_report.status_code == status.HTTP_201_CREATED, res_report.data
            assert res_report.data['row_kind'] == 'report'
            assert res_report.data['row_id'] == str(buildings_report.id)

            # 2. Activity-level JPEG upload with MIME parameter in content type
            act_row = DisciplineSubReportActivity.objects.create(
                sub_report=buildings_report,
                row_number=1,
                shift='shift_1',
                activity_ref=sched_activity,
                activity_description='Wall framing',
                quantity=Decimal('2.0'),
                unit=approved_measurement.unit.unit_symbol,
            )
            act_photo = SimpleUploadedFile('wall.jpg', _jpeg_bytes(), content_type='image/jpeg; charset=binary')
            res_act = auth_client.post(
                url,
                {
                    'file': act_photo,
                    'row_kind': 'activity',
                    'row_id': str(act_row.id),
                },
                format='multipart',
            )
            assert res_act.status_code == status.HTTP_201_CREATED, res_act.data
            assert res_act.data['row_kind'] == 'activity'
            assert res_act.data['row_id'] == str(act_row.id)

            # 3. Invalid capture_date returns 422 instead of 500
            bad_date_photo = SimpleUploadedFile('bad.png', _png_bytes(), content_type='image/png')
            res_bad_date = auth_client.post(
                url,
                {
                    'file': bad_date_photo,
                    'row_kind': 'report',
                    'capture_date': 'not-a-date',
                },
                format='multipart',
            )
            assert res_bad_date.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY
            assert res_bad_date.data['error']['code'] == 'invalid_capture_date'

        assert UnitReportAttachment.objects.filter(sub_report=buildings_report, is_deleted=False).count() == 2

    def test_attachment_upload_rejected_when_report_locked_or_unauthorized(
        self, auth_client, member, project, buildings_report,
    ):
        url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{buildings_report.id}/attachments/'
        api_client = APIClient()
        api_client.force_authenticate(user=member.user)
        photo = SimpleUploadedFile('site.png', _png_bytes(), content_type='image/png')
        res_perm = api_client.post(url, {'file': photo, 'row_kind': 'report'}, format='multipart')
        assert res_perm.status_code == status.HTTP_403_FORBIDDEN

        buildings_report.status = SubReportStatus.SUBMITTED
        buildings_report.save(update_fields=['status'])
        photo2 = SimpleUploadedFile('site2.png', _png_bytes(), content_type='image/png')
        res_locked = auth_client.post(url, {'file': photo2, 'row_kind': 'report'}, format='multipart')
        assert res_locked.status_code == status.HTTP_400_BAD_REQUEST
        assert res_locked.data['error']['code'] == 'unit_report_not_editable'
        assert not buildings_report.attachments.exists()


# ---------------------------------------------------------------------------
# V7 & V8: location_detail persistence, preservation, offline, clone, aggregation, exports
# ---------------------------------------------------------------------------


class TestLocationDetailLifecycle:
    def test_only_nonempty_location_extends_legacy_aggregation_fingerprint(self, buildings_report):
        row = DisciplineSubReportActivity.objects.create(
            sub_report=buildings_report, row_number=1, shift='shift_1',
            activity_description='Foundation', notes='Original note',
        )
        fingerprint = daily_report_aggregation.compute_aggregation_fingerprints
        with patch.object(daily_report_aggregation, '_source_digest',
                          wraps=daily_report_aggregation._source_digest) as digest:
            original = fingerprint(None, [buildings_report])
            activity = digest.call_args_list[0].args[0]['sub_reports'][0]['activities'][0]
            assert len(activity) == 14
            assert activity[-1] == row.notes

        row.location_detail = 'قطعه ۸'
        row.save(update_fields=['location_detail'])
        assert fingerprint(None, [buildings_report]) != original
        row.location_detail = ''
        row.save(update_fields=['location_detail'])
        assert fingerprint(None, [buildings_report]) == original

    def test_crud_defaults_max_length_and_independent_preservation_on_location_link(
        self, auth_client, project, buildings_report, sched_activity, contractor, approved_measurement, execution_location,
    ):
        list_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{buildings_report.id}/activities/'

        # 1. Default '' when omitted
        res_default = auth_client.post(
            list_url,
            {
                'shift': 'shift_1',
                'activity_ref': str(sched_activity.id),
                'activity_description': 'Default location_detail',
                'contractor_ref': str(contractor.id),
                'quantity': '1.0',
                'unit': approved_measurement.unit.unit_symbol,
            },
            format='json',
        )
        assert res_default.status_code == status.HTTP_201_CREATED
        assert res_default.data[0]['location_detail'] == ''

        # 2. > 120 chars rejected
        res_too_long = auth_client.post(
            list_url,
            {
                'shift': 'shift_1',
                'activity_ref': str(sched_activity.id),
                'activity_description': 'Too long location_detail',
                'contractor_ref': str(contractor.id),
                'location_detail': 'x' * 121,
                'quantity': '1.0',
                'unit': approved_measurement.unit.unit_symbol,
            },
            format='json',
        )
        assert res_too_long.status_code == status.HTTP_422_UNPROCESSABLE_ENTITY

        # 3. Create with manual location_detail, independent of zone/notes
        manual_text = 'بلوک ۲ طبقه ۳ واحد ۵ دیوار آشپزخانه'
        res_manual = auth_client.post(
            list_url,
            {
                'shift': 'shift_1',
                'activity_ref': str(sched_activity.id),
                'activity_description': 'Plastering',
                'contractor_ref': str(contractor.id),
                'zone': 'Zone North',
                'notes': 'Keep clean',
                'location_detail': manual_text,
                'quantity': '5.0',
                'unit': approved_measurement.unit.unit_symbol,
            },
            format='json',
        )
        assert res_manual.status_code == status.HTTP_201_CREATED
        row_id = res_manual.data[0]['id']
        assert res_manual.data[0]['location_detail'] == manual_text
        assert res_manual.data[0]['zone'] == 'Zone North'
        assert res_manual.data[0]['notes'] == 'Keep clean'

        # 4. Link structured execution_location_ref later without losing location_detail
        row_url = f'{list_url}{row_id}/'
        res_link = auth_client.patch(
            row_url,
            {'execution_location_ref': str(execution_location.id)},
            format='json',
        )
        assert res_link.status_code == status.HTTP_200_OK
        assert res_link.data['execution_location_ref'] == str(execution_location.id)
        assert res_link.data['execution_location_path']
        assert res_link.data['location_detail'] == manual_text

        # 5. Clearing execution_location_ref also preserves location_detail
        res_unlink = auth_client.patch(
            row_url,
            {'execution_location_ref': None},
            format='json',
        )
        assert res_unlink.status_code == status.HTTP_200_OK
        assert res_unlink.data['execution_location_ref'] is None
        assert res_unlink.data['location_detail'] == manual_text

    def test_offline_sync_v2_supports_location_detail(
        self, auth_client, project, buildings_report, sched_activity, contractor, approved_measurement, settings,
    ):
        settings.V2_OFFLINE_SYNC_ENABLED = True
        sync_url = f'/api/v1/projects/{project.id}/daily-reports/sync-operations/v2/'
        op_create = {
            'operation_id': str(uuid4()),
            'local_report_id': str(uuid4()),
            'scope': {'kind': 'unit', 'unit': 'buildings', 'report_date': str(REPORT_DATE), 'report_id': str(buildings_report.id)},
            'action': 'create',
            'target': {'kind': 'activity', 'client_id': 'c-loc-1'},
            'base_revision': None,
            'depends_on': [],
            'payload': {
                'shift': 'shift_1',
                'activity_ref': str(sched_activity.id),
                'activity_description': 'Offline brick work',
                'contractor_ref': str(contractor.id),
                'location_detail': 'طبقه همکف لابی',
                'quantity': '3.0',
                'unit': approved_measurement.unit.unit_symbol,
            },
        }
        res = auth_client.post(sync_url, {'contract_version': 2, 'operations': [op_create]}, format='json')
        assert res.status_code == status.HTTP_200_OK
        result = res.data['results'][0]
        assert result['outcome'] == 'success'
        assert result['location']['location_detail'] == 'طبقه همکف لابی'
        server_id = result['target']['server_id']
        assert DisciplineSubReportActivity.objects.get(pk=server_id).location_detail == 'طبقه همکف لابی'

    def test_correction_clone_aggregation_and_exports_preserve_location_detail(
        self, auth_client, project_approver_client, project, buildings_report, sched_activity, contractor, approved_measurement,
    ):
        row = DisciplineSubReportActivity.objects.create(
            sub_report=buildings_report,
            row_number=1,
            shift='shift_1',
            activity_ref=sched_activity,
            activity_description='Tiling',
            contractor_ref=contractor,
            location_detail='طبقه ۴ واحد غربی',
            quantity=Decimal('10.0'),
            unit=approved_measurement.unit.unit_symbol,
        )
        submit_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{buildings_report.id}/submit/'
        assert auth_client.post(submit_url, format='json').status_code == status.HTTP_200_OK

        # Consolidated DailyReport aggregation
        daily = rebuild_daily_report_summary(project.id, REPORT_DATE)
        derived_act = DailyReportActivity.objects.get(report=daily, source_sub_report=buildings_report)
        assert derived_act.location_detail == 'طبقه ۴ واحد غربی'

        # Unit report PDF & Excel export
        pdf_bytes, _ = generate_unit_report_pdf(buildings_report, language='fa')
        assert pdf_bytes.startswith(b'%PDF')
        excel_bytes, _ = ShirazSubReportExcelBuilder(buildings_report).build()
        wb = openpyxl.load_workbook(BytesIO(excel_bytes))
        ws = wb.active
        values = [cell.value for r in ws.iter_rows(values_only=False) for cell in r]
        assert 'طبقه ۴ واحد غربی' in values

        # Approve v1 and clone via /correct/
        approve_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{buildings_report.id}/approve/'
        assert project_approver_client.post(approve_url, format='json').status_code == status.HTTP_200_OK

        correct_url = f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{buildings_report.id}/correct/'
        res_correct = auth_client.post(correct_url, format='json')
        assert res_correct.status_code == status.HTTP_200_OK
        v2_id = res_correct.data['id']
        v2_row = DisciplineSubReportActivity.objects.get(sub_report_id=v2_id, is_deleted=False)
        assert v2_row.location_detail == 'طبقه ۴ واحد غربی'

        # Locked v1 remains immutable
        row.refresh_from_db()
        assert row.location_detail == 'طبقه ۴ واحد غربی'
        locked_patch = auth_client.patch(
            f'/api/v1/projects/{project.id}/units/buildings/daily-reports/{buildings_report.id}/activities/{row.id}/',
            {'location_detail': 'mutated'},
            format='json',
        )
        assert locked_patch.status_code == status.HTTP_400_BAD_REQUEST
