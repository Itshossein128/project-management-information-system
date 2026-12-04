"""Shared A.2 fixtures for permission, link, search, and workbook tests."""

from decimal import Decimal

from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group

from contracts.models import Contract, ContractType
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
from projects.models import Stakeholder
from projects.services import create_project_with_creator
from subcontractors.models import Subcontractor, SubcontractorStatus

User = get_user_model()


def grant(member, *codenames, granted=True):
    for codename in codenames:
        Permission.objects.get_or_create(codename=codename, defaults={'label': codename})
        ProjectMemberPermissionOverride.objects.update_or_create(
            member=member,
            permission_codename=codename,
            defaults={'is_granted': granted},
        )


def make_user(username, mobile, *, org_unit=None, admin=False, superuser=False):
    user = User.objects.create_user(
        username=username,
        mobile=mobile,
        full_name=username,
        password='testpass123',
    )
    if admin:
        user.groups.add(Group.objects.get_or_create(name='admin')[0])
    if superuser:
        user.is_superuser = True
        user.save(update_fields=['is_superuser'])
    if org_unit is not None:
        user.org_unit = org_unit
        user.save(update_fields=['org_unit'])
    return user


def make_project(creator, code, name, owning_unit=None):
    from django.utils import timezone
    from projects.models import ProjectStatus

    project = create_project_with_creator(
        creator=creator,
        project_code=code,
        project_name=name,
        employer='Employer',
        start_date='2024-01-01',
    )
    project.status = ProjectStatus.ACTIVE
    project.scope_description = 'scope'
    project.contract_amount = 1
    project.budget_approved_at = timezone.now()
    project.owning_unit = owning_unit
    project.save()
    return project


def member_with_role(project, user, codenames):
    role = Role.objects.create(role_name=f'a2-{user.username}-{project.project_code}'[:60])
    for codename in codenames:
        Permission.objects.get_or_create(codename=codename, defaults={'label': codename})
        RolePermission.objects.create(role=role, permission_codename=codename)
    member = ProjectMember.objects.create(project=project, user=user, status=MemberStatus.ACTIVE)
    ProjectMemberRole.objects.create(member=member, role=role)
    return member


def contract(project, user, number, *, contract_type=ContractType.SUBCONTRACT, status='active', deleted=False, amount='1000.00'):
    row = Contract.objects.create(
        project=project,
        contract_number=number,
        contract_type=contract_type,
        counterparty=number,
        status=status,
        original_amount=Decimal(amount),
        adjusted_amount=Decimal(amount),
        created_by=user,
        updated_by=user,
    )
    if deleted:
        row.soft_delete(user=user)
    return row


def subcontractor(project, user, name, *, status=SubcontractorStatus.ACTIVE, contract_row=None, phone='', responsible=''):
    return Subcontractor.objects.create(
        project=project,
        company_name=name,
        status=status,
        contract=contract_row,
        phone=phone,
        responsible_person=responsible,
        created_by=user,
        updated_by=user,
    )


def stakeholder(project, user, name):
    return Stakeholder.objects.create(
        project=project,
        name=name,
        role='contractor',
        created_by=user,
        updated_by=user,
    )


def create_org_units(user):
    owner = OrganizationUnit.objects.create(code='a2_owner', name='Owner', status=OrgUnitStatus.ACTIVE, created_by=user)
    other = OrganizationUnit.objects.create(code='a2_other', name='Other', status=OrgUnitStatus.ACTIVE, created_by=user)
    return owner, other
