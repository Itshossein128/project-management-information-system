"""Tests for contractor management fixes, dossier checklist/versioning, contract assignment history, and activity export."""

from datetime import date, timedelta
from decimal import Decimal
from io import BytesIO

import pytest
from openpyxl import load_workbook

from contracts.models import ContractItem, ContractType
from field_reports.models import DailyReport, DailyReportActivity
from subcontractors.models import (
    DossierItemStatus,
    DossierSection,
    DossierStage,
    SubcontractorContractAssignment,
    SubcontractorDossierItem,
    SubcontractorWarning,
    WarningType,
)
from subcontractors.tests.a2_factory import (
    contract,
    grant,
    make_project,
    make_user,
    member_with_role,
    subcontractor,
)

BASE = '/api/v1/projects/{project_id}/subcontractors'


def _load_sheet(response):
    assert response.status_code == 200
    assert response['Cache-Control'] == 'private, no-store'
    book = load_workbook(BytesIO(response.content), read_only=True)
    try:
        sheet = book.active
        return sheet.title, list(sheet.values)
    finally:
        book.close()


@pytest.mark.django_db
def test_discipline_normalization_in_list_and_export_and_homonyms(api_client, user):
    project_a = make_project(user, 'A2-DISC-A', 'Discipline A')
    other_owner = make_user('a2-disc-b-owner', '+989120001001')
    project_b = make_project(other_owner, 'A2-DISC-B', 'Discipline B')

    s1 = subcontractor(project_a, user, 'کیان سازه')
    s1.discipline = 'کاشی و سرامیک'
    s1.save(update_fields=['discipline'])
    s2 = subcontractor(project_a, user, 'برق نوین')
    s2.discipline = 'تأسیسات برقی'
    s2.save(update_fields=['discipline'])
    s3 = subcontractor(project_a, user, 'كیان   سازه')
    s3.discipline = 'مکانیک'
    s3.save(update_fields=['discipline'])
    sb = subcontractor(project_b, other_owner, 'کیان سازه')
    sb.discipline = 'کاشی و سرامیک'
    sb.save(update_fields=['discipline'])

    reader = make_user('a2-disc-reader', '+989120001002')
    member = member_with_role(project_a, reader, ['view_contracts'])
    grant(member, 'export_subcontractors')
    api_client.force_authenticate(user=reader)

    url = f'{BASE.format(project_id=project_a.id)}/'
    # Arabic yeh/kaf + extra spaces must match Persian discipline in both list and export
    listed = api_client.get(url, {'discipline': '  كاشي   و  سراميك '})
    assert listed.status_code == 200
    assert [row['id'] for row in listed.data['results']] == [str(s1.id)]
    assert listed.data['count'] == 1

    _title, rows = _load_sheet(
        api_client.get(
            f'{BASE.format(project_id=project_a.id)}/export.xlsx',
            {'discipline': 'كاشي'},
            HTTP_ACCEPT_LANGUAGE='fa',
        ),
    )
    assert len(rows) == 2
    assert rows[1][0] == str(s1.id)

    # Homonym check finds same-project normalized matches only (never leaks project_b)
    homonyms = api_client.get(
        f'{BASE.format(project_id=project_a.id)}/homonyms/',
        {'company_name': '  کیان سازه '},
    )
    assert homonyms.status_code == 200
    assert homonyms.data['count'] == 2
    assert {item['id'] for item in homonyms.data['results']} == {str(s1.id), str(s3.id)}

    excluded = api_client.get(
        f'{BASE.format(project_id=project_a.id)}/homonyms/',
        {'company_name': 'کیان سازه', 'exclude_id': str(s1.id)},
    )
    assert excluded.status_code == 200
    assert [item['id'] for item in excluded.data['results']] == [str(s3.id)]

    # Ensure s2 is untouched
    assert s2.discipline == 'تأسیسات برقی'


