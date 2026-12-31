"""A.3.03 confidential stakeholder XLSX export, permission revocation, safety, and audit tests."""

from io import BytesIO
from zipfile import ZipFile

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.test import override_settings
from openpyxl import load_workbook
from rest_framework.test import APIClient

from audit.models import AuditLog
from master_data.models import (
    MemberStatus,
    Permission,
    ProjectMember,
    ProjectMemberPermissionOverride,
    ProjectMemberRole,
    Role,
    RolePermission,
)
from projects.models import Stakeholder
from projects.services import create_project_with_creator
from projects.tests.test_a3_stakeholder_register import ORG_ID_1, PERSON_ID_1, PERSON_ID_2, _seed_reference_dataset

User = get_user_model()
pytestmark = pytest.mark.django_db


def _grant(project, user, role_name: str, codenames: list[str]) -> ProjectMember:
    role, _ = Role.objects.get_or_create(role_name=role_name, defaults={'description': role_name})
    RolePermission.objects.filter(role=role).delete()
    for code in codenames:
        Permission.objects.get_or_create(codename=code, defaults={'label': code})
        RolePermission.objects.get_or_create(role=role, permission_codename=code)
    member, _ = ProjectMember.objects.update_or_create(
        project=project,
        user=user,
        defaults={'status': MemberStatus.ACTIVE},
    )
    ProjectMemberRole.objects.filter(member=member).delete()
    ProjectMemberRole.objects.create(member=member, role=role)
    ProjectMemberPermissionOverride.objects.filter(member=member).delete()
    return member


def _client_for(user) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _export_url(project) -> str:
    return f'/api/v1/projects/{project.pk}/stakeholders/export.xlsx'


def _list_url(project) -> str:
    return f'/api/v1/projects/{project.pk}/stakeholders/'


def _inspect_xlsx_zip_text(raw_bytes: bytes) -> str:
    """Concatenate every XML member inside the XLSX ZIP package for zero-leak verification."""
    chunks = []
    with ZipFile(BytesIO(raw_bytes)) as zf:
        for name in zf.namelist():
            if name.endswith('.xml') or name.endswith('.rels'):
                chunks.append(zf.read(name).decode('utf-8', errors='ignore'))
    return '\n'.join(chunks)


def test_export_permission_catalog_exists_and_is_least_privilege():
    """export_stakeholders is registered in catalog and excluded from default PM auto-grants."""
    from permissions.constants import DEFAULT_ROLE_PERMISSIONS, PERMISSIONS

    assert 'export_stakeholders' in PERMISSIONS
    assert 'export_stakeholders' not in DEFAULT_ROLE_PERMISSIONS['project_manager']
    assert Permission.objects.filter(codename='export_stakeholders').count() == 1


