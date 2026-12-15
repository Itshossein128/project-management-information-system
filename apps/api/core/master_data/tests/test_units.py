import pytest
from rest_framework.test import APIClient

from master_data.models import Unit


@pytest.mark.django_db
def test_steward_can_create_measurement_unit(hr_client):
    resp = hr_client.post(
        '/api/v1/measurement-units/',
        {'unit_name': 'Pipe spool', 'unit_symbol': 'spool'},
        format='json',
    )
    assert resp.status_code == 201, resp.content
    body = resp.json()
    assert body['unit_name'] == 'Pipe spool'
    assert body['unit_symbol'] == 'spool'
    assert Unit.objects.filter(unit_name='Pipe spool').exists()


@pytest.mark.django_db
def test_staff_cannot_create_measurement_unit(staff_client):
    resp = staff_client.post(
        '/api/v1/measurement-units/',
        {'unit_name': 'Staff unit', 'unit_symbol': 'su'},
        format='json',
    )
    assert resp.status_code == 403, resp.content
    assert not Unit.objects.filter(unit_name='Staff unit').exists()


@pytest.mark.django_db
def test_blank_measurement_unit_name_rejected(hr_client):
    count_before = Unit.objects.count()
    resp = hr_client.post(
        '/api/v1/measurement-units/',
        {'unit_name': '   ', 'unit_symbol': ''},
        format='json',
    )
    assert resp.status_code == 400, resp.content
    assert Unit.objects.count() == count_before


@pytest.mark.django_db
def test_duplicate_measurement_unit_name_rejected(hr_client):
    first = hr_client.post(
        '/api/v1/measurement-units/',
        {'unit_name': 'Meter', 'unit_symbol': 'm'},
        format='json',
    )
    assert first.status_code == 201, first.content
    second = hr_client.post(
        '/api/v1/measurement-units/',
        {'unit_name': 'meter', 'unit_symbol': 'M'},
        format='json',
    )
    assert second.status_code == 400, second.content
    assert Unit.objects.filter(unit_name__iexact='meter').count() == 1


@pytest.mark.django_db
def test_steward_can_retire_and_restore_unit_without_removing_reference(hr_client, staff_user):
    unit = Unit.objects.create(unit_name='Custom kit', unit_symbol='kit')
    url = f'/api/v1/measurement-units/{unit.pk}/availability/'
    staff_client = APIClient()
    staff_client.force_authenticate(user=staff_user)
    assert staff_client.patch(url, {'is_active': False}, format='json').status_code == 403
    result = hr_client.patch(url, {'is_active': False}, format='json')
    assert result.status_code == 200
    assert result.json()['is_active'] is False
    unit.refresh_from_db()
    assert unit.unit_symbol == 'kit'
    assert unit.is_active is False
    result = hr_client.patch(url, {'is_active': True}, format='json')
    assert result.status_code == 200
    assert result.json()['is_active'] is True
