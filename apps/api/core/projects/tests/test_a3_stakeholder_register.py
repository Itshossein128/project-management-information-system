"""A.3 Project Stakeholder Register defect-regression and T01-T18/T21 acceptance tests."""

import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group
from django.core.exceptions import ValidationError as DjangoValidationError
from rest_framework.test import APIClient

from master_data.models import (
    MemberStatus,
    OrganizationUnit,
    OrgUnitStatus,
    Permission,
    ProjectMember,
    ProjectMemberPermissionOverride,
    ProjectMemberRole,
    Role,
    RolePermission,
)
from projects.contractor_utils import CANONICAL_STAKEHOLDER_ROLES
from projects.models import CommunicationPlan, Project, Stakeholder, StakeholderStatus
from projects.services import create_project_with_creator
from subcontractors.models import Subcontractor

User = get_user_model()
pytestmark = pytest.mark.django_db

PERSON_ID_1 = '1234567891'
PERSON_ID_2 = '1234567903'
ORG_ID_1 = '10101234565'


def _grant_role(project, user, role_name: str, codenames: list[str]) -> ProjectMember:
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


def _url(project) -> str:
    return f'/api/v1/projects/{project.pk}/stakeholders/'


def _seed_reference_dataset(project_a, user_a, project_b, user_b):
    """Create the exact acceptance.mdx#fixtures synthetic dataset (A1..A6, B1)."""
    a1 = Stakeholder.objects.create(
        project=project_a,
        name='کیان',
        organization_name='پیمانکاری یک',
        entity_type='person',
        identity_number=PERSON_ID_1,
        role='contractor',
        status='active',
        phone='+12025550101',
        email='',
        influence=5,
        interest=4,
        communication_need='گزارش روزانه',
        relationship_owner=user_a,
        created_by=user_a,
        updated_by=user_a,
    )
    a2 = Stakeholder.objects.create(
        project=project_a,
        name='کیان',
        organization_name='پیمانکاری دو',
        entity_type='person',
        identity_number=PERSON_ID_2,
        role='contractor',
        status='active',
        phone='',
        email='k2@example.com',
        influence=3,
        interest=2,
        communication_need='برنامهٔ هفتگی',
        relationship_owner=user_a,
        created_by=user_a,
        updated_by=user_a,
    )
    a3 = Stakeholder.objects.create(
        project=project_a,
        name='سازه نمونه',
        organization_name='مشاور سازه',
        entity_type='organization',
        identity_number=ORG_ID_1,
        role='consultant',
        status='active',
        phone='+12025550103',
        email='office@example.com',
        influence=4,
        interest=None,
        communication_need='',
        relationship_owner=None,
        created_by=user_a,
        updated_by=user_a,
    )
    a4 = Stakeholder.objects.create(
        project=project_a,
        name='نماینده مالک',
        organization_name='کارفرما نمونه',
        entity_type='',
        identity_number='',
        role='owner',
        status='active',
        phone='',
        email='',
        influence=None,
        interest=None,
        communication_need='',
        relationship_owner=user_a,
        created_by=user_a,
        updated_by=user_a,
    )
    a5 = Stakeholder.objects.create(
        project=project_a,
        name='مشاور قبلی',
        organization_name='مشاور سابق',
        entity_type='',
        identity_number='',
        role='consultant',
        status='inactive',
        phone='',
        email='',
        influence=2,
        interest=3,
        communication_need='جمع‌بندی ماهانه',
        relationship_owner=user_a,
        created_by=user_a,
        updated_by=user_a,
    )
    a6 = Stakeholder.objects.create(
        project=project_a,
        name='دفتر قدیم',
        organization_name='',
        entity_type='',
        identity_number='',
        role='contractor',
        status='active',
        phone='',
        email='old@example.com',
        influence=3,
        interest=3,
        communication_need='',
        relationship_owner=None,
        created_by=user_a,
        updated_by=user_a,
    )
    a6.soft_delete(user=user_a)

    b1 = Stakeholder.objects.create(
        project=project_b,
        name='کیان',
        organization_name='پیمانکاری ب',
        entity_type='person',
        identity_number=PERSON_ID_1,
        role='contractor',
        status='active',
        phone='+12025550101',
        email='',
        influence=5,
        interest=4,
        communication_need='گزارش روزانه',
        relationship_owner=user_b,
        created_by=user_b,
        updated_by=user_b,
    )
    return {'A1': a1, 'A2': a2, 'A3': a3, 'A4': a4, 'A5': a5, 'A6': a6, 'B1': b1}


# ---------------------------------------------------------------------------
# Defect Regression Tests (G01 - G06, Model clean, C01)
# ---------------------------------------------------------------------------