@override_settings(AUDIT_LOG_ASYNC=False)
def test_t19_and_t20_export_parity_11_vs_13_columns_and_zero_national_id_leak(
    project, user, other_user
):
    """T19 & T20: Paginated view exports all matching rows; 13 vs 11 cols; zero leaked contacts or national IDs."""
    project_b = create_project_with_creator(
        creator=other_user, project_code='PRJ-EXP-B', project_name='Project B', employer='EB', start_date='2024-01-01'
    )
    data = _seed_reference_dataset(project, user, project_b, other_user)

    user_full = User.objects.create_user(username='exp_full', mobile='+989120001001', full_name='Full Exporter', password='x')
    user_pub = User.objects.create_user(username='exp_pub', mobile='+989120001002', full_name='Public Exporter', password='x')
    _grant(project, user_full, 'a3_exp_full', ['view_project', 'export_stakeholders', 'view_sensitive_contacts'])
    _grant(project, user_pub, 'a3_exp_pub', ['view_project', 'export_stakeholders'])

    c_full = _client_for(user_full)
    c_pub = _client_for(user_pub)

    # Full register filtered by role=contractor & status=active
    list_resp = c_full.get(_list_url(project), {'role': 'contractor', 'status': 'active', 'ordering': 'name'})
    assert list_resp.status_code == 200
    expected_ids = [row['id'] for row in list_resp.json()['results']]
    assert expected_ids == sorted([str(data['A1'].id), str(data['A2'].id)])

    # Export called WITH page=2&page_size=1 still returns ALL matching rows in identical order
    r_full = c_full.get(
        _export_url(project),
        {'role': 'contractor', 'status': 'active', 'ordering': 'name', 'page': 2, 'page_size': 1},
        HTTP_ACCEPT_LANGUAGE='fa',
    )
    r_pub = c_pub.get(
        _export_url(project),
        {'role': 'contractor', 'status': 'active', 'ordering': 'name', 'page': 2, 'page_size': 1},
        HTTP_ACCEPT_LANGUAGE='fa',
    )
    assert r_full.status_code == 200, r_full.content
    assert r_pub.status_code == 200, r_pub.content
    assert r_full['Content-Type'] == 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    assert 'attachment; filename="stakeholders-PRJ-001-' in r_full['Content-Disposition']
    assert r_full['Cache-Control'] == 'private, no-store'
    assert r_full['X-Stakeholder-Export-Count'] == '2'
    assert r_pub['X-Stakeholder-Export-Count'] == '2'

    wb_full = load_workbook(BytesIO(r_full.content), data_only=False)
    wb_pub = load_workbook(BytesIO(r_pub.content), data_only=False)
    assert wb_full.sheetnames == ['ذی‌نفعان']
    assert wb_pub.sheetnames == ['ذی‌نفعان']

    ws_full = wb_full.active
    ws_pub = wb_pub.active
    assert ws_full.views.sheetView[0].rightToLeft is True
    assert ws_full.max_column == 13
    assert ws_pub.max_column == 11
    assert ws_full.max_row == 6  # 3 metadata rows + 1 header + 2 data rows
    assert ws_pub.max_row == 6
    assert 'A3-1' in str(ws_full['A1'].value)
    assert 'PRJ-001' in str(ws_full['A1'].value)
    assert 'تعداد ردیف: 2' in str(ws_full['A2'].value)
    assert 'دارای تماس' in str(ws_full['A3'].value)
    assert 'عمومی' in str(ws_pub['A3'].value)

    full_ids = [ws_full.cell(r, 2).value for r in range(5, 7)]
    pub_ids = [ws_pub.cell(r, 2).value for r in range(5, 7)]
    assert full_ids == expected_ids
    assert pub_ids == expected_ids

    # Verify phone & email appear in full export as literal text, and NEVER in restricted export
    full_phones = {ws_full.cell(r, 12).value for r in range(5, 7)}
    full_emails = {ws_full.cell(r, 13).value for r in range(5, 7)}
    assert '+12025550101' in full_phones
    assert 'k2@example.com' in full_emails

    # Deep ZIP XML scan: zero national IDs in BOTH files; zero phone/email in restricted file; zero communication_need
    full_xml = _inspect_xlsx_zip_text(r_full.content)
    pub_xml = _inspect_xlsx_zip_text(r_pub.content)
    for forbidden_always in (PERSON_ID_1, PERSON_ID_2, ORG_ID_1, 'گزارش روزانه', 'برنامهٔ هفتگی', str(data['A6'].id), str(data['B1'].id)):
        assert forbidden_always not in full_xml, f'Leaked {forbidden_always} in authorized XLSX'
        assert forbidden_always not in pub_xml, f'Leaked {forbidden_always} in public XLSX'

    for forbidden_pub in ('+12025550101', 'k2@example.com', 'office@example.com', '+12025550103'):
        assert forbidden_pub not in pub_xml, f'Leaked contact {forbidden_pub} in restricted XLSX'

    # No comments or external links in either package
    with ZipFile(BytesIO(r_full.content)) as zf:
        names = zf.namelist()
        assert not any('comments' in n or 'externalLinks' in n or 'vbaProject' in n for n in names)


