import io
from datetime import date
from decimal import Decimal
from uuid import uuid4
import openpyxl
import pytest
from rest_framework import status

from common.reporting_units import SpecialtyUnit
from sub_reports.models import (
    DisciplineSubReport,
    DisciplineSubReportActivity,
    SubReportStatus,
)
from sub_reports.shiraz_subreport_excel import ShirazSubReportExcelBuilder


@pytest.fixture
def civil_sub_report(project, user):
    lid = uuid4()
    sr = DisciplineSubReport.objects.create(
        project=project,
        created_by=user,
        unit=SpecialtyUnit.BUILDINGS,
        discipline='civil',
        report_date=date(2025, 2, 2),
        status=SubReportStatus.DRAFT,
        lineage_id=lid,
        version_number=1,
        is_current=True,
        weather_condition='clear',
    )
    DisciplineSubReportActivity.objects.create(
        sub_report=sr,
        row_number=1,
        shift='1',
        foreman_count=2,
        worker_count=10,
        parcel='۱۰',
        block='۳۲',
        floor='۳',
        activity_description='اجرای سازه 3D پنل و دیوار داخلی',
        unit='متر مربع',
        quantity=Decimal('150.00'),
    )
    DisciplineSubReportActivity.objects.create(
        sub_report=sr,
        row_number=2,
        shift='1',
        foreman_count=1,
        worker_count=4,
        parcel='۱۰',
        block='۳۳',
        floor='۲',
        activity_description='نصب وال‌پست جان‌پناه بام',
        unit='شاخه',
        quantity=Decimal('24.00'),
    )
    return sr


@pytest.fixture
def electrical_sub_report(project, user):
    lid = uuid4()
    sr = DisciplineSubReport.objects.create(
        project=project,
        created_by=user,
        unit=SpecialtyUnit.ELECTRICAL,
        discipline='electrical',
        report_date=date(2025, 2, 2),
        status=SubReportStatus.DRAFT,
        lineage_id=lid,
        version_number=1,
        is_current=True,
        weather_condition='clear',
    )
    DisciplineSubReportActivity.objects.create(
        sub_report=sr,
        row_number=1,
        shift='1',
        foreman_count=1,
        worker_count=3,
        block='۳۲',
        floor='۴',
        activity_description='لوله‌گذاری روشنایی سقف و نصب قوطی کلید',
        unit='متر طول',
        quantity=Decimal('280.00'),
    )
    return sr