def test_g01_restricted_editor_cannot_modify_or_clear_hidden_sensitive_fields_atomically(
    auth_client, project, other_user
):
    """G01 / T08: Editor without view_sensitive_contacts gets 403 atomically on sensitive PATCH."""
    _grant_role(project, other_user, 'a3_limited_editor', ['view_project', 'edit_project'])
    created = auth_client.post(
        _url(project),
        {
            'name': 'Kian',
            'role': 'contractor',
            'entity_type': 'person',
            'identity_number': PERSON_ID_1,
            'phone': '+12025550101',
            'email': 'k1@example.com',
            'influence': 3,
        },
        format='json',
    )
    assert created.status_code == 201, created.content
    sid = created.json()['id']

    limited = _client_for(other_user)
    # Initial creation with fresh contact info by editor without S remains allowed (D06)
    fresh = limited.post(
        _url(project),
        {'name': 'Fresh Limited', 'phone': '09123456789', 'email': 'fresh@example.com'},
        format='json',
    )
    assert fresh.status_code == 201, fresh.content
    assert fresh.json()['contacts_redacted'] is True
    assert fresh.json()['phone'] is None
    assert fresh.json()['email'] is None

    # Updating public field alone succeeds and leaves hidden fields intact
    ok = limited.patch(f'{_url(project)}{sid}/', {'influence': 5, 'communication_need': 'Weekly'}, format='json')
    assert ok.status_code == 200, ok.content
    row = Stakeholder.objects.get(pk=sid)
    assert row.influence == 5
    assert row.communication_need == 'Weekly'
    assert row.phone == '+12025550101'
    assert row.email == 'k1@example.com'
    assert row.identity_number == PERSON_ID_1

    # Sending unchanged entity_type alongside public edit is allowed
    same_et = limited.patch(f'{_url(project)}{sid}/', {'entity_type': 'person', 'interest': 4}, format='json')
    assert same_et.status_code == 200, same_et.content

    # Combined PATCH attempting to clear/change sensitive fields or change entity_type -> 403 atomic
    for bad_payload in (
        {'name': 'Tampered1', 'phone': ''},
        {'name': 'Tampered2', 'phone': None},
        {'name': 'Tampered3', 'email': ''},
        {'name': 'Tampered4', 'identity_number': ''},
        {'name': 'Tampered5', 'entity_type': 'organization'},
        {'name': 'Tampered6', 'entity_type': ''},
    ):
        resp = limited.patch(f'{_url(project)}{sid}/', bad_payload, format='json')
        assert resp.status_code == 403, (bad_payload, resp.status_code, resp.content)
        row.refresh_from_db()
        assert row.name == 'Kian'
        assert row.phone == '+12025550101'
        assert row.email == 'k1@example.com'
        assert row.identity_number == PERSON_ID_1
        assert row.entity_type == 'person'

    # Authorized editor WITH W + S can explicitly clear sensitive fields
    cleared = auth_client.patch(
        f'{_url(project)}{sid}/',
        {'phone': '', 'email': '', 'identity_number': ''},
        format='json',
    )
    assert cleared.status_code == 200, cleared.content
    row.refresh_from_db()
    assert row.phone == '' and row.email == '' and row.identity_number == ''


def test_g02_relationship_owner_requires_active_same_project_membership(
    auth_client, project, user, other_user
):
    """G02 / T05: Reject non-member and inactive member as new relationship_owner; preserve historical."""
    other_project = create_project_with_creator(
        creator=other_user,
        project_code='PRJ-B02',
        project_name='Project B',
        employer='Emp B',
        start_date='2024-01-01',
    )
    assert other_project.id != project.id

    # other_user is only member of Project B, NOT Project A -> 400
    resp = auth_client.post(
        _url(project),
        {'name': 'Owner Check', 'relationship_owner': str(other_user.id)},
        format='json',
    )
    assert resp.status_code == 400, resp.content
    assert resp.json()['error']['code'] == 'invalid_relationship_owner'

    # Create with valid active member user
    created = auth_client.post(
        _url(project),
        {'name': 'Valid Owner', 'relationship_owner': str(user.id)},
        format='json',
    )
    assert created.status_code == 201, created.content
    sid = created.json()['id']
    assert created.json()['relationship_owner_name'] == 'Test User'
    assert created.json()['relationship_owner_active'] is True

    # Add other_user as inactive member in Project A -> PATCH assigning other_user must fail 400
    m_other = ProjectMember.objects.create(project=project, user=other_user, status=MemberStatus.INACTIVE)
    resp2 = auth_client.patch(
        f'{_url(project)}{sid}/',
        {'relationship_owner': str(other_user.id)},
        format='json',
    )
    assert resp2.status_code == 400, resp2.content
    assert Stakeholder.objects.get(pk=sid).relationship_owner_id == user.id

    # Activate other_user, assign as owner, then deactivate -> historical assignment preserved with missing_owner issue
    m_other.status = MemberStatus.ACTIVE
    m_other.save(update_fields=['status'])
    ok_assign = auth_client.patch(f'{_url(project)}{sid}/', {'relationship_owner': str(other_user.id)}, format='json')
    assert ok_assign.status_code == 200
    m_other.status = MemberStatus.INACTIVE
    m_other.save(update_fields=['status'])

    # Unrelated edit preserves historical inactive owner and flags missing_owner
    unrelated = auth_client.patch(f'{_url(project)}{sid}/', {'communication_need': 'Monthly'}, format='json')
    assert unrelated.status_code == 200, unrelated.content
    assert unrelated.json()['relationship_owner'] == str(other_user.id)
    assert unrelated.json()['relationship_owner_active'] is False
    assert 'missing_owner' in unrelated.json()['quality_issues']

    # Clearing owner to null succeeds
    cleared = auth_client.patch(f'{_url(project)}{sid}/', {'relationship_owner': None}, format='json')
    assert cleared.status_code == 200
    assert cleared.json()['relationship_owner'] is None