def test_t22_formula_injection_safety_phone_text_and_bilingual_print_setup(project, user):
    """T22: Values starting with =, +, -, @ stay literal text (zero formula cells) in fa and en."""
    _grant(project, user, 'a3_t22_full', ['view_project', 'export_stakeholders', 'view_sensitive_contacts'])
    Stakeholder.objects.create(
        project=project,
        name='=1+1',
        organization_name='@OrgName',
        role='designer',
        status='active',
        phone='09123456789',
        email='safe@example.com',
        created_by=user,
        updated_by=user,
    )
    Stakeholder.objects.create(
        project=project,
        name='-DashLead',
        organization_name='+PlusOrg',
        role='supplier',
        status='active',
        phone='+12025550101',
        created_by=user,
        updated_by=user,
    )

    client = _client_for(user)
    r_fa = client.get(_export_url(project), HTTP_ACCEPT_LANGUAGE='fa')
    r_en = client.get(_export_url(project), HTTP_ACCEPT_LANGUAGE='en')
    assert r_fa.status_code == 200 and r_en.status_code == 200

    wb_fa = load_workbook(BytesIO(r_fa.content), data_only=False)
    wb_en = load_workbook(BytesIO(r_en.content), data_only=False)
    ws_fa = wb_fa.active
    ws_en = wb_en.active

    assert ws_fa.views.sheetView[0].rightToLeft is True
    assert ws_en.views.sheetView[0].rightToLeft is False
    assert ws_en.title == 'Stakeholders'
    assert ws_fa.print_title_rows == '$1:$4'
    assert ws_fa.page_setup.fitToWidth == 1

    # UUID order parity between Persian and English exports
    fa_ids = [ws_fa.cell(r, 2).value for r in range(5, ws_fa.max_row + 1)]
    en_ids = [ws_en.cell(r, 2).value for r in range(5, ws_en.max_row + 1)]
    assert fa_ids == en_ids

    # Zero formula cells across entire workbook; leading zero & '+' preserved as text
    for ws in (ws_fa, ws_en):
        for row in ws.iter_rows():
            for cell in row:
                assert cell.data_type != 'f', f'Formula cell found at {cell.coordinate}: {cell.value}'
    phones = {ws_en.cell(r, 12).value for r in range(5, ws_en.max_row + 1)}
    assert phones == {'09123456789', '+12025550101'}
    names = {ws_en.cell(r, 3).value for r in range(5, ws_en.max_row + 1)}
    assert names == {'=1+1', '-DashLead'}


@override_settings(AUDIT_LOG_ASYNC=False)
def test_t23_permission_revocation_observer_subcontractor_export_denial_and_audit(
    project, user, other_user
):
    """T23: Revoking S drops to 11 cols; revoking X -> 403; observer/export_subcontractors/inactive -> 403; clean audit."""
    Stakeholder.objects.create(
        project=project,
        name='Audit Target',
        role='owner',
        phone='09123456789',
        email='audit@example.com',
        entity_type='person',
        identity_number=PERSON_ID_1,
        created_by=user,
        updated_by=user,
    )
    member = _grant(
        project,
        other_user,
        'a3_t23_user',
        ['view_project', 'export_stakeholders', 'view_sensitive_contacts'],
    )
    client = _client_for(other_user)

    # 1. Authorized with S -> 13 columns
    r1 = client.get(_export_url(project), {'q': 'Audit'})
    assert r1.status_code == 200
    assert load_workbook(BytesIO(r1.content)).active.max_column == 13

    # 2. Revoke S -> immediate fallback to 11 columns
    ProjectMemberPermissionOverride.objects.create(
        member=member, permission_codename='view_sensitive_contacts', is_granted=False
    )
    r2 = client.get(_export_url(project))
    assert r2.status_code == 200
    assert load_workbook(BytesIO(r2.content)).active.max_column == 11

    # 3. Revoke X -> immediate 403 JSON without file
    ProjectMemberPermissionOverride.objects.create(
        member=member, permission_codename='export_stakeholders', is_granted=False
    )
    r3 = client.get(_export_url(project))
    assert r3.status_code == 403
    assert r3['Content-Type'].startswith('application/json')

    # 4. X without view_project -> 403
    u_no_view = User.objects.create_user(username='x_only', mobile='+989120001010', password='x')
    _grant(project, u_no_view, 'a3_x_only', ['export_stakeholders'])
    assert _client_for(u_no_view).get(_export_url(project)).status_code == 403

    # 5. export_subcontractors does NOT grant export_stakeholders -> 403
    u_sub_exp = User.objects.create_user(username='sub_exp', mobile='+989120001011', password='x')
    _grant(project, u_sub_exp, 'a3_sub_exp', ['view_project', 'view_contracts', 'export_subcontractors'])
    assert _client_for(u_sub_exp).get(_export_url(project)).status_code == 403

    # 6. Inactive member with X + R -> 403
    m_inact = _grant(project, u_no_view, 'a3_inact_x', ['view_project', 'export_stakeholders'])
    m_inact.status = MemberStatus.INACTIVE
    m_inact.save(update_fields=['status'])
    assert _client_for(u_no_view).get(_export_url(project)).status_code == 403

    # 7. Organizational observer (admin group, non-member) -> 403
    obs = User.objects.create_user(username='obs_exp', mobile='+989120001012', password='x')
    grp, _ = Group.objects.get_or_create(name='admin')
    obs.groups.add(grp)
    assert _client_for(obs).get(_export_url(project)).status_code == 403

    # 8. Verify audit logs recorded both success and denied attempts with ZERO PII or unauthorized counts
    logs = list(AuditLog.objects.filter(resource_type='stakeholder_export', project=project))
    outcomes = [log.changes.get('outcome') for log in logs]
    assert outcomes.count('success') >= 2
    assert outcomes.count('denied') >= 4
    for log in logs:
        serialized = str(log.changes)
        assert '09123456789' not in serialized
        assert 'audit@example.com' not in serialized
        assert PERSON_ID_1 not in serialized
        assert 'Audit' not in serialized  # Raw q value must not be logged
        if log.changes.get('outcome') == 'denied':
            assert 'row_count' not in log.changes


