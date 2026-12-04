"""Seed the isolated A.2 browser database. Prints a private manifest to stdout."""
import json
import os
import sys
from datetime import date
from pathlib import Path

root = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(root / 'apps/api/core'))
os.environ.setdefault('DJANGO_SETTINGS_MODULE', 'a2_test_settings')
import django
django.setup()
from django.conf import settings
from django.contrib.auth.models import Group

from contracts.models import ContractType
from master_data.models import OrganizationUnit, OrgUnitStatus, ProjectMember
from subcontractors.models import SubcontractorPerformanceScore, SubcontractorStatus, SubcontractorWarning, WarningType
from subcontractors.tests.a2_factory import (
    contract,
    grant,
    make_project,
    make_user,
    member_with_role,
    stakeholder,
    subcontractor,
)

name = settings.DATABASES['default']['NAME']
if not name.startswith('velora_a2_e2e_') or os.environ.get('A2_E2E_DB') != name:
    raise SystemExit('Refusing to seed outside an isolated velora_a2_e2e_* database')

password = 'A2-Only-E2E-123!'
manager = make_user('a2_manager', '+19900000001')
manager.set_password(password)
manager.save(update_fields=['password'])
owner_unit = OrganizationUnit.objects.create(
    code='a2e2e', name='A2 unit', status=OrgUnitStatus.ACTIVE, created_by=manager,
)
manager.org_unit = owner_unit
manager.save(update_fields=['org_unit'])
project_a = make_project(manager, 'A2-E2E-A', 'پروژه الف', owning_unit=owner_unit)
member_b_user = make_user('a2_member_b', '+19900000002')
member_b_user.set_password(password)
member_b_user.save(update_fields=['password'])
project_b = make_project(member_b_user, 'A2-E2E-B', 'پروژه ب', owning_unit=owner_unit)
for account in (manager, member_b_user):
    account.groups.add(Group.objects.get_or_create(name='manager')[0])

manager_member = ProjectMember.objects.get(project=project_a, user=manager)
grant(manager_member, 'view_subcontractor_evaluations', 'export_subcontractors', 'view_sensitive_contacts', 'view_costs')
observer = make_user('a2_observer', '+19900000003')
observer.set_password(password)
observer.save(update_fields=['password'])
observer_member = member_with_role(project_a, observer, ['view_project', 'view_contracts'])
grant(observer_member, 'export_subcontractors')
base = make_user('a2_base', '+19900000004')
base.set_password(password)
base.save(update_fields=['password'])
member_with_role(project_a, base, ['view_project', 'view_contracts'])

references = {
    'a': stakeholder(project_a, manager, 'سازه شرق'),
    'b': stakeholder(project_b, member_b_user, 'سازه شرق'),
}
rows = {
    'S-A1': subcontractor(project_a, manager, 'سازه شرق', responsible='ندا صادقی', phone='09121111111'),
    'S-A2': subcontractor(project_a, manager, 'راه غرب', responsible='شرق‌پور', phone='09122222222'),
    'S-A3': subcontractor(project_a, manager, 'سازه شرق ۲'),
    'S-A4': subcontractor(project_a, manager, 'سازه شرق ۳', status=SubcontractorStatus.SUSPENDED),
    'S-A5': subcontractor(project_a, manager, 'بنای فردا', responsible='کسی'),
    'S-B1': subcontractor(project_b, member_b_user, 'سازه شرق', responsible='ندا صادقی', phone='09121111111'),
}
for key in ('S-A1', 'S-A2', 'S-A5', 'S-B1'):
    SubcontractorWarning.objects.create(
        subcontractor=rows[key], warning_date=date(2024, 1, 1), warning_type=WarningType.WRITTEN,
        reason='باز', issued_by=manager, created_by=manager, updated_by=manager,
    )
contracts = {
    'C-A1': contract(project_a, manager, 'C-A1'),
    'C-A2': contract(project_a, manager, 'C-A2'),
    'C-AX': contract(project_a, manager, 'C-AX', deleted=True),
    'C-AM': contract(project_a, manager, 'C-AM', contract_type=ContractType.MAIN),
    'C-B1': contract(project_b, member_b_user, 'C-B1'),
    'C-stale-fa': contract(project_a, manager, 'C-stale-fa'),
    'C-stale-en': contract(project_a, manager, 'C-stale-en'),
    'C-legacy-fa': contract(project_a, manager, 'C-legacy-fa'),
    'C-legacy-en': contract(project_a, manager, 'C-legacy-en'),
}
rows['S-A1'].contract = contracts['C-A1']
rows['S-A1'].save(update_fields=['contract'])
SubcontractorPerformanceScore.objects.create(
    subcontractor=rows['S-A1'], score_date=date(2024, 1, 1),
    progress_score=8, quality_score=8, hse_score=8, payment_compliance_score=8,
    cooperation_score=8, overall_score=8, evaluator=manager, created_by=manager, updated_by=manager,
)
manifest = {
    'password': password,
    'project_a': str(project_a.id),
    'project_b': str(project_b.id),
    'manager': manager.username,
    'observer': observer.username,
    'base': base.username,
    'member_b': member_b_user.username,
    'records': {key: str(row.id) for key, row in rows.items()},
    'contracts': {key: str(row.id) for key, row in contracts.items()},
    'references': {key: str(row.id) for key, row in references.items()},
}
sys.stdout.buffer.write(json.dumps(manifest).encode())