@pytest.mark.django_db
def test_delete_check_and_soft_delete(api_client, user):
    project = make_project(user, 'A2-DEL', 'Delete Check')
    linked = contract(project, user, 'C-DEL-1')
    row = subcontractor(project, user, 'پیمانکار حذف', contract_row=linked)
    SubcontractorWarning.objects.create(
        subcontractor=row,
        warning_date=date(2025, 1, 10),
        warning_type=WarningType.WRITTEN,
        reason='اخطار باز جهت بررسی وابستگی پیش از حذف',
        issued_by=user,
        created_by=user,
        updated_by=user,
    )

    editor = make_user('a2-del-editor', '+989120001003')
    member_with_role(project, editor, ['view_contracts', 'edit_contracts'])
    viewer = make_user('a2-del-viewer', '+989120001004')
    member_with_role(project, viewer, ['view_contracts'])

    check_url = f'{BASE.format(project_id=project.id)}/{row.id}/delete-check/'
    detail_url = f'{BASE.format(project_id=project.id)}/{row.id}/'

    api_client.force_authenticate(user=viewer)
    assert api_client.get(check_url).status_code == 403
    assert api_client.delete(detail_url).status_code == 403

    api_client.force_authenticate(user=editor)
    check = api_client.get(check_url)
    assert check.status_code == 200
    assert check.data['has_linked_contract'] is True
    assert check.data['open_warnings_count'] == 1
    assert check.data['has_open_dependencies'] is True

    deleted = api_client.delete(detail_url)
    assert deleted.status_code == 204
    assert api_client.get(detail_url).status_code == 404
    assert api_client.get(f'{BASE.format(project_id=project.id)}/').data['count'] == 0


@pytest.mark.django_db
def test_server_side_activities_export_permissions_range_and_full_rows(api_client, user):
    project = make_project(user, 'A2-ACT-EXP', 'Activity Export')
    row = subcontractor(project, user, 'آرمان بتن')

    # Create 25 daily-report activities (> 20 preview limit) including a formula-injection description
    base_day = date(2025, 3, 1)
    for idx in range(25):
        report_day = base_day + timedelta(days=idx)
        report = DailyReport.objects.create(
            project=project,
            report_date=report_day,
            created_by=user,
            updated_by=user,
        )
        DailyReportActivity.objects.create(
            report=report,
            subcontractor_name='آرمان بتن',
            activity_description='=SUM(A1:A2)' if idx == 0 else f'بتن‌ریزی ردیف {idx + 1}',
            shift='morning',
            headcount=6,
            quantity=Decimal('12.5'),
            unit='m3',
        )

    for flags in ({'is_deleted': True}, {'is_current': False}):
        obsolete = DailyReport.objects.create(
            project=project, report_date=base_day + timedelta(days=30),
            created_by=user, updated_by=user, **flags,
        )
        DailyReportActivity.objects.create(
            report=obsolete, subcontractor_name=row.company_name,
            shift='morning', activity_description='Obsolete report',
        )

    no_export = make_user('a2-act-no-exp', '+989120001005')
    member_with_role(project, no_export, ['view_contracts'])
    exporter = make_user('a2-act-exp', '+989120001006')
    member = member_with_role(project, exporter, ['view_contracts'])
    grant(member, 'export_subcontractors')

    export_url = f'{BASE.format(project_id=project.id)}/{row.id}/activities/export.xlsx'

    api_client.force_authenticate(user=no_export)
    assert api_client.get(export_url).status_code == 403

    api_client.force_authenticate(user=exporter)
    # Reversed date range must fail with 400
    reversed_resp = api_client.get(
        export_url,
        {'from': '2025-03-20', 'to': '2025-03-10'},
        HTTP_ACCEPT_LANGUAGE='fa',
    )
    assert reversed_resp.status_code == 400
    assert reversed_resp.data['error']['code'] == 'invalid_date_range'

    preview = api_client.get(f'{BASE.format(project_id=project.id)}/{row.id}/').data['recent_activities']
    assert len(preview) == 20
    assert all(item['activity_description'] != 'Obsolete report' for item in preview)

    # Full export must contain all 25 rows (not truncated to 20)
    title_en, rows_en = _load_sheet(api_client.get(export_url, HTTP_ACCEPT_LANGUAGE='en'))
    assert title_en == 'Activities'
    assert rows_en[0] == ('Date', 'Shift', 'Zone', 'Block', 'Floor', 'Description', 'Headcount', 'Quantity', 'Unit')
    assert len(rows_en) == 26  # 1 header + 25 rows

    # Filtered range includes both boundary days and preserves formula sanitization
    title_fa, rows_fa = _load_sheet(
        api_client.get(
            export_url,
            {'from': '2025-03-01', 'to': '2025-03-05'},
            HTTP_ACCEPT_LANGUAGE='fa',
        ),
    )
    assert title_fa == 'فعالیت‌ها'
    assert len(rows_fa) == 6  # 1 header + 5 inclusive days
    # Formula description is stored safely as text, not evaluated formula
    descriptions = [r[5] for r in rows_fa[1:]]
    assert '=SUM(A1:A2)' in descriptions
    # Persian export uses Jalali dates (1403/12/...)
    assert str(rows_fa[1][0]).startswith('1403/')


