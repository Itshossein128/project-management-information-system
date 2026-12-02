import pytest
from django.contrib.auth import get_user_model
from django.contrib.auth.models import Group

from master_data.models import MemberStatus, ProjectMember, ProjectMemberRole, Role
from projects.models import Project
from projects.services import create_project_with_creator

User = get_user_model()


@pytest.fixture(autouse=True)
def test_cache_backend(settings):
    """Use in-memory cache in tests (ratelimit + API cache)."""
    settings.CACHES = {
        'default': {
            'BACKEND': 'django.core.cache.backends.locmem.LocMemCache',
        }
    }
    settings.PASSWORD_HASHERS = [
        'django.contrib.auth.hashers.MD5PasswordHasher',
    ]
    settings.IMPORT_PREPARE_INLINE = True
    settings.IMPORT_CONTAINMENT_REQUIRED = False
    settings.IMPORT_ADMISSION_REQUIRES_CATCHUP = False


@pytest.fixture
def user(db):
    return User.objects.create_user(
        username='testuser',
        mobile='+989121234567',
        full_name='Test User',
        password='testpass123',
    )


@pytest.fixture
def other_user(db):
    return User.objects.create_user(
        username='otheruser',
        mobile='+989121234568',
        full_name='Other User',
        password='testpass123',
    )


def _ensure_role_permissions(role_name: str) -> Role:
    from master_data.models import Permission, Role, RolePermission
    from permissions.constants import (
        DEFAULT_ROLE_DESCRIPTIONS,
        DEFAULT_ROLE_PERMISSIONS,
        PERMISSIONS,
    )
    role, _ = Role.objects.get_or_create(
        role_name=role_name,
        defaults={'description': DEFAULT_ROLE_DESCRIPTIONS.get(role_name, '')},
    )
    if not role.role_permissions.exists():
        for codename, label in PERMISSIONS.items():
            Permission.objects.get_or_create(codename=codename, defaults={'label': label})
        for codename in DEFAULT_ROLE_PERMISSIONS.get(role_name, []):
            RolePermission.objects.get_or_create(role=role, permission_codename=codename)
    return role


@pytest.fixture
def project_manager_role(db):
    return _ensure_role_permissions('project_manager')


@pytest.fixture
def project_controls_role(db):
    return _ensure_role_permissions('project_controls')


@pytest.fixture
def finance_manager_role(db):
    return _ensure_role_permissions('finance_manager')


@pytest.fixture
def viewer_role(db):
    return _ensure_role_permissions('viewer')


@pytest.fixture
def project(db, user, project_manager_role):
    from django.utils import timezone

    from projects.models import ProjectStatus

    project = create_project_with_creator(
        creator=user,
        project_code='PRJ-001',
        project_name='Test Project',
        employer='Employer Co',
        start_date='2024-01-01',
    )
    # Existing suite expects an operational active project; new API creates drafts.
    project.status = ProjectStatus.ACTIVE
    project.scope_description = 'Test scope'
    if project.contract_amount is None:
        project.contract_amount = 1
    project.budget_approved_at = timezone.now()
    project.save(
        update_fields=[
            'status',
            'scope_description',
            'contract_amount',
            'budget_approved_at',
            'updated_at',
        ],
    )
    return project


@pytest.fixture
def project_approver_client(other_user, project, project_manager_role):
    from rest_framework.test import APIClient

    member, _ = ProjectMember.objects.get_or_create(
        project=project, user=other_user, defaults={'status': MemberStatus.ACTIVE},
    )
    ProjectMemberRole.objects.get_or_create(member=member, role=project_manager_role)
    client = APIClient()
    client.force_authenticate(user=other_user)
    return client


@pytest.fixture
def member(db, project, other_user, viewer_role):
    m = ProjectMember.objects.create(
        project=project,
        user=other_user,
        status=MemberStatus.ACTIVE,
    )
    ProjectMemberRole.objects.create(member=m, role=viewer_role)
    return m


@pytest.fixture
def site_supervisor_role(db):
    return _ensure_role_permissions('site_supervisor')


@pytest.fixture
def viewer_member(db, project, other_user, site_supervisor_role):
    """Member with view_reports (site_supervisor role)."""
    m = ProjectMember.objects.create(
        project=project,
        user=other_user,
        status=MemberStatus.ACTIVE,
    )
    ProjectMemberRole.objects.create(member=m, role=site_supervisor_role)
    return m


@pytest.fixture
def wbs(db, project):
    from wbs.services import create_wbs_node

    node, _ = create_wbs_node(project_id=project.id, wbs_code='1', wbs_name='Root')
    return node


@pytest.fixture
def activity(db, project, wbs, user):
    from projects.models import Activity

    return Activity.objects.create(
        project=project,
        wbs=wbs,
        activity_code='A1',
        activity_name='Activity 1',
        total_quantity=100,
        created_by=user,
        updated_by=user,
    )


@pytest.fixture
def unit(db):
    from master_data.models import Unit

    return Unit.objects.create(unit_name='Cubic meter', unit_symbol='m3')


@pytest.fixture
def approved_measurement(db, activity, unit, user):
    """Quantity-method measurement definition approved for ``activity`` (total 100)."""
    from schedule.services.measurement_service import approve_definition, get_or_create_definition, update_draft

    definition = get_or_create_definition(activity, user)
    update_draft(
        definition,
        {'method': 'quantity', 'total_quantity': 100, 'unit_id': str(unit.id)},
        user,
    )
    approve_definition(definition, user)
    definition.refresh_from_db()
    return definition


@pytest.fixture
def api_client():
    from rest_framework.test import APIClient

    return APIClient()


@pytest.fixture
def auth_client(api_client, user):
    api_client.force_authenticate(user=user)
    return api_client