@override_settings(AUDIT_LOG_ASYNC=False)
def test_t24_empty_export_invalid_params_pii_guard_and_generation_failure(
    project, user, monkeypatch
):
    """T24: Empty filter -> valid 0-row XLSX; invalid filter/PII -> 400 JSON; generator error -> 500 JSON."""
    _grant(project, user, 'a3_t24_user', ['view_project', 'export_stakeholders', 'view_sensitive_contacts'])
    client = _client_for(user)

    # 1. Empty result -> valid 0-row XLSX
    empty_resp = client.get(_export_url(project), {'q': 'NonExistentStakeholder'})
    assert empty_resp.status_code == 200
    assert empty_resp['X-Stakeholder-Export-Count'] == '0'
    wb = load_workbook(BytesIO(empty_resp.content), data_only=False)
    ws = wb.active
    assert ws.max_row == 4
    assert '0' in str(ws['A2'].value)

    # 2. Invalid filter param -> 400 JSON
    bad_param = client.get(_export_url(project), {'status': 'invalid_status'})
    assert bad_param.status_code == 400
    assert bad_param['Content-Type'].startswith('application/json')

    # 3. Search query containing email/phone/national ID -> 400 without echoing the value
    for sensitive_q in ('leak@example.com', '09123456789', PERSON_ID_1):
        pii_q = client.get(_export_url(project), {'q': sensitive_q})
        assert pii_q.status_code == 400
        assert pii_q.json()['error']['code'] == 'sensitive_query_not_allowed'
        assert sensitive_q not in pii_q.content.decode('utf-8')

    # 4. Public field accidentally containing email -> 400 without echoing the value
    bad_row = Stakeholder.objects.create(
        project=project, name='Ops secret@example.com', role='other', created_by=user, updated_by=user
    )
    pii_row = client.get(_export_url(project))
    assert pii_row.status_code == 400
    assert pii_row.json()['error']['code'] == 'sensitive_data_in_public_field'
    assert 'secret@example.com' not in pii_row.content.decode('utf-8')
    bad_row.soft_delete(user=user)

    # 5. Controlled generation failure -> 500 JSON with export_id, no partial file, and error audit
    import projects.stakeholder_views as sv

    def boom(*args, **kwargs):
        raise RuntimeError('simulated openpyxl failure')

    monkeypatch.setattr(sv, 'render_stakeholder_workbook', boom)
    err_resp = client.get(_export_url(project))
    assert err_resp.status_code == 500
    assert err_resp['Content-Type'].startswith('application/json')
    body = err_resp.json()
    assert body['error']['code'] == 'stakeholder_export_failed'
    assert body['error']['details']['export_id']
    assert AuditLog.objects.filter(
        resource_type='stakeholder_export',
        resource_id=body['error']['details']['export_id'],
        changes__outcome='error',
    ).exists()