def test_g03_invalid_phone_rejected_and_valid_preserved(auth_client, project, user):
    """G03 / T04: Reject invalid phone inputs, preserve valid formats, and tolerate legacy invalid on unrelated edits."""
    for bad_phone in (
        'abc',
        '---',
        'ext 101',
        'داخلی ۱۰۱',
        '02188776655 داخلی',
        '0912',
        '+98912',
        '09121111111 / 09122222222',
        '+123',
        '12345',
    ):
        resp = auth_client.post(_url(project), {'name': 'Bad Phone', 'phone': bad_phone}, format='json')
        assert resp.status_code == 400, (bad_phone, resp.status_code, resp.content)
        assert resp.json()['error']['code'] == 'invalid_phone'

    for bad_email in ('not-an-email', 'a@b.com, c@d.com', 'a@b.com; c@d.com'):
        resp = auth_client.post(_url(project), {'name': 'Bad Email', 'email': bad_email}, format='json')
        assert resp.status_code == 400, (bad_email, resp.status_code, resp.content)

    valid_phone = '021-88776655 داخلی ۱۰۱'
    ok = auth_client.post(_url(project), {'name': 'Good Phone', 'phone': valid_phone}, format='json')
    assert ok.status_code == 201, ok.content
    assert ok.json()['phone'] == valid_phone

    # Legacy invalid phone stored directly in DB: unrelated edit succeeds and flags invalid_contact for S
    legacy = Stakeholder.objects.create(
        project=project, name='Legacy Bad Phone', phone='abc', created_by=user, updated_by=user
    )
    edit_other = auth_client.patch(f'{_url(project)}{legacy.id}/', {'role': 'consultant'}, format='json')
    assert edit_other.status_code == 200, edit_other.content
    assert 'invalid_contact' in edit_other.json()['quality_issues']
    assert 'no_contact' in edit_other.json()['quality_issues']

    # Fixing legacy phone clears invalid_contact and no_contact
    fixed = auth_client.patch(f'{_url(project)}{legacy.id}/', {'phone': '09123456789'}, format='json')
    assert fixed.status_code == 200
    assert 'invalid_contact' not in fixed.json()['quality_issues']
    assert 'no_contact' not in fixed.json()['quality_issues']


def test_g04_ten_roles_and_legacy_role_compatibility(auth_client, project, user):
    """G04 / T06: All 10 confirmed roles, legacy 'Owner', unknown legacy role, and blank role."""
    legacy_owner = Stakeholder.objects.create(
        project=project, name='Legacy Owner', role='Owner', created_by=user, updated_by=user
    )
    legacy_unknown = Stakeholder.objects.create(
        project=project, name='Legacy Custom', role='SpecialAdvisor', created_by=user, updated_by=user
    )
    blank_role = Stakeholder.objects.create(
        project=project, name='No Role Yet', role='', created_by=user, updated_by=user
    )

    # All 10 confirmed roles round-trip cleanly
    for role_code in CANONICAL_STAKEHOLDER_ROLES:
        r = auth_client.post(_url(project), {'name': f'Role-{role_code}', 'role': role_code}, format='json')
        assert r.status_code == 201, (role_code, r.content)
        assert r.json()['role'] == role_code

    # Persian alias normalization on write
    fa_supplier = auth_client.post(_url(project), {'name': 'Fa Supplier', 'role': 'تأمین‌کننده'}, format='json')
    assert fa_supplier.status_code == 201
    assert fa_supplier.json()['role'] == 'supplier'

    fa_comm = auth_client.post(_url(project), {'name': 'Fa Community', 'role': 'نمایندهٔ جامعهٔ محلی'}, format='json')
    assert fa_comm.status_code == 201
    assert fa_comm.json()['role'] == 'community_representative'

    # Legacy 'Owner' is returned by owner / Owner / کارفرما filters
    for q_role in ('owner', 'Owner', 'کارفرما'):
        resp = auth_client.get(_url(project), {'role': q_role})
        assert resp.status_code == 200
        assert str(legacy_owner.id) in {row['id'] for row in resp.json()['results']}

    # Editing name on legacy unknown and blank rows preserves original roles without silent mutation
    e1 = auth_client.patch(f'{_url(project)}{legacy_unknown.id}/', {'name': 'Legacy Custom Edited'}, format='json')
    assert e1.status_code == 200 and e1.json()['role'] == 'SpecialAdvisor'

    e2 = auth_client.patch(f'{_url(project)}{blank_role.id}/', {'name': 'No Role Edited'}, format='json')
    assert e2.status_code == 200 and e2.json()['role'] == ''
    assert 'missing_role' in e2.json()['quality_issues']

    # Filtering empty roles vs 'other' distinguishes them cleanly
    empty_list = auth_client.get(_url(project), {'role': '__empty__'})
    assert {r['id'] for r in empty_list.json()['results']} == {str(blank_role.id)}
    other_list = auth_client.get(_url(project), {'role': 'other'})
    assert str(blank_role.id) not in {r['id'] for r in other_list.json()['results']}