@pytest.mark.django_db
def test_dossier_completeness_optional_exclusion_expiry_versioning_and_redaction(api_client, user):
    project_a = make_project(user, 'A2-DOSSIER-A', 'Dossier A')
    other_owner = make_user('a2-dossier-b-owner', '+989120001007')
    project_b = make_project(other_owner, 'A2-DOSSIER-B', 'Dossier B')

    sub_a = subcontractor(project_a, user, 'پیمانکار پرونده')
    sub_b = subcontractor(project_b, other_owner, 'پیمانکار دیگر')
    foreign_item = SubcontractorDossierItem.objects.create(
        project=project_b,
        subcontractor=sub_b,
        section=DossierSection.IDENTITY,
        stage=DossierStage.QUALIFICATION,
        title='مدرک پروژه ب',
        created_by=other_owner,
        updated_by=other_owner,
    )

    editor = make_user('a2-dossier-editor', '+989120001008')
    editor_member = member_with_role(project_a, editor, ['view_contracts', 'edit_contracts'])
    grant(editor_member, 'view_costs')

    basic_viewer = make_user('a2-dossier-viewer', '+989120001009')
    member_with_role(project_a, basic_viewer, ['view_contracts'])

    dossier_url = f'{BASE.format(project_id=project_a.id)}/{sub_a.id}/dossier/'
    init_url = f'{dossier_url}initialize/'
    items_url = f'{dossier_url}items/'

    api_client.force_authenticate(user=editor)

    # Empty dossier reports needs_configuration
    initial = api_client.get(dossier_url)
    assert initial.status_code == 200
    assert initial.data['summary']['overall_status'] == 'needs_configuration'
    assert initial.data['summary']['qualification']['status'] == 'needs_configuration'

    # Initialize default 5 items idempotently
    init1 = api_client.post(init_url, {}, format='json')
    assert init1.status_code == 201
    assert init1.data['created_count'] == 5
    init2 = api_client.post(init_url, {}, format='json')
    assert init2.status_code == 200
    assert init2.data['created_count'] == 0

    # Add a 4th required qualification item + 1 optional qualification item (D05 / US11)
    req4 = api_client.post(
        items_url,
        {
            'section': 'technical_capacity',
            'stage': 'qualification',
            'item_code': 'TECH-02',
            'title': 'فهرست تجهیزات کارگاهی',
            'is_required': True,
            'owner_unit': 'دفتر فنی',
        },
        format='json',
    )
    assert req4.status_code == 201
    opt = api_client.post(
        items_url,
        {
            'section': 'technical_capacity',
            'stage': 'qualification',
            'item_code': 'OPT-01',
            'title': 'گواهی ISO اختیاری',
            'is_required': False,
            'owner_unit': 'کیفیت',
        },
        format='json',
    )
    assert opt.status_code == 201

    # Validate 3 of the 4 required qualification items -> 75.0%, incomplete
    qual_items = [
        item for item in api_client.get(dossier_url).data['items']
        if item['stage'] == 'qualification' and item['is_required']
    ]
    assert len(qual_items) == 4
    future_date = (date.today() + timedelta(days=120)).isoformat()
    for item in qual_items[:3]:
        resp = api_client.patch(
            f"{items_url}{item['id']}/",
            {'document_ref': f"DOC-{item['item_code']}", 'expiry_date': future_date, 'status': 'valid'},
            format='json',
        )
        assert resp.status_code == 200

    # Mark optional item valid too -> denominator MUST stay 4, completion MUST stay 75.0%
    assert api_client.patch(
        f"{items_url}{opt.data['id']}/",
        {'document_ref': 'ISO-9001', 'status': 'valid'},
        format='json',
    ).status_code == 200

    mid = api_client.get(dossier_url).data['summary']['qualification']
    assert mid['required_total'] == 4
    assert mid['required_valid'] == 3
    assert mid['optional_total'] == 1
    assert mid['completion_pct'] == 75.0
    assert mid['is_complete'] is False
    assert len(mid['deficiencies']) == 1
    assert mid['deficiencies'][0]['id'] == qual_items[3]['id']

    # Marking deficient without reason fails with 400
    bad_def = api_client.patch(
        f"{items_url}{qual_items[3]['id']}/",
        {'status': 'deficient', 'deficiency_reason': '   '},
        format='json',
    )
    assert bad_def.status_code == 400

    # Complete the 4th required item -> 100%, complete
    assert api_client.patch(
        f"{items_url}{qual_items[3]['id']}/",
        {'document_ref': 'DOC-TECH-02', 'status': 'valid'},
        format='json',
    ).status_code == 200
    done = api_client.get(dossier_url).data['summary']['qualification']
    assert done['completion_pct'] == 100.0
    assert done['is_complete'] is True

    # Replace document on a valid item -> archives v1 + decision, bumps to v2, resets to pending_review (US12)
    replaced = api_client.patch(
        f"{items_url}{qual_items[0]['id']}/",
        {'document_ref': 'DOC-ID-01-V2', 'evidence_url': 'https://docs.local/id-v2.pdf'},
        format='json',
    )
    assert replaced.status_code == 200
    assert replaced.data['version'] == 2
    assert replaced.data['status'] == DossierItemStatus.PENDING_REVIEW
    assert len(replaced.data['versions']) == 1
    assert replaced.data['versions'][0]['version'] == 1
    assert replaced.data['versions'][0]['status'] == DossierItemStatus.VALID
    assert replaced.data['versions'][0]['document_ref'] == f"DOC-{qual_items[0]['item_code']}"

    # Expiry check: mark v2 valid with a past expiry date -> effective_status is 'expired' and not complete (T14)
    past_date = (date.today() - timedelta(days=2)).isoformat()
    SubcontractorDossierItem.objects.filter(pk=qual_items[0]['id']).update(
        status=DossierItemStatus.VALID,
        expiry_date=past_date,
    )
    after_expiry = api_client.get(dossier_url).data
    expired_item = next(i for i in after_expiry['items'] if i['id'] == qual_items[0]['id'])
    assert expired_item['effective_status'] == DossierItemStatus.EXPIRED
    assert after_expiry['summary']['qualification']['is_complete'] is False
    assert after_expiry['summary']['expired_count'] >= 1

    # Commercial document details are redacted for users without view_costs (D04)
    comm_item = next(i for i in after_expiry['items'] if i['section'] == DossierSection.COMMERCIAL)
    assert api_client.patch(
        f"{items_url}{comm_item['id']}/",
        {'document_ref': 'GUARANTEE-998', 'evidence_url': 'https://docs.local/guarantee.pdf', 'notes': 'محرمانه مالی'},
        format='json',
    ).status_code == 200

    api_client.force_authenticate(user=basic_viewer)
    restricted = api_client.get(dossier_url)
    assert restricted.status_code == 200
    restricted_comm = next(i for i in restricted.data['items'] if i['id'] == comm_item['id'])
    assert restricted_comm['document_ref'] is None
    assert restricted_comm['evidence_url'] is None
    assert restricted_comm['notes'] == ''
    assert restricted_comm['owner_unit'] == 'قراردادها و مالی'

    # Cross-project dossier item cannot be modified
    api_client.force_authenticate(user=editor)
    assert api_client.patch(f'{items_url}{foreign_item.id}/', {'title': 'hack'}, format='json').status_code == 404