@override_settings(AUDIT_LOG_ASYNC=False)
def test_t045_export_audit_allowlists_ordering_and_uses_export_permission(project, user, other_user):
    """T045: Untrusted ordering values never leak into AuditLog; StakeholderExportPermission is active."""
    from projects.stakeholder_views import StakeholderExportPermission, StakeholderExportXlsxView

    assert StakeholderExportPermission in StakeholderExportXlsxView.permission_classes

    # 1. Denied caller passing phone/email in ?ordering=... must never persist raw ordering value
    denied_client = _client_for(other_user)
    denied_resp = denied_client.get(_export_url(project), {'ordering': '09123456789'})
    assert denied_resp.status_code == 403
    denied_log = AuditLog.objects.filter(
        resource_type='stakeholder_export',
        project=project,
        actor=other_user,
        changes__outcome='denied',
    ).latest('created_at')
    assert denied_log.changes['ordering'] == 'invalid'
    assert '09123456789' not in str(denied_log.changes)

    # 2. Authorized caller passing national ID in ?ordering=... gets 400 and sanitized audit log
    _grant(project, user, 'a3_t045_exp', ['view_project', 'export_stakeholders'])
    auth_exp = _client_for(user)
    bad_ord = auth_exp.get(_export_url(project), {'ordering': PERSON_ID_1})
    assert bad_ord.status_code == 400
    assert bad_ord.json()['error']['code'] == 'invalid_ordering'
    invalid_log = AuditLog.objects.filter(
        resource_type='stakeholder_export',
        project=project,
        actor=user,
        changes__outcome='invalid_request',
    ).latest('created_at')
    assert invalid_log.changes['ordering'] == 'invalid'
    assert PERSON_ID_1 not in str(invalid_log.changes)

    # 3. Repeated ordering param with email gets 400 and sanitized audit log
    rep_ord = auth_exp.get(_export_url(project) + '?ordering=name&ordering=leak@example.com')
    assert rep_ord.status_code == 400
    assert rep_ord.json()['error']['code'] == 'ambiguous_query_parameter'
    rep_log = AuditLog.objects.filter(
        resource_type='stakeholder_export',
        project=project,
        actor=user,
        changes__outcome='invalid_request',
    ).latest('created_at')
    assert rep_log.changes['ordering'] == 'invalid'
    assert 'leak@example.com' not in str(rep_log.changes)


@override_settings(AUDIT_LOG_ASYNC=False)
def test_t046_export_pii_guard_catches_formatted_ids_phones_and_legacy_role(project, user):
    """T046: PII guard catches formatted IDs/phones & legacy roles without false positives."""
    _grant(project, user, 'a3_t046_exp', ['view_project', 'export_stakeholders', 'view_sensitive_contacts'])
    client = _client_for(user)

    # Legitimate formula/code/numbered values remain exportable (no false positives)
    safe_row = Stakeholder.objects.create(
        project=project,
        name='=1+1 سازه شرق ۲',
        organization_name='@FormulaOrg +PlusOrg -DashLead PRJ-001',
        role='SpecialAdvisor',
        created_by=user,
        updated_by=user,
    )
    ok_resp = client.get(_export_url(project))
    assert ok_resp.status_code == 200, ok_resp.content
    safe_row.soft_delete(user=user)

    # Formatted IDs and phones in search query q must be blocked without echoing secret
    for sensitive_q in (
        '123-456789-1',
        '۱۲۳-۴۵۶۷۸۹۱',
        '1010-123456-5',
        '021-8877-6655',
        '(021) 88776655',
        '+1-202-555-0101',
        '+1 202 555 0101',
        '0012025550101',
    ):
        resp = client.get(_export_url(project), {'q': sensitive_q})
        assert resp.status_code == 400, (sensitive_q, resp.status_code, resp.content)
        assert resp.json()['error']['code'] == 'sensitive_query_not_allowed'
        assert sensitive_q not in resp.content.decode('utf-8')

    # Formatted ID/phone in public name or unrecognized legacy role must be blocked without echo
    for field_kwargs, secret in (
        ({'name': 'Ali 123-456789-1', 'role': 'owner'}, '123-456789-1'),
        ({'name': 'Office 021-8877-6655', 'role': 'owner'}, '021-8877-6655'),
        ({'name': 'Intl +1-202-555-0101', 'role': 'owner'}, '+1-202-555-0101'),
        ({'name': 'Legacy Role Leak', 'role': 'advisor leak@example.com'}, 'leak@example.com'),
        ({'name': 'Legacy Role Phone', 'role': 'coord 09123456789'}, '09123456789'),
    ):
        bad = Stakeholder.objects.create(project=project, created_by=user, updated_by=user, **field_kwargs)
        resp = client.get(_export_url(project))
        assert resp.status_code == 400, (field_kwargs, resp.status_code, resp.content)
        assert resp.json()['error']['code'] == 'sensitive_data_in_public_field'
        assert secret not in resp.content.decode('utf-8')
        bad.soft_delete(user=user)