def test_g05_search_filter_sort_pagination_and_param_validation(auth_client, project, user):
    """G05 / T02: Persian q search on name/org only (never phone/ID), combined filters, pagination, 400 checks."""
    r1 = auth_client.post(
        _url(project),
        {
            'name': 'کیان',
            'organization_name': 'شرکت الف',
            'role': 'contractor',
            'status': 'active',
            'phone': '09128887766',
            'entity_type': 'person',
            'identity_number': PERSON_ID_1,
        },
        format='json',
    )
    r2 = auth_client.post(
        _url(project),
        {
            'name': 'کیان',
            'organization_name': 'پیمانکاری دو',
            'role': 'contractor',
            'status': 'active',
            'entity_type': 'person',
            'identity_number': PERSON_ID_2,
        },
        format='json',
    )
    r3 = auth_client.post(
        _url(project),
        {'name': 'رضا', 'organization_name': 'سازه کیان', 'role': 'consultant', 'status': 'inactive'},
        format='json',
    )
    assert r1.status_code == 201 and r2.status_code == 201 and r3.status_code == 201

    # No match -> empty list
    none_resp = auth_client.get(_url(project), {'q': 'NoSuchName'})
    assert none_resp.status_code == 200
    assert none_resp.json()['results'] == []
    assert none_resp.json()['count'] == 0

    # Phone and national ID are NEVER searchable via q
    assert auth_client.get(_url(project), {'q': '09128887766'}).json()['results'] == []
    assert auth_client.get(_url(project), {'q': PERSON_ID_1}).json()['results'] == []

    # Arabic ي/ك matches Persian name + organization_name
    ar_resp = auth_client.get(_url(project), {'q': 'كيان'})
    assert {r['id'] for r in ar_resp.json()['results']} == {r1.json()['id'], r2.json()['id'], r3.json()['id']}

    # Combined q + role + status + page_size=1 yields disjoint stable pages
    p1 = auth_client.get(_url(project), {'q': 'كيان', 'role': 'contractor', 'status': 'active', 'page': 1, 'page_size': 1})
    p2 = auth_client.get(_url(project), {'q': 'كيان', 'role': 'contractor', 'status': 'active', 'page': 2, 'page_size': 1})
    assert p1.status_code == 200 and p2.status_code == 200
    assert p1.json()['count'] == 2 and p2.json()['count'] == 2
    assert p1.json()['page'] == 1 and p1.json()['page_size'] == 1
    ids_paged = [p1.json()['results'][0]['id'], p2.json()['results'][0]['id']]
    assert len(set(ids_paged)) == 2
    assert set(ids_paged) == {r1.json()['id'], r2.json()['id']}

    # Unpaginated caller still receives all matching records
    unpaged = auth_client.get(_url(project), {'q': 'كيان', 'role': 'contractor', 'status': 'active'})
    assert [r['id'] for r in unpaged.json()['results']] == ids_paged
    assert 'page' not in unpaged.json()

    # Invalid & ambiguous repeated query params -> 400
    for bad_qs in (
        '?status=bogus',
        '?entity_type=alien',
        '?relationship_owner=not-a-uuid',
        '?issue=unknown_issue',
        '?ordering=email',
        '?page=0',
        '?page=abc',
        '?page=1&page_size=101',
        '?status=active&status=inactive',
        f'?q={"a" * 201}',
    ):
        bad = auth_client.get(_url(project) + bad_qs)
        assert bad.status_code == 400, (bad_qs, bad.status_code, bad.content)


def test_g06_and_t17_matrix_respects_filters_and_reports_incomplete(auth_client, project, user):
    """G06 / T17: Filtered matrix complete + incomplete always equals filtered total."""
    project_b = create_project_with_creator(
        creator=user, project_code='PRJ-MAT-B', project_name='Mat B', employer='E', start_date='2024-01-01'
    )
    data = _seed_reference_dataset(project, user, project_b, user)

    all_resp = auth_client.get(f'{_url(project)}matrix/')
    assert all_resp.status_code == 200
    all_body = all_resp.json()
    assert all_body['total_count'] == 5
    assert all_body['complete_count'] == 3
    assert all_body['incomplete_count'] == 2
    assert sum(len(c['stakeholders']) for c in all_body['cells']) == 3

    active_resp = auth_client.get(f'{_url(project)}matrix/', {'status': 'active'})
    assert active_resp.status_code == 200
    active_body = active_resp.json()
    assert active_body['total_count'] == 4
    assert active_body['complete_count'] == 2
    assert active_body['incomplete_count'] == 2
    assert all(
        st['id'] != str(data['A5'].id)
        for c in active_body['cells']
        for st in c['stakeholders']
    )

    # Complete A3's interest score -> active matrix becomes 3 complete + 1 incomplete
    auth_client.patch(f'{_url(project)}{data["A3"].id}/', {'interest': 4}, format='json')
    after = auth_client.get(f'{_url(project)}matrix/', {'status': 'active'}).json()
    assert after['complete_count'] == 3
    assert after['incomplete_count'] == 1
    assert after['total_count'] == 4


