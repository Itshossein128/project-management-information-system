"""Search and role-specific result sets."""

import pytest

from subcontractors.models import SubcontractorStatus, SubcontractorWarning, WarningType
from subcontractors.tests.a2_factory import make_project, make_user, member_with_role, subcontractor
from datetime import date

BASE = '/api/v1/projects/{project_id}/subcontractors'


def _seed(user):
    project = make_project(user, 'A2-SEARCH', 'Search')
    rows = {
        'S-A1': subcontractor(project, user, 'سازه شرق', responsible='ندا صادقی', phone='09120000001'),
        'S-A2': subcontractor(project, user, 'راه غرب', responsible='شرق‌پور', phone='09120000002'),
        'S-A3': subcontractor(project, user, 'سازه شرق ۲'),
        'S-A4': subcontractor(project, user, 'سازه شرق ۳', status=SubcontractorStatus.SUSPENDED),
        'S-A5': subcontractor(project, user, 'بنای فردا', responsible='کسی دیگر'),
    }
    for key in ('S-A1', 'S-A2', 'S-A5'):
        SubcontractorWarning.objects.create(
            subcontractor=rows[key],
            warning_date=date(2024, 1, 1),
            warning_type=WarningType.WRITTEN,
            reason='باز',
            issued_by=user,
            created_by=user,
            updated_by=user,
        )
    return project, rows


@pytest.mark.django_db
def test_search_respects_contact_permission_and_normalization(api_client, user):
    project, rows = _seed(user)
    full = make_user('a2-search-full', '+989120000041')
    member_with_role(project, full, ['view_contracts', 'view_sensitive_contacts'])
    blind = make_user('a2-search-blind', '+989120000042')
    member_with_role(project, blind, ['view_contracts'])
    url = f'{BASE.format(project_id=project.id)}/'

    api_client.force_authenticate(user=full)
    east = api_client.get(url, {'q': 'شرق'})
    assert {row['id'] for row in east.data['results']} == {str(rows[key].id) for key in ('S-A1', 'S-A2', 'S-A3', 'S-A4')}
    assert east.data['count'] == 4
    nada = api_client.get(url, {'q': 'ندا'})
    assert [row['id'] for row in nada.data['results']] == [str(rows['S-A1'].id)]
    combo = api_client.get(url, {'q': 'شرق', 'status': 'active', 'risk_only': 'true'})
    assert {row['id'] for row in combo.data['results']} == {str(rows['S-A1'].id), str(rows['S-A2'].id)}
    assert combo.data['count'] == 2
    phone = api_client.get(url, {'q': '09120000001'})
    assert phone.data['count'] == 0
    spaced = api_client.get(url, {'q': '  سازه   شرق  '})
    assert {row['id'] for row in spaced.data['results']} == {row['id'] for row in api_client.get(url, {'q': 'سازه شرق'}).data['results']}

    rows['S-A5'].company_name = 'کیفیت‌کار'
    rows['S-A5'].save(update_fields=['company_name'])
    yeh = api_client.get(url, {'q': 'كيفيت'})
    assert [row['id'] for row in yeh.data['results']] == [str(rows['S-A5'].id)]

    api_client.force_authenticate(user=blind)
    hidden = api_client.get(url, {'q': 'شرق', 'status': 'active', 'risk_only': 'true'})
    assert [row['id'] for row in hidden.data['results']] == [str(rows['S-A1'].id)]
    assert hidden.data['results'][0]['responsible_person'] is None
    assert api_client.get(url, {'q': 'ندا'}).data['count'] == 0


@pytest.mark.django_db
def test_latin_discipline_whitespace_zero_and_project_isolation(api_client, user):
    project_a, rows = _seed(user)
    rows['S-A1'].discipline = 'Civil'
    rows['S-A1'].company_name = 'Alpha Builders'
    rows['S-A1'].save(update_fields=['discipline', 'company_name'])
    rows['S-A2'].discipline = 'Electrical'
    rows['S-A2'].save(update_fields=['discipline'])
    owner_b = make_user('a2-search-b-owner', '+989120000043')
    project_b = make_project(owner_b, 'A2-SEARCH-B', 'Search B')
    foreign = subcontractor(project_b, owner_b, 'Alpha Builders')
    reader = make_user('a2-search-latin', '+989120000044')
    member_with_role(project_a, reader, ['view_contracts', 'view_sensitive_contacts'])
    member_with_role(project_b, reader, ['view_contracts'])
    url_a = f'{BASE.format(project_id=project_a.id)}/'
    url_b = f'{BASE.format(project_id=project_b.id)}/'
    api_client.force_authenticate(user=reader)

    latin = api_client.get(url_a, {'q': 'alpha'})
    assert [row['id'] for row in latin.data['results']] == [str(rows['S-A1'].id)]
    upper = api_client.get(url_a, {'q': 'ALPHA'})
    assert [row['id'] for row in upper.data['results']] == [str(rows['S-A1'].id)]

    by_discipline = api_client.get(url_a, {'discipline': 'civil'})
    assert {row['id'] for row in by_discipline.data['results']} == {str(rows['S-A1'].id)}

    whitespace = api_client.get(url_a, {'q': '   '})
    assert whitespace.data['count'] == api_client.get(url_a).data['count']

    zero = api_client.get(url_a, {'q': 'zzzz-no-match'})
    assert zero.data['count'] == 0
    assert zero.data['results'] == []

    isolated = api_client.get(url_b, {'q': 'Alpha'})
    assert [row['id'] for row in isolated.data['results']] == [str(foreign.id)]
    assert str(rows['S-A1'].id) not in {row['id'] for row in isolated.data['results']}