@pytest.mark.django_db
class TestShirazSubReportExcel:

    def test_file5_repeats_column_headings_and_wraps_long_bilingual_activity(self, civil_sub_report):
        activity = civil_sub_report.activities.order_by('row_number').first()
        description = 'شرح فعالیت اجرایی ' * 12 + '\n' + 'Long bilingual activity description ' * 8
        activity.activity_description = description
        activity.save(update_fields=['activity_description'])

        raw, _ = ShirazSubReportExcelBuilder(civil_sub_report).build()
        sheet = openpyxl.load_workbook(io.BytesIO(raw)).active

        assert sheet.print_title_rows == '$1:$8'
        assert sheet['I8'].value == 'شرح فعالیت'
        assert sheet['I9'].value == description
        assert sheet['I9'].alignment.wrap_text
        assert sheet.column_dimensions['I'].width <= 45
        assert sheet.row_dimensions[9].height > 31

    def test_canonical_electrical_unit_takes_precedence_over_legacy_civil_value(self, electrical_sub_report):
        electrical_sub_report.discipline = 'civil'
        data, filename = ShirazSubReportExcelBuilder(electrical_sub_report).build()
        ws = openpyxl.load_workbook(io.BytesIO(data)).active
        assert filename.startswith('electrical-subreport-')
        assert ws.max_column == 10
        assert all(cell.value not in ('قطعه', 'درصد اجرا') for cell in ws[7])

    def test_file5_print_settings_and_literal_formula_text(self, civil_sub_report):
        for row_number, qty in enumerate((0, Decimal('45.5'), 100, None), 10):
            DisciplineSubReportActivity.objects.create(
                sub_report=civil_sub_report,
                row_number=row_number,
                activity_description=f'  ={row_number}',
                quantity=qty,
                unit='متر',
            )
        raw, _ = ShirazSubReportExcelBuilder(civil_sub_report).build()
        ws = openpyxl.load_workbook(io.BytesIO(raw)).active
        assert ws.page_setup.fitToWidth == 1 and str(ws.page_setup.paperSize) == ws.PAPERSIZE_A4
        indexes = {row[8].value: row for row in ws.iter_rows(min_col=1, max_col=11)}
        for row_number, expected in enumerate((0, 45.5, 100, '*'), 10):
            row = indexes[f'  ={row_number}']
            assert row[8].data_type == 's'
            assert row[10].value == expected

    def test_header_uses_project_data_and_does_not_invent_missing_values(self, civil_sub_report):
        civil_sub_report.project.contractor = '=پیمانکار نمونه'
        civil_sub_report.weather_condition = ''
        civil_sub_report.form_code = ''
        civil_sub_report.revision_number = ''
        ws = openpyxl.load_workbook(io.BytesIO(ShirazSubReportExcelBuilder(civil_sub_report).build()[0])).active
        assert ws['A1'].value.startswith('=پیمانکار نمونه')
        assert ws['A1'].data_type == 's'
        assert 'پی‌چین' not in ws['A1'].value
        assert 'نامشخص' in ws['D3'].value
        assert 'ثبت نشده' in ws['G3'].value and 'ثبت نشده' in ws['J3'].value

    def test_null_values_and_formula_text_are_preserved(self, civil_sub_report):
        DisciplineSubReportActivity.objects.create(
            sub_report=civil_sub_report, row_number=3, shift='1',
            foreman_count=None, worker_count=None, activity_description='=2+2',
            unit='متر', quantity=None,
        )
        DisciplineSubReportActivity.objects.create(
            sub_report=civil_sub_report, row_number=4, shift='1',
            foreman_count=0, worker_count=0, activity_description='Zero quantity',
            unit='متر', quantity=0,
        )
        ws = openpyxl.load_workbook(io.BytesIO(ShirazSubReportExcelBuilder(civil_sub_report).build()[0]), data_only=False).active
        rows = {
            row[8].value: row
            for row in ws.iter_rows()
            if len(row) > 10 and row[8].value in ('=2+2', 'Zero quantity')
        }
        unknown, zero = rows['=2+2'], rows['Zero quantity']
        assert unknown[2].data_type == 's' and unknown[8].data_type == 's'
        assert unknown[3].value is None and unknown[4].value is None
        assert unknown[10].value == '*'
        assert zero[10].value == 0
        assert any(cell.data_type == 'f' and str(cell.value).startswith('=SUM(') for row in ws for cell in row)

    def test_contractor_is_kept_without_crew_name(self, civil_sub_report, user):
        from projects.models import Stakeholder
        contractor = Stakeholder.objects.create(project=civil_sub_report.project, name='پیمانکار نمونه', role='contractor', created_by=user)
        activity = civil_sub_report.activities.first()
        activity.contractor_ref = contractor
        activity.save(update_fields=['contractor_ref'])
        ws = openpyxl.load_workbook(io.BytesIO(ShirazSubReportExcelBuilder(civil_sub_report).build()[0])).active
        row = next(row for row in ws.iter_rows() if len(row) > 8 and row[8].value == activity.activity_description)
        assert 'پیمانکار نمونه' in row[2].value
        assert 'اکیپ' not in row[2].value

    def test_canonical_shift_is_readable_in_export(self, civil_sub_report):
        activity = civil_sub_report.activities.first()
        activity.shift = 'shift_1'
        activity.save(update_fields=['shift'])
        ws = openpyxl.load_workbook(io.BytesIO(ShirazSubReportExcelBuilder(civil_sub_report).build()[0])).active
        row = next(row for row in ws.iter_rows() if len(row) > 8 and row[8].value == activity.activity_description)
        assert row[1].value == 'شیفت ۱'

    def test_civil_subreport_file5_format(self, civil_sub_report):
        builder = ShirazSubReportExcelBuilder(civil_sub_report)
        excel_bytes, filename = builder.build()

        assert filename.startswith('civil-subreport-')
        assert filename.endswith('.xlsx')

        wb = openpyxl.load_workbook(io.BytesIO(excel_bytes), data_only=False)
        ws = wb.active

        # RTL orientation
        assert ws.sheet_view.rightToLeft is True

        # Header contains company and civil discipline
        title_val = str(ws['A1'].value)
        assert 'پی‌چین' not in title_val
        assert 'اجرای ابنیه' in title_val

        # Scan all cell contents
        cell_values = [cell.value for row in ws.iter_rows() for cell in row if cell.value is not None]
        all_text = ' '.join(str(v) for v in cell_values)

        # FILE 5 specific columns (parcel kept; execution % removed from unit activities)
        assert 'قطعه' in all_text
        assert 'درصد اجرا' not in all_text

        # Activity data
        assert 'اجرای سازه 3D پنل و دیوار داخلی' in all_text

        # Worker subtotal formulas
        formula_cells = [str(v) for v in cell_values if str(v).startswith('=SUM')]
        assert len(formula_cells) >= 2

    def test_electrical_subreport_file6_format(self, electrical_sub_report):
        builder = ShirazSubReportExcelBuilder(electrical_sub_report)
        excel_bytes, filename = builder.build()

        assert filename.startswith('electrical-subreport-')
        assert filename.endswith('.xlsx')

        wb = openpyxl.load_workbook(io.BytesIO(excel_bytes), data_only=False)
        ws = wb.active

        # Header contains electrical discipline
        title_val = str(ws['A1'].value)
        assert 'اجرای تأسیسات برقی' in title_val

        # Scan text
        cell_values = [cell.value for row in ws.iter_rows() for cell in row if cell.value is not None]
        all_text = ' '.join(str(v) for v in cell_values)

        # FILE 6 strictly omits parcel (قطعه) and execution percentage (درصد اجرا)
        assert 'درصد اجرا' not in all_text
        # Ensure column header for parcel is not present
        header_row_values = [cell.value for cell in ws[8]]
        assert 'قطعه' not in header_row_values
        assert 'درصد اجرا' not in header_row_values

        assert 'لوله‌گذاری روشنایی سقف و نصب قوطی کلید' in all_text

    def test_subreport_excel_endpoint_authorized(self, auth_client, civil_sub_report):
        url = f'/api/v1/projects/{civil_sub_report.project_id}/units/buildings/daily-reports/{civil_sub_report.id}/excel/'
        resp = auth_client.get(url)

        assert resp.status_code == status.HTTP_200_OK
        assert resp['Content-Type'] == 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        assert 'attachment; filename="civil-subreport-' in resp['Content-Disposition']

    def test_subreport_excel_endpoint_unauthenticated(self, api_client, civil_sub_report):
        url = f'/api/v1/projects/{civil_sub_report.project_id}/units/buildings/daily-reports/{civil_sub_report.id}/excel/'
        resp = api_client.get(url)
        assert resp.status_code == status.HTTP_401_UNAUTHORIZED