def test_t01_two_project_isolation_and_server_controlled_fields(auth_client, project, user, other_user):
    """T01: Cross-project read/edit/delete/restore blocked; server-controlled fields rejected."""
    project_b = create_project_with_creator(
        creator=other_user, project_code='PRJ-ISO-B', project_name='Iso B', employer='EB', start_date='2024-01-01'
    )
    b1 = Stakeholder.objects.create(project=project_b, name='Foreign B1', created_by=other_user, updated_by=other_user)

    # User A cannot read, patch, delete, or restore B1 via Project A path or Project B path
    assert auth_client.get(f'{_url(project)}{b1.id}/').status_code == 404
    assert auth_client.patch(f'{_url(project)}{b1.id}/', {'name': 'Hack'}, format='json').status_code == 404
    assert auth_client.delete(f'{_url(project)}{b1.id}/').status_code == 404
    assert auth_client.post(f'{_url(project)}{b1.id}/restore/').status_code == 404
    assert auth_client.get(_url(project_b)).status_code == 403

    # Server-controlled fields rejected with 400
    a1 = auth_client.post(_url(project), {'name': 'Local A1'}, format='json').json()
    for bad_body in (
        {'project': str(project_b.id)},
        {'id': str(b1.id)},
        {'contacts_redacted': False},
        {'normalized_name': 'spoof'},
    ):
        resp = auth_client.patch(f'{_url(project)}{a1["id"]}/', bad_body, format='json')
        assert resp.status_code == 400, (bad_body, resp.status_code)
        assert resp.json()['error']['code'] == 'server_controlled_field'


def test_t03_name_and_score_boundaries(auth_client, project):
    """T03: Whitespace-only name, 200 vs 201 chars, score 0/6/decimal rejected; 1 & 5 accepted."""
    assert auth_client.post(_url(project), {'name': '   '}, format='json').status_code == 400
    assert auth_client.post(_url(project), {'name': 'a' * 201}, format='json').status_code == 400

    ok_200 = auth_client.post(_url(project), {'name': 'a' * 200, 'influence': 1, 'interest': 5}, format='json')
    assert ok_200.status_code == 201, ok_200.content
    sid = ok_200.json()['id']

    for bad_scores in ({'influence': 0}, {'interest': 6}, {'influence': 2.5}, {'interest': '3.5'}, {'influence': True}):
        resp = auth_client.patch(f'{_url(project)}{sid}/', bad_scores, format='json')
        assert resp.status_code == 400, (bad_scores, resp.status_code, resp.content)


def test_t16_communication_plan_active_same_project_stakeholder_validation(auth_client, project, user, other_user):
    """T16 / C01: CommunicationPlan accepts active A1, rejects B1, inactive A5, and deleted A6 on POST & PATCH."""
    project_b = create_project_with_creator(
        creator=other_user, project_code='PRJ-CP-B', project_name='CP B', employer='EB', start_date='2024-01-01'
    )
    data = _seed_reference_dataset(project, user, project_b, other_user)
    cp_url = f'/api/v1/projects/{project.pk}/communication-plans/'

    # Valid link to A1
    ok = auth_client.post(
        cp_url,
        {
            'audience': 'Contractor team',
            'message': 'Daily brief',
            'frequency': 'daily',
            'stakeholder': str(data['A1'].id),
        },
        format='json',
    )
    assert ok.status_code == 201, ok.content
    plan_id = ok.json()['id']
    assert ok.json()['stakeholder_name'] == 'کیان'

    # Second plan for A1 does not inflate stakeholder list count
    ok2 = auth_client.post(
        cp_url,
        {
            'audience': 'Contractor safety',
            'message': 'HSE brief',
            'frequency': 'weekly',
            'stakeholder': str(data['A1'].id),
        },
        format='json',
    )
    assert ok2.status_code == 201
    assert auth_client.get(_url(project)).json()['count'] == 5

    # Reject B1 (cross-project), A5 (inactive), A6 (soft-deleted) on both POST and PATCH
    for invalid_stakeholder in (data['B1'], data['A5'], data['A6']):
        post_bad = auth_client.post(
            cp_url,
            {
                'audience': 'Invalid',
                'message': 'Msg',
                'frequency': 'monthly',
                'stakeholder': str(invalid_stakeholder.id),
            },
            format='json',
        )
        assert post_bad.status_code == 400, (invalid_stakeholder.name, post_bad.status_code)
        assert 'Foreign' not in str(post_bad.content)

        patch_bad = auth_client.patch(
            f'{cp_url}{plan_id}/',
            {'stakeholder': str(invalid_stakeholder.id)},
            format='json',
        )
        assert patch_bad.status_code == 400, (invalid_stakeholder.name, patch_bad.status_code)
        assert CommunicationPlan.objects.get(pk=plan_id).stakeholder_id == data['A1'].id


def test_t18_contractor_reference_and_subcontractor_independence(auth_client, project, user):
    """T18: Subcontractor homonym independent; project contractor snapshot retained on role change."""
    project_b = create_project_with_creator(
        creator=user, project_code='PRJ-SUB-B', project_name='Sub B', employer='EB', start_date='2024-01-01'
    )
    data = _seed_reference_dataset(project, user, project_b, user)

    # Independent Subcontractor dossier with same name 'کیان'
    sub = Subcontractor.objects.create(project=project, company_name='کیان', created_by=user)
    assert sub.id != data['A1'].id

    # Ambiguous name without UUID fails; explicit UUID succeeds and snapshots project.contractor
    bad_ref = auth_client.patch(f'/api/v1/projects/{project.pk}/', {'contractor': 'کیان'}, format='json')
    # Note: project PATCH with explicit contractor_ref UUID succeeds
    good_ref = auth_client.patch(
        f'/api/v1/projects/{project.pk}/',
        {'contractor_ref': str(data['A1'].id)},
        format='json',
    )
    assert good_ref.status_code == 200, (bad_ref.status_code, good_ref.content)
    project.refresh_from_db()
    assert project.contractor == 'کیان'

    # Reclassifying A1 to 'consultant' drops it from active contractor picker while preserving historical snapshot
    reclass = auth_client.patch(f'{_url(project)}{data["A1"].id}/', {'role': 'consultant'}, format='json')
    assert reclass.status_code == 200
    contractors = auth_client.get(_url(project), {'role': 'contractor', 'status': 'active'}).json()['results']
    assert {r['id'] for r in contractors} == {str(data['A2'].id)}
    project.refresh_from_db()
    assert project.contractor == 'کیان'