@override_settings(AUDIT_LOG_ASYNC=False)
def test_t050_export_validates_role_filter_punctuated_email_adjacent_phones_and_localizes_400(
    project, user, other_user
):
    """T050: Validate role filter even on zero-row exports, punctuated emails, adjacent phones, and fa/en 400 JSON."""
    _grant(project, user, 'a3_t050_full', ['view_project', 'export_stakeholders', 'view_sensitive_contacts'])
    _grant(project, other_user, 'a3_t050_pub', ['view_project', 'export_stakeholders'])
    c_full = _client_for(user)
    c_pub = _client_for(other_user)

    # Confirm both workbook profiles emit confidentiality header for T055
    ok_full = c_full.get(_export_url(project))
    ok_pub = c_pub.get(_export_url(project))
    assert ok_full.status_code == 200 and ok_full['X-Stakeholder-Export-Confidentiality'] == 'with_contacts'
    assert ok_pub.status_code == 200 and ok_pub['X-Stakeholder-Export-Confidentiality'] == 'public'

    # 1. Prohibited values inside ?role=... must be rejected even when 0 rows match (so A3 never emits PII)
    for bad_role in (
        'leak@example.com',
        'Contact alice@example.com.',
        '09123456789',
        '0912-345-6789 0912-111-2222',
        '123-456789-1',
    ):
        for client in (c_pub, c_full):
            fa_resp = client.get(_export_url(project), {'role': bad_role}, HTTP_ACCEPT_LANGUAGE='fa')
            assert fa_resp.status_code == 400, (bad_role, fa_resp.status_code, fa_resp.content)
            fa_body = fa_resp.json()
            assert fa_body['error']['code'] == 'sensitive_query_not_allowed'
            assert bad_role not in fa_resp.content.decode('utf-8')
            # Localized Persian response must contain Persian characters
            assert any('\u0600' <= ch <= '\u06ff' for ch in fa_body['error']['message']), fa_body

            en_resp = client.get(_export_url(project), {'role': bad_role}, HTTP_ACCEPT_LANGUAGE='en')
            assert en_resp.status_code == 400
            assert en_resp.json()['error']['code'] == 'sensitive_query_not_allowed'
            assert bad_role not in en_resp.content.decode('utf-8')
            assert not any('\u0600' <= ch <= '\u06ff' for ch in en_resp.json()['error']['message'])

    # 2. Punctuated emails and adjacent formatted phone numbers in q or public fields blocked for both profiles
    tricky_values = (
        'Contact alice@example.com.',
        'Email: alice@example.com, thanks',
        '(alice@example.com)',
        'alice@example.com;',
        '0912-345-6789 0912-111-2222',
        '(021) 8877-6655 (021) 9988-7766',
        '+1-202-555-0101 0912-345-6789',
        '+1-202-555-0101 +1-202-555-0102',
    )
    for tricky in tricky_values:
        for client in (c_pub, c_full):
            q_resp = client.get(_export_url(project), {'q': tricky}, HTTP_ACCEPT_LANGUAGE='fa')
            assert q_resp.status_code == 400, (tricky, q_resp.status_code)
            assert q_resp.json()['error']['code'] == 'sensitive_query_not_allowed'
            assert 'alice@example.com' not in q_resp.content.decode('utf-8')
            assert '0912-345-6789' not in q_resp.content.decode('utf-8')
            assert '8877-6655' not in q_resp.content.decode('utf-8')
            assert '555-0101' not in q_resp.content.decode('utf-8')

        row = Stakeholder.objects.create(project=project, name=tricky, role='other', created_by=user, updated_by=user)
        for client in (c_pub, c_full):
            r_resp = client.get(_export_url(project), HTTP_ACCEPT_LANGUAGE='fa')
            assert r_resp.status_code == 400, (tricky, r_resp.status_code)
            assert r_resp.json()['error']['code'] == 'sensitive_data_in_public_field'
            assert any('\u0600' <= ch <= '\u06ff' for ch in r_resp.json()['error']['message'])
            assert tricky not in r_resp.content.decode('utf-8')
        row.soft_delete(user=user)