@pytest.mark.django_db
def test_contract_assignment_history_scope_items_and_shared_contract_warning(api_client, user, activity):
    project = make_project(user, 'A2-ASSIGN', 'Assignments')
    # Ensure activity belongs to this project
    activity.project = project
    activity.save(update_fields=['project'])

    c1 = contract(project, user, 'SUB-101', amount='250000000')
    c2 = contract(project, user, 'SUB-102', amount='400000000')
    main_contract = contract(project, user, 'MAIN-01', contract_type=ContractType.MAIN)

    ContractItem.objects.create(
        contract=c2,
        activity=activity,
        boq_code='BOQ-01',
        description='قلم متصل به فعالیت',
        unit_price=Decimal('1000'),
        quantity=Decimal('50'),
        created_by=user,
        updated_by=user,
    )
    ContractItem.objects.create(
        contract=c2,
        activity=None,
        boq_code='BOQ-02',
        description='قلم بدون فعالیت',
        unit_price=Decimal('2000'),
        quantity=Decimal('20'),
        created_by=user,
        updated_by=user,
    )

    # Another active subcontractor linked to c2 to test shared-contract detection
    subcontractor(project, user, 'پیمانکار مشترک', contract_row=c2)

    editor = make_user('a2-assign-editor', '+989120001010')
    member = member_with_role(project, editor, ['view_contracts', 'edit_contracts'])
    grant(member, 'view_costs')
    api_client.force_authenticate(user=editor)

    base = f'{BASE.format(project_id=project.id)}/'
    created = api_client.post(
        base,
        {'company_name': 'پیمانکار تاریخچه', 'contract': str(c1.id), 'change_reason': 'انتساب اولیه'},
        format='json',
    )
    assert created.status_code == 201
    sub_id = created.data['id']
    assert SubcontractorContractAssignment.objects.filter(subcontractor_id=sub_id).count() == 1

    # Invalid contract change must fail atomically and NOT create or close assignments
    rejected = api_client.patch(
        f'{base}{sub_id}/',
        {'contract': str(main_contract.id), 'change_reason': 'نامعتبر'},
        format='json',
    )
    assert rejected.status_code == 400
    assert SubcontractorContractAssignment.objects.filter(subcontractor_id=sub_id, effective_to__isnull=True).count() == 1

    # Replace c1 -> c2 with change_reason: closes c1 assignment and opens c2 assignment
    replaced = api_client.patch(
        f'{base}{sub_id}/',
        {'contract': str(c2.id), 'change_reason': 'انتقال به قرارداد فاز دوم'},
        format='json',
    )
    assert replaced.status_code == 200
    dossier = api_client.get(f'{base}{sub_id}/dossier/').data
    scope = dossier['contract_scope']
    assert len(scope['assignments']) == 2
    assert scope['assignments'][0]['contract_id'] == str(c2.id)
    assert scope['assignments'][0]['is_current'] is True
    assert scope['assignments'][0]['change_reason'] == 'انتقال به قرارداد فاز دوم'
    assert scope['assignments'][1]['contract_id'] == str(c1.id)
    assert scope['assignments'][1]['is_current'] is False
    assert scope['assignments'][1]['effective_to'] is not None

    # Scope items flag the unlinked BOQ item and report shared contract peer
    assert len(scope['scope_items']) == 2
    assert scope['unlinked_scope_items_count'] == 1
    assert scope['shared_subcontractor_count'] == 1
    assert scope['shared_subcontractors'][0]['company_name'] == 'پیمانکار مشترک'

    # Unlink contract -> closes open assignment
    unlinked = api_client.patch(f'{base}{sub_id}/', {'contract': None}, format='json')
    assert unlinked.status_code == 200
    assert SubcontractorContractAssignment.objects.filter(subcontractor_id=sub_id, effective_to__isnull=True).count() == 0