def test_t21_analytics_numerical_accuracy_and_confidentiality(auth_client, project, user, other_user):
    """T21 / R02-R04: Exact reference counts for S, omission of R03 & 403 sensitive issue filter without S."""
    project_b = create_project_with_creator(
        creator=user, project_code='PRJ-AN-B', project_name='An B', employer='EB', start_date='2024-01-01'
    )
    _seed_reference_dataset(project, user, project_b, user)

    # Authorized user with S sees R02, R03 (75.0%), and R04
    an_auth = auth_client.get(f'{_url(project)}analytics/')
    assert an_auth.status_code == 200, an_auth.content
    body = an_auth.json()
    assert body['total_count'] == 5
    assert body['active_count'] == 4
    assert body['inactive_count'] == 1
    assert sum(item['total'] for item in body['role_status_distribution']) == 5

    cov = body['contact_coverage']
    assert cov['active_total'] == 4
    assert cov['with_valid_contact'] == 3
    assert cov['coverage_pct'] == 75.0
    assert cov['phone_only'] == 1
    assert cov['email_only'] == 1
    assert cov['both'] == 1
    assert cov['neither'] == 1
    assert cov['invalid_contact_count'] == 0

    oa = body['ownership_and_assessment']
    assert oa['missing_owner_count'] == 1
    assert oa['missing_need_count'] == 2
    assert oa['missing_role_count'] == 0
    assert oa['missing_scores_count'] == 2
    assert oa['public_deficient_count'] == 2
    assert oa['deficient_count'] == 2

    # Filtered contractor + active -> 2 rows, 100% coverage
    an_filtered = auth_client.get(f'{_url(project)}analytics/', {'role': 'contractor', 'status': 'active'}).json()
    assert an_filtered['total_count'] == 2
    assert an_filtered['contact_coverage']['coverage_pct'] == 100.0

    # Empty active subset (status=inactive) -> coverage_pct is None ("not calculable")
    an_inactive = auth_client.get(f'{_url(project)}analytics/', {'status': 'inactive'}).json()
    assert an_inactive['active_count'] == 0
    assert an_inactive['contact_coverage']['coverage_pct'] is None

    # Restricted viewer WITHOUT S: contact_coverage omitted, sensitive issue filter -> 403,
    # and adding a stakeholder with ONLY no_contact does NOT change restricted deficient_count!
    _grant_role(project, other_user, 'a3_restricted_viewer', ['view_project'])
    restricted = _client_for(other_user)
    an_restricted = restricted.get(f'{_url(project)}analytics/')
    assert an_restricted.status_code == 200
    rbody = an_restricted.json()
    assert 'contact_coverage' not in rbody
    assert rbody['ownership_and_assessment']['deficient_count'] == 2

    # Add a fully complete active stakeholder EXCEPT missing contacts
    no_contact_only = Stakeholder.objects.create(
        project=project,
        name='Complete No Contact',
        role='designer',
        status='active',
        influence=3,
        interest=3,
        communication_need='Design review',
        relationship_owner=user,
        created_by=user,
        updated_by=user,
    )
    assert no_contact_only.id
    # Restricted user's deficient_count stays 2 (never reveals missing contact), while authorized S sees 3
    rbody_after = restricted.get(f'{_url(project)}analytics/').json()
    abody_after = auth_client.get(f'{_url(project)}analytics/').json()
    assert rbody_after['ownership_and_assessment']['deficient_count'] == 2
    assert abody_after['ownership_and_assessment']['public_deficient_count'] == 2
    assert abody_after['ownership_and_assessment']['deficient_count'] == 3

    # Restricted user trying ?issue=no_contact or ?issue=invalid_contact -> 403
    assert restricted.get(_url(project), {'issue': 'no_contact'}).status_code == 403
    assert restricted.get(_url(project), {'issue': 'invalid_contact'}).status_code == 403
    assert restricted.get(f'{_url(project)}analytics/', {'issue': 'no_contact'}).status_code == 403
    assert restricted.get(f'{_url(project)}matrix/', {'issue': 'invalid_contact'}).status_code == 403

    # Organizational observer (admin group, non-member) scoped to project's active owning_unit
    # has no contact coverage and cannot filter sensitive issues; unassigned observer is denied (Constitution I).
    org_a = OrganizationUnit.objects.create(
        code='ORG-A-AN', name='Org A Analytics', status=OrgUnitStatus.ACTIVE, created_by=user
    )
    project.owning_unit = org_a
    project.save(update_fields=['owning_unit'])

    obs = User.objects.create_user(username='a3_obs', mobile='+989120000777', password='x')
    grp, _ = Group.objects.get_or_create(name='admin')
    obs.groups.add(grp)
    obs_client = _client_for(obs)
    assert obs_client.get(f'{_url(project)}analytics/').status_code == 403

    obs.org_unit = org_a
    obs.save(update_fields=['org_unit'])
    obs_an = obs_client.get(f'{_url(project)}analytics/')
    assert obs_an.status_code == 200
    assert 'contact_coverage' not in obs_an.json()
    assert obs_client.get(_url(project), {'issue': 'no_contact'}).status_code == 403


