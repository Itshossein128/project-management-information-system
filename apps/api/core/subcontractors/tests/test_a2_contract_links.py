"""Contract option and atomic link changes."""

from concurrent.futures import ThreadPoolExecutor
from decimal import Decimal
from threading import Event

import pytest
from django.db import connection, connections, transaction
from rest_framework.test import APIClient

from contracts.models import Contract, ContractType
from subcontractors.models import Subcontractor
from subcontractors.tests.a2_factory import contract, make_project, make_user, member_with_role, subcontractor

BASE = '/api/v1/projects/{project_id}/subcontractors'


def _editor(project):
    user = make_user(f'a2-link-{project.project_code}', '+989120000030')
    member_with_role(project, user, ['view_contracts', 'edit_contracts', 'view_costs'])
    return user


@pytest.mark.django_db
def test_contract_options_and_atomic_rejection(api_client, user):
    project = make_project(user, 'A2-LINK', 'Links')
    other_owner = make_user('a2-link-b', '+989120000031')
    other = make_project(other_owner, 'A2-LINK-B', 'Links B')
    editor = _editor(project)
    valid = [
        contract(project, user, f'C-{status}', status=status)
        for status in ('draft', 'active', 'suspended', 'completed', 'terminated')
    ]
    deleted = contract(project, user, 'C-AX', deleted=True)
    main = contract(project, user, 'C-AM', contract_type=ContractType.MAIN)
    foreign = contract(other, other_owner, 'C-B1')
    record = subcontractor(project, user, 'پیوند', contract_row=valid[1])
    record.discipline = 'قبل'
    record.save(update_fields=['discipline', 'updated_at'])
    stamp = record.updated_at

    api_client.force_authenticate(user=editor)
    options = api_client.get(f'{BASE.format(project_id=project.id)}/contract-options/')
    assert options.status_code == 200
    ids = {row['id'] for row in options.data['results']}
    assert ids == {str(row.id) for row in valid}
    assert str(deleted.id) not in ids
    assert str(main.id) not in ids
    assert str(foreign.id) not in ids

    base = f'{BASE.format(project_id=project.id)}/'
    for eligible in valid:
        created = api_client.post(base, {'company_name': 'جدید', 'contract': str(eligible.id)}, format='json')
        assert created.status_code == 201
        assert created.data['contract'] == str(eligible.id)
        assert created.data['contract_state'] == 'linked'
        changed = api_client.patch(
            f"{base}{created.data['id']}/", {'contract': str(eligible.id)}, format='json',
        )
        assert changed.status_code == 200
        assert changed.data['contract'] == str(eligible.id)

    bare = api_client.post(
        f'{BASE.format(project_id=project.id)}/',
        {'company_name': 'بی‌قرارداد'},
        format='json',
    )
    assert bare.status_code == 201
    assert bare.data['contract_state'] == 'unlinked'

    for bad in (deleted.id, main.id, foreign.id, '00000000-0000-0000-0000-000000000099', 'not-a-uuid'):
        before = record.discipline
        count = Subcontractor.objects.filter(project=project).count()
        rejected_create = api_client.post(base, {'company_name': 'رد', 'contract': str(bad)}, format='json')
        assert rejected_create.status_code == 400
        assert rejected_create.data['error']['code'] == 'invalid_subcontractor_contract'
        assert 'contract' in rejected_create.data['error']['details']
        response = api_client.patch(
            f'{BASE.format(project_id=project.id)}/{record.id}/',
            {'contract': str(bad), 'discipline': 'بعد'},
            format='json',
        )
        assert response.status_code == 400
        assert response.data['error']['code'] == 'invalid_subcontractor_contract'
        assert 'contract' in response.data['error']['details']
        record.refresh_from_db()
        assert record.discipline == before
        assert record.updated_at == stamp
        assert record.contract_id == valid[1].id
        assert Subcontractor.objects.filter(project=project).count() == count

    cleared = api_client.patch(
        f'{BASE.format(project_id=project.id)}/{record.id}/',
        {'contract': None},
        format='json',
    )
    assert cleared.status_code == 200
    assert cleared.data['contract_state'] == 'unlinked'

    replaced = api_client.patch(
        f'{BASE.format(project_id=project.id)}/{record.id}/',
        {'contract': str(valid[2].id)},
        format='json',
    )
    assert replaced.status_code == 200
    assert replaced.data['contract'] == str(valid[2].id)

    stale = subcontractor(project, user, 'قدیمی', contract_row=deleted)
    kept = api_client.patch(
        f'{BASE.format(project_id=project.id)}/{stale.id}/',
        {'discipline': 'همان'},
        format='json',
    )
    assert kept.status_code == 200
    assert kept.data['contract'] is None
    assert kept.data['contract_state'] == 'unavailable'
    stale.refresh_from_db()
    assert stale.contract_id == deleted.id
    assert Decimal(replaced.data['financial_summary']['outstanding']) == Decimal('0')