@pytest.mark.django_db
def test_commercial_versions_keep_reviewer_and_hidden_fields_on_metadata_edit(api_client, user):
    project = make_project(user, 'A2-COMM', 'Commercial records')
    row = subcontractor(project, user, 'تجهیزات')
    editor = make_user('a2-comm-editor', '+989120001023')
    member = member_with_role(project, editor, ['view_contracts', 'edit_contracts'])
    grant(member, 'view_costs')
    limited = make_user('a2-comm-limited', '+989120001024')
    member_with_role(project, limited, ['view_contracts', 'edit_contracts'])
    url = f'{BASE.format(project_id=project.id)}/{row.id}/dossier/items/'
    api_client.force_authenticate(user=editor)
    created = api_client.post(url, {
        'section': 'commercial', 'stage': 'award', 'title': 'تضمین',
        'document_ref': 'A', 'status': 'valid', 'notes': 'Private',
    }, format='json')
    assert created.status_code == 201
    assert str(created.data['reviewed_by']) == str(editor.id)
    assert created.data['reviewed_at']
    detail = f"{url}{created.data['id']}/"
    api_client.force_authenticate(user=limited)
    metadata = api_client.patch(detail, {'title': 'تضمین تجاری', 'status': 'valid'}, format='json')
    assert metadata.status_code == 200
    assert str(metadata.data['reviewed_by']) == str(editor.id)
    assert metadata.data['reviewed_at'] == created.data['reviewed_at']

    api_client.force_authenticate(user=editor)
    changed = api_client.patch(detail, {'document_ref': 'B'}, format='json')
    assert changed.status_code == 200
    assert changed.data['versions'][0]['reviewed_at']
    assert changed.data['reviewed_at'] is None

    api_client.force_authenticate(user=limited)
    assert api_client.patch(detail, {'section': 'identity'}, format='json').status_code == 400
    assert api_client.patch(detail, {'document_ref': '', 'notes': ''}, format='json').status_code == 403
    result = api_client.patch(detail, {'owner_unit': 'قراردادها'}, format='json')
    assert result.status_code == 200
    assert result.data['document_ref'] is None
    assert result.data['versions'][0]['document_ref'] is None
    item = SubcontractorDossierItem.objects.get(pk=created.data['id'])
    assert (item.document_ref, item.notes, item.version) == ('B', 'Private', 2)