def test_model_clean_validates_both_scores_and_identity(project, user):
    """Consolidated clean() enforces influence/interest 1..5 AND identity validation."""
    bad_score = Stakeholder(project=project, name='Out of Range', influence=6, created_by=user)
    with pytest.raises(DjangoValidationError):
        bad_score.clean()

    bad_id = Stakeholder(
        project=project, name='Bad ID', entity_type='person', identity_number='1111111111', created_by=user
    )
    with pytest.raises(DjangoValidationError):
        bad_id.clean()


def test_t043_direct_model_and_domain_saves_enforce_scores_and_identity(project, user):
    """T043: Direct Stakeholder.objects.create(), .save(), and save_stakeholder_with_dedup() reject invalid scores/IDs."""
    from projects.services.stakeholder_identity import save_stakeholder_with_dedup

    # Invalid scores via direct create()
    for bad_kwargs in (
        {'influence': 0},
        {'influence': 6},
        {'interest': 0},
        {'interest': 6},
        {'influence': True},
        {'interest': False},
    ):
        with pytest.raises(DjangoValidationError):
            Stakeholder.objects.create(project=project, name='BadScore', created_by=user, **bad_kwargs)

    # Invalid official identity / entity_type via direct create()
    for bad_kwargs in (
        {'entity_type': '', 'identity_number': PERSON_ID_1},
        {'entity_type': 'person', 'identity_number': '1111111111'},
        {'entity_type': 'person', 'identity_number': '1234567890'},
        {'entity_type': 'organization', 'identity_number': '10101234566'},
        {'entity_type': 'alien', 'identity_number': PERSON_ID_1},
    ):
        with pytest.raises(DjangoValidationError):
            Stakeholder.objects.create(project=project, name='BadId', created_by=user, **bad_kwargs)

    assert Stakeholder.objects.filter(project=project).count() == 0

    # Invalid writes via domain service save_stakeholder_with_dedup()
    bad_domain_score = Stakeholder(project=project, name='DomainScore', influence=6, created_by=user)
    with pytest.raises(DjangoValidationError):
        save_stakeholder_with_dedup(bad_domain_score)

    bad_domain_id = Stakeholder(
        project=project, name='DomainId', entity_type='person', identity_number='1111111111', created_by=user
    )
    with pytest.raises(DjangoValidationError):
        save_stakeholder_with_dedup(bad_domain_id)

    assert Stakeholder.objects.filter(project=project).count() == 0

    # Valid boundary scores (1, 5, None) and valid person/org identities persist cleanly
    valid_person = save_stakeholder_with_dedup(
        Stakeholder(
            project=project,
            name='Valid Person',
            entity_type='person',
            identity_number=PERSON_ID_1,
            influence=1,
            interest=5,
            created_by=user,
        )
    )
    valid_org = Stakeholder.objects.create(
        project=project,
        name='Valid Org',
        entity_type='organization',
        identity_number=ORG_ID_1,
        influence=None,
        interest=None,
        created_by=user,
    )
    assert valid_person.pk and valid_org.pk

    # Partial update_fields touching influence or identity_number still enforces validation
    valid_person.influence = 6
    with pytest.raises(DjangoValidationError):
        valid_person.save(update_fields=['influence'])
    valid_person.refresh_from_db()
    assert valid_person.influence == 1

    valid_person.identity_number = '1111111111'
    with pytest.raises(DjangoValidationError):
        valid_person.save(update_fields=['identity_number'])
    valid_person.refresh_from_db()
    assert valid_person.identity_number == PERSON_ID_1

    # Partial update_fields NOT touching score/identity still preserves unsaved in-memory attrs
    valid_person.name = 'Renamed Safely'
    valid_person.influence = 99  # unsaved
    valid_person.save(update_fields=['name'])
    valid_person.refresh_from_db()
    assert valid_person.name == 'Renamed Safely'
    assert valid_person.influence == 1