@override_settings(AUDIT_LOG_ASYNC=False)
def test_t051_official_id_in_legacy_phone_or_email_excluded_from_13_col_xlsx_preserving_valid_phones(
    project, user
):
    """T051: Official IDs stored in legacy phone/email never enter 13-col XLSX; legitimate phones stay intact."""
    from projects.services.stakeholder_identity import validate_iranian_organization_national_id

    _grant(project, user, 'a3_t051_full', ['view_project', 'export_stakeholders', 'view_sensitive_contacts'])
    client = _client_for(user)

    # Construct a legitimate 11-digit Iranian mobile starting with 09 that ALSO happens to pass org-ID mod-11 check
    coincidental_mobile = next(
        f'0912345678{d}' for d in range(10) if validate_iranian_organization_national_id(f'0912345678{d}')
    )
    tehran_national_id = '0084575948'

    Stakeholder.objects.create(
        project=project,
        name='Valid Mobile',
        role='contractor',
        phone='09123456789',
        email='valid@example.com',
        created_by=user,
        updated_by=user,
    )
    Stakeholder.objects.create(
        project=project,
        name='Valid Coincidental Mobile',
        role='supplier',
        phone=coincidental_mobile,
        created_by=user,
        updated_by=user,
    )
    Stakeholder.objects.create(
        project=project,
        name='Valid Landline Ext',
        role='consultant',
        phone='021-88776655 داخلی ۱۰۱',
        created_by=user,
        updated_by=user,
    )
    Stakeholder.objects.create(
        project=project,
        name='Valid Intl Phone',
        role='designer',
        phone='+12025550101',
        created_by=user,
        updated_by=user,
    )
    # Legacy corrupted contacts storing official national / organization IDs
    Stakeholder.objects.create(
        project=project,
        name='Legacy National ID Phone',
        role='other',
        phone=PERSON_ID_1,
        email=f'{PERSON_ID_2}@legacy.example.com',
        created_by=user,
        updated_by=user,
    )
    Stakeholder.objects.create(
        project=project,
        name='Legacy Hyphenated And Tehran ID',
        role='other',
        phone=tehran_national_id,
        email=ORG_ID_1,
        created_by=user,
        updated_by=user,
    )
    Stakeholder.objects.create(
        project=project,
        name='Legacy Hyphenated Phone ID',
        role='other',
        phone='123-456789-1',
        created_by=user,
        updated_by=user,
    )

    resp = client.get(_export_url(project), HTTP_ACCEPT_LANGUAGE='en')
    assert resp.status_code == 200, resp.content

    wb = load_workbook(BytesIO(resp.content), data_only=False)
    ws = wb.active
    assert ws.max_column == 13

    # Raw ZIP/XML scan: ZERO official IDs anywhere in workbook package
    xml_blob = _inspect_xlsx_zip_text(resp.content)
    for forbidden_id in (PERSON_ID_1, PERSON_ID_2, ORG_ID_1, tehran_national_id, '123-456789-1'):
        assert forbidden_id not in xml_blob, f'Official ID {forbidden_id} leaked into 13-col XLSX'

    # Legitimate phones & valid email preserved verbatim with leading zeros and text format '@'
    rows_by_name = {ws.cell(r, 3).value: (ws.cell(r, 12), ws.cell(r, 13)) for r in range(5, ws.max_row + 1)}
    assert rows_by_name['Valid Mobile'][0].value == '09123456789'
    assert rows_by_name['Valid Mobile'][0].number_format == '@'
    assert rows_by_name['Valid Mobile'][1].value == 'valid@example.com'
    assert rows_by_name['Valid Coincidental Mobile'][0].value == coincidental_mobile
    assert rows_by_name['Valid Landline Ext'][0].value == '021-88776655 داخلی ۱۰۱'
    assert rows_by_name['Valid Intl Phone'][0].value == '+12025550101'
    assert rows_by_name['Legacy National ID Phone'][0].value is None
    assert rows_by_name['Legacy National ID Phone'][1].value is None
    assert rows_by_name['Legacy Hyphenated And Tehran ID'][0].value is None
    assert rows_by_name['Legacy Hyphenated And Tehran ID'][1].value is None
    assert rows_by_name['Legacy Hyphenated Phone ID'][0].value is None


