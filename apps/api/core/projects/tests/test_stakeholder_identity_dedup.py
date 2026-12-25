"""A.3.02 stakeholder identity policy regression tests."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from django.db import IntegrityError, connections, transaction
from rest_framework.test import APIClient

from master_data.models import RolePermission
from projects.models import Stakeholder
from projects.services import create_project_with_creator
from subcontractors.models import Subcontractor

pytestmark = pytest.mark.django_db

PERSON = dict(name='کیان', role='contractor', entity_type='person', identity_number='1234567891')


@pytest.fixture
def url(project):
    return f'/api/v1/projects/{project.pk}/stakeholders/'


def post(client, url, expected=201, **payload):
    response = client.post(url, payload, format='json')
    assert response.status_code == expected, response.content
    return response.json()


@pytest.mark.parametrize('kind,number,code', [
    ('', '1234567891', 'entity_type_required_for_identity'),
    ('person', '1234567890', 'invalid_national_id'),
    ('person', '1111111111', 'invalid_national_id'),
    ('person', '123', 'invalid_national_id'),
    ('organization', '10101234566', 'invalid_organization_national_id'),
    ('organization', '11111111111', 'invalid_organization_national_id'),
])
def test_invalid(auth_client, url, kind, number, code):
    result = post(auth_client, url, 400, name='A', entity_type=kind, identity_number=number)
    assert result['error']['code'] == code


def test_optional_and_organization(auth_client, url):
    assert post(auth_client, url, name='A')['identity_number'] == ''
    post(auth_client, url, name='B', entity_type='organization', identity_number='۱۰۱۰۱۲۳۴۵۶۵')
    post(auth_client, url, 409, name='C', entity_type='organization', identity_number='10101234565')


def test_conflict_and_constraint(auth_client, url, project, user):
    post(auth_client, url, **PERSON)
    alias = dict(PERSON, name='Other', role='پیمانکار', identity_number='۱۲۳-۴۵۶۷۸۹۱')
    error = post(auth_client, url, 409, **alias, confirm_duplicate=True)['error']
    assert error['code'] == 'stakeholder_duplicate_identity'
    assert error['details']['can_continue'] is False
    with pytest.raises(IntegrityError), transaction.atomic():
        Stakeholder.objects.create(project=project, created_by=user, **alias)


def test_scopes(auth_client, url, project, user):
    Subcontractor.objects.create(project=project, company_name=PERSON['name'], created_by=user)
    post(auth_client, url, **PERSON)
    post(auth_client, url, **dict(PERSON, status='inactive'))
    post(auth_client, url, **dict(PERSON, role='owner'))
    post(auth_client, url, **dict(PERSON, identity_number='1234567903'))
    other = create_project_with_creator(creator=user, project_code='OTHER', project_name='Other',
                                        employer='Other', start_date='2024-01-01')
    post(auth_client, url.replace(str(project.pk), str(other.pk)), **PERSON)


@pytest.mark.django_db(transaction=True)
def test_concurrent_create(user, project, url, monkeypatch):
    barrier = Barrier(2)
    original = Stakeholder.save

    def synchronized_save(self, *args, **kwargs):
        barrier.wait(timeout=10)
        return original(self, *args, **kwargs)

    def submit():
        try:
            client = APIClient()
            client.force_authenticate(user=user)
            return client.post(url, PERSON, format='json')
        finally:
            connections.close_all()

    monkeypatch.setattr(Stakeholder, 'save', synchronized_save)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = sorted(pool.map(lambda _: submit(), range(2)), key=lambda r: r.status_code)
    assert [r.status_code for r in results] == [201, 409]
    assert results[1].json()['error']['code'] == 'stakeholder_duplicate_identity'
    assert Stakeholder.objects.filter(project=project).count() == 1


CONTACT = dict(name='کاوه يگانه', role='contractor', phone='09123456789', email='K@example.com')


@pytest.mark.parametrize('contact,channel', [
    ({'phone': '+98 ۹۱۲-۳۴۵-۶۷۸۹'}, 'phone'),
    ({'phone': '00989123456789'}, 'phone'),
    ({'email': 'k@EXAMPLE.com'}, 'email'),
])
def test_warning(auth_client, url, contact, channel):
    post(auth_client, url, **CONTACT)
    payload = dict(name='كاوه‌ یگانه', role='پیمانکار', **contact)
    error = post(auth_client, url, 409, **payload)['error']
    assert error['code'] == 'stakeholder_possible_duplicate'
    assert error['details']['matched_channels'] == [channel]
    assert error['details']['requires_confirmation'] is True
    post(auth_client, url, **payload, confirm_duplicate=True)


def test_allowed_matches(auth_client, url, project, user):
    post(auth_client, url, **CONTACT)
    post(auth_client, url, **dict(CONTACT, name='Different'))
    post(auth_client, url, **dict(CONTACT, role='owner'))
    post(auth_client, url, **dict(CONTACT, phone='', email=''))
    post(auth_client, url, **dict(CONTACT, phone='', email=''))
    for ext in ('#101', ' داخلی ۱۰۲'):
        post(auth_client, url, **dict(CONTACT, phone='02188776655' + ext, email=''))
    post(auth_client, url, 409, **dict(CONTACT, phone='+982188776655 ext 101', email=''))
    for number in ('1234567891', '1234567903'):
        post(auth_client, url, **dict(PERSON, identity_number=number, phone=CONTACT['phone']))
    other = create_project_with_creator(creator=user, project_code='OTHER', project_name='Other',
                                        employer='Other', start_date='2024-01-01')
    post(auth_client, url.replace(str(project.pk), str(other.pk)), **CONTACT)


def test_neutral_errors(auth_client, url, project_manager_role):
    RolePermission.objects.filter(role=project_manager_role, permission_codename='view_sensitive_contacts').delete()
    created = post(auth_client, url, **dict(PERSON, phone=CONTACT['phone']))
    assert created['contacts_redacted'] and created['identity_number'] is None
    for number, code in [('', 'stakeholder_possible_duplicate'), (PERSON['identity_number'], 'stakeholder_duplicate_identity')]:
        payload = dict(PERSON, phone=CONTACT['phone'], identity_number=number)
        error = post(auth_client, url, 409, **payload)['error']
        assert error['code'] == code
        assert not {'matched_channels', 'candidate_count', 'candidate_id', 'phone', 'email',
                    'identity_number', 'name', 'organization_name'}.intersection(error['details'])
        for secret in (created['id'], PERSON['name'], PERSON['identity_number'], CONTACT['phone']):
            assert secret not in str(error)


def test_patch_conflicts(auth_client, url):
    record = post(auth_client, url, **PERSON)
    detail = url + record['id'] + '/'
    assert auth_client.patch(detail, PERSON, format='json').status_code == 200
    for changes, update in [
        ({'role': 'owner'}, {'role': 'پیمانکار'}),
        ({'status': 'inactive'}, {'status': 'active'}),
        ({'identity_number': '1234567903'}, {'identity_number': PERSON['identity_number']}),
    ]:
        other = post(auth_client, url, **dict(PERSON, **changes))
        response = auth_client.patch(url + other['id'] + '/', update, format='json')
        assert response.status_code == 409
        assert response.json()['error']['code'] == 'stakeholder_duplicate_identity'


def test_patch_warning(auth_client, url):
    post(auth_client, url, **CONTACT)
    detail = url + post(auth_client, url, name='Other')['id'] + '/'
    result = auth_client.patch(detail, CONTACT, format='json')
    assert result.status_code == 409
    assert result.json()['error']['code'] == 'stakeholder_possible_duplicate'
    assert auth_client.patch(detail, dict(CONTACT, confirm_duplicate=True), format='json').status_code == 200
    assert auth_client.patch(detail, {'status': 'inactive'}, format='json').status_code == 200


@pytest.mark.parametrize('payload', [PERSON, CONTACT])
def test_deleted_history(auth_client, url, payload):
    old = post(auth_client, url, **payload)
    detail = url + old['id'] + '/'
    assert auth_client.delete(detail).status_code == 204
    new = post(auth_client, url, **payload)
    assert new['id'] != old['id']
    notice = new['deleted_history_notice']
    assert notice['has_deleted_history'] and notice['count'] == 1
    assert set(notice['records'][0]) == {'id', 'name', 'role', 'deleted_at'}
    assert notice['records'][0]['id'] == old['id']
    assert auth_client.get(detail).status_code == 404
    if payload == PERSON:
        assert auth_client.post(detail + 'restore/').status_code == 409
        assert auth_client.delete(url + new['id'] + '/').status_code == 204
    assert auth_client.post(detail + 'restore/').status_code == 200
    assert auth_client.get(detail).status_code == 200
    assert auth_client.post(detail + 'restore/').status_code == 404


@pytest.mark.parametrize('permission', ['view_deleted_stakeholders', 'edit_project'])
def test_restore_permissions(permission, auth_client, url, project_manager_role, other_user, project):
    from django.contrib.auth.models import Group
    from permissions.project import member_has_codename

    old = post(auth_client, url, **PERSON)
    detail = url + old['id'] + '/'
    assert auth_client.delete(detail).status_code == 204
    RolePermission.objects.filter(role=project_manager_role, permission_codename=permission).delete()
    if permission == 'view_deleted_stakeholders':
        assert post(auth_client, url, **PERSON)['deleted_history_notice'] is None
    assert auth_client.post(detail + 'restore/').status_code == 403
    other_user.groups.add(Group.objects.get_or_create(name='admin')[0])
    assert not member_has_codename(other_user, project.pk, 'view_deleted_stakeholders')
    auth_client.force_authenticate(user=other_user)
    assert auth_client.post(detail + 'restore/').status_code == 403


def test_partial_save_preserves_unsaved_fields(project, user):
    row = Stakeholder.objects.create(project=project, created_by=user, **CONTACT)
    row.name = 'أحـمَد‌  كاظمي ١۲'
    row.phone = 'not saved'
    row.save(update_fields=['name'])
    row.refresh_from_db()
    assert row.normalized_name == 'احمد کاظمی 12'
    assert row.normalized_phone == '+989123456789'
    assert row.phone == CONTACT['phone']


def test_restore_never_crosses_projects(auth_client, project, url, user):
    other = create_project_with_creator(creator=user, project_code='OTHER', project_name='Other',
                                        employer='Other', start_date='2024-01-01')
    row = Stakeholder.objects.create(project=other, created_by=user, **PERSON)
    row.soft_delete(user)
    assert post(auth_client, url, **PERSON)['deleted_history_notice'] is None
    assert auth_client.post(url + str(row.pk) + '/restore/').status_code == 404
    row.refresh_from_db()
    assert row.is_deleted