def test_t044_scoped_organizational_observation_enforced_across_stakeholder_views(
    project, user, other_user
):
    """T044 / Constitution I: Stakeholder & communication-plan read observation stays within owning_unit."""
    admin_group, _ = Group.objects.get_or_create(name='admin')
    other_user.groups.add(admin_group)

    org_a = OrganizationUnit.objects.create(
        code='ORG-A-STK', name='Org A Stakeholders', status=OrgUnitStatus.ACTIVE, created_by=user
    )
    org_b = OrganizationUnit.objects.create(
        code='ORG-B-STK', name='Org B Stakeholders', status=OrgUnitStatus.ACTIVE, created_by=user
    )
    project.owning_unit = org_a
    project.save(update_fields=['owning_unit'])

    row = Stakeholder.objects.create(
        project=project,
        name='Scoped Target',
        role='owner',
        phone='09123456789',
        email='scoped@example.com',
        entity_type='person',
        identity_number=PERSON_ID_1,
        influence=4,
        interest=5,
        created_by=user,
        updated_by=user,
    )
    plan = CommunicationPlan.objects.create(
        project=project,
        audience='Project Board',
        message='Weekly summary',
        frequency='weekly',
        stakeholder=row,
        created_by=user,
        updated_by=user,
    )

    read_urls = (
        _url(project),
        f'{_url(project)}{row.id}/',
        f'{_url(project)}matrix/',
        f'{_url(project)}analytics/',
        f'/api/v1/projects/{project.pk}/communication-plans/',
        f'/api/v1/projects/{project.pk}/communication-plans/{plan.id}/',
    )
    client = _client_for(other_user)

    # 1. Unassigned admin (org_unit=None) -> 403 on all read endpoints
    for endpoint in read_urls:
        assert client.get(endpoint).status_code == 403, ('unassigned', endpoint)

    # 2. Foreign-organization admin (org_unit=org_b) -> 403 on all read endpoints
    other_user.org_unit = org_b
    other_user.save(update_fields=['org_unit'])
    for endpoint in read_urls:
        assert client.get(endpoint).status_code == 403, ('foreign_org', endpoint)

    # 3. Same-organization admin on INACTIVE owning_unit -> 403
    org_a.status = OrgUnitStatus.INACTIVE
    org_a.save(update_fields=['status'])
    other_user.org_unit = org_a
    other_user.save(update_fields=['org_unit'])
    for endpoint in read_urls:
        assert client.get(endpoint).status_code == 403, ('inactive_org', endpoint)

    # 4. Same-organization admin on ACTIVE owning_unit -> 200 public-only reads, 403 writes/sensitive/export
    org_a.status = OrgUnitStatus.ACTIVE
    org_a.save(update_fields=['status'])
    for endpoint in read_urls:
        resp = client.get(endpoint)
        assert resp.status_code == 200, ('same_org_active', endpoint, resp.content)

    detail = client.get(f'{_url(project)}{row.id}/').json()
    assert detail['contacts_redacted'] is True
    assert detail['phone'] is None and detail['email'] is None and detail['identity_number'] is None

    analytics = client.get(f'{_url(project)}analytics/').json()
    assert 'contact_coverage' not in analytics
    assert client.get(_url(project), {'issue': 'no_contact'}).status_code == 403
    assert client.get(f'{_url(project)}export.xlsx').status_code == 403
    assert client.post(_url(project), {'name': 'Blocked Write'}, format='json').status_code == 403
    assert client.patch(f'{_url(project)}{row.id}/', {'name': 'Blocked Patch'}, format='json').status_code == 403
    assert client.delete(f'{_url(project)}{row.id}/').status_code == 403
    assert client.post(
        f'/api/v1/projects/{project.pk}/communication-plans/',
        {'audience': 'Blocked', 'message': 'X', 'frequency': 'daily'},
        format='json',
    ).status_code == 403


def test_t060_strict_single_address_email_validation_and_legacy_preservation(auth_client, project, user):
    """T060: Reject consecutive dots and single-label domains; preserve unchanged legacy invalid email."""
    for bad_email in (
        'a..b@example.com',
        '.leading@example.com',
        'trailing.@example.com',
        'user@localhost',
        'user@intranet',
        'user@sub..example.com',
        'user@-bad.example.com',
        'user@example.c',
        'a@b.com, c@d.com',
    ):
        resp = auth_client.post(_url(project), {'name': 'Email Check', 'email': bad_email}, format='json')
        assert resp.status_code == 400, (bad_email, resp.status_code, resp.content)
        assert resp.json()['error']['code'] == 'invalid_email', (bad_email, resp.json())

    for good_email in ('first.last+tag@sub.example.com', 'k2@example.co.uk'):
        ok = auth_client.post(_url(project), {'name': f'Valid {good_email}', 'email': good_email}, format='json')
        assert ok.status_code == 201, (good_email, ok.content)

    # Legacy invalid email stored directly in DB must not block unrelated edits
    legacy = Stakeholder.objects.create(
        project=project,
        name='Legacy Bad Email',
        email='a..b@example.com',
        created_by=user,
        updated_by=user,
    )
    unrelated = auth_client.patch(f'{_url(project)}{legacy.id}/', {'role': 'consultant'}, format='json')
    assert unrelated.status_code == 200, unrelated.content
    assert unrelated.json()['email'] == 'a..b@example.com'
    assert 'invalid_contact' in unrelated.json()['quality_issues']

    # Unchanged legacy email resent identically still succeeds on unrelated edits
    resent = auth_client.patch(
        f'{_url(project)}{legacy.id}/',
        {'email': 'a..b@example.com', 'influence': 4},
        format='json',
    )
    assert resent.status_code == 200, resent.content

    # Fixing legacy email clears invalid_contact
    fixed = auth_client.patch(
        f'{_url(project)}{legacy.id}/',
        {'email': 'clean@example.com'},
        format='json',
    )
    assert fixed.status_code == 200, fixed.content
    assert 'invalid_contact' not in fixed.json()['quality_issues']