@pytest.mark.django_db(transaction=True)
@pytest.mark.parametrize('change', [
    {'is_deleted': True},
    {'contract_type': ContractType.MAIN},
])
def test_patch_waits_for_contract_change_and_rejects_atomically(user, change):
    project = make_project(user, 'A2-LINK-RACE', 'Link race')
    editor = _editor(project)
    candidate = contract(project, user, 'A2-RACE')
    row = subcontractor(project, user, 'Unchanged')
    endpoint = f'{BASE.format(project_id=project.id)}/{row.id}/'
    before = row.updated_at
    attempting_contract_lock = Event()

    def watch_contract_lock(execute, sql, params, many, context):
        if 'FOR UPDATE' in sql and 'FROM "contracts"' in sql:
            attempting_contract_lock.set()
        return execute(sql, params, many, context)

    def assign():
        client = APIClient()
        client.force_authenticate(user=editor)
        try:
            with connection.execute_wrapper(watch_contract_lock):
                return client.patch(
                    endpoint, {'contract': str(candidate.pk), 'company_name': 'Rejected'}, format='json',
                )
        finally:
            connections.close_all()

    with ThreadPoolExecutor(max_workers=1) as pool:
        with transaction.atomic():
            Contract.objects.filter(pk=candidate.pk).update(**change)
            pending = pool.submit(assign)
            assert attempting_contract_lock.wait(timeout=10)
            assert not pending.done()
        response = pending.result(timeout=10)

    assert response.status_code == 400
    assert response.data['error']['code'] == 'invalid_subcontractor_contract'
    row.refresh_from_db()
    assert row.contract_id is None
    assert row.company_name == 'Unchanged'
    assert row.updated_at == before


def _detail_text(value) -> str:
    if isinstance(value, (list, tuple)):
        return str(value[0])
    return str(value)


@pytest.mark.django_db
@pytest.mark.parametrize('language,invalid_contract,company_required,score_range,resolved_date', [
    (
        'fa',
        'قرارداد انتخاب‌شده برای این پرونده قابل استفاده نیست.',
        'نام شرکت الزامی است',
        'progress_score باید بین 0 و 10 باشد',
        'تاریخ رفع اخطار الزامی است',
    ),
    (
        'en',
        'The selected contract cannot be used for this record.',
        'Company name is required',
        'progress_score must be between 0 and 10',
        'Resolution date is required',
    ),
])
def test_validation_messages_follow_accept_language(
    api_client, user, language, invalid_contract, company_required, score_range, resolved_date,
):
    project = make_project(user, f'A2-LANG-{language.upper()}', f'Lang {language}')
    editor = _editor(project)
    foreign_owner = make_user(f'a2-lang-other-{language}', f'+98912000004{0 if language == "fa" else 1}')
    foreign_project = make_project(foreign_owner, f'A2-LANG-B-{language.upper()}', 'Other')
    foreign = contract(foreign_project, foreign_owner, f'C-LANG-{language}')
    record = subcontractor(project, user, f'Lang {language}')
    api_client.force_authenticate(user=editor)
    headers = {'HTTP_ACCEPT_LANGUAGE': language}

    rejected = api_client.patch(
        f'{BASE.format(project_id=project.id)}/{record.id}/',
        {'contract': str(foreign.id)},
        format='json',
        **headers,
    )
    assert rejected.status_code == 400
    assert rejected.data['error']['code'] == 'invalid_subcontractor_contract'
    assert _detail_text(rejected.data['error']['details']['contract']) == invalid_contract

    blank_name = api_client.post(
        f'{BASE.format(project_id=project.id)}/',
        {'company_name': '   '},
        format='json',
        **headers,
    )
    assert blank_name.status_code == 400
    assert _detail_text(blank_name.data['error']['details']['company_name']) == company_required

    bad_score = api_client.post(
        f'{BASE.format(project_id=project.id)}/{record.id}/scores/',
        {
            'score_date': '2026-01-15',
            'progress_score': 11,
            'quality_score': 7,
            'hse_score': 7,
            'payment_compliance_score': 7,
            'cooperation_score': 7,
        },
        format='json',
        **headers,
    )
    assert bad_score.status_code == 400
    assert _detail_text(bad_score.data['error']['details']['progress_score']) == score_range

    warning = api_client.post(
        f'{BASE.format(project_id=project.id)}/{record.id}/warnings/',
        {
            'warning_date': '2026-01-15',
            'warning_type': 'written',
            'reason': 'x' * 24,
        },
        format='json',
        **headers,
    )
    assert warning.status_code == 201
    unresolved = api_client.patch(
        f'{BASE.format(project_id=project.id)}/{record.id}/warnings/{warning.data["id"]}/',
        {'resolved': True},
        format='json',
        **headers,
    )
    assert unresolved.status_code == 400
    assert _detail_text(unresolved.data['error']['details']['resolved_date']) == resolved_date