@override_settings(AUDIT_LOG_ASYNC=False)
def test_t056_export_error_boundary_covers_query_safety_and_blocks_unaudited_download(
    project, user, monkeypatch
):
    """T056: Query/safety failures return 500 JSON with single error audit; audit write failure blocks download."""
    import projects.services.stakeholder_export as se
    import projects.stakeholder_views as sv

    _grant(project, user, 'a3_t056_exp', ['view_project', 'export_stakeholders', 'view_sensitive_contacts'])
    client = _client_for(user)

    # 1. Failure inside filter_stakeholders -> 500 safe JSON with export_id + single error AuditLog
    with monkeypatch.context() as mp:
        mp.setattr(sv, 'filter_stakeholders', lambda *a, **kw: (_ for _ in ()).throw(RuntimeError('query boom')))
        resp1 = client.get(_export_url(project), HTTP_ACCEPT_LANGUAGE='fa')
        assert resp1.status_code == 500
        assert resp1['Content-Type'].startswith('application/json')
        body1 = resp1.json()
        assert body1['error']['code'] == 'stakeholder_export_failed'
        exp_id_1 = body1['error']['details']['export_id']
        assert exp_id_1
        assert 'query boom' not in resp1.content.decode('utf-8')
        assert (
            AuditLog.objects.filter(
                resource_type='stakeholder_export',
                resource_id=exp_id_1,
                changes__outcome='error',
            ).count()
            == 1
        )

    # 2. Failure inside validate_export_public_safety -> 500 safe JSON + single error AuditLog
    with monkeypatch.context() as mp:
        mp.setattr(
            sv,
            'validate_export_public_safety',
            lambda *a, **kw: (_ for _ in ()).throw(RuntimeError('safety boom')),
        )
        resp2 = client.get(_export_url(project), HTTP_ACCEPT_LANGUAGE='en')
        assert resp2.status_code == 500
        assert resp2['Content-Type'].startswith('application/json')
        body2 = resp2.json()
        assert body2['error']['code'] == 'stakeholder_export_failed'
        exp_id_2 = body2['error']['details']['export_id']
        assert (
            AuditLog.objects.filter(
                resource_type='stakeholder_export',
                resource_id=exp_id_2,
                changes__outcome='error',
            ).count()
            == 1
        )

    # 3. Audit persistence failure during success audit write MUST prevent unaudited 200 XLSX download
    with monkeypatch.context() as mp:
        mp.setattr(se, 'record_audit_log', lambda *a, **kw: (_ for _ in ()).throw(RuntimeError('audit down')))
        resp3 = client.get(_export_url(project), HTTP_ACCEPT_LANGUAGE='en')
        assert resp3.status_code == 500, (resp3.status_code, resp3['Content-Type'])
        assert resp3['Content-Type'].startswith('application/json')
        body3 = resp3.json()
        assert body3['error']['code'] == 'stakeholder_export_failed'
        assert body3['error']['details']['export_id']
        assert 'audit down' not in resp3.content.decode('utf-8')
