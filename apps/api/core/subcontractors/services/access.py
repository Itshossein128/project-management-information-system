"""Effective A.2 access. Observation never grants sensitive fields, export, or edits."""

from __future__ import annotations

from master_data.models import OrgUnitStatus
from permissions.project import active_member_has_codename, has_organizational_observation
from projects.models import Project


def same_unit_observer(user, project_id) -> bool:
    """Admin or superuser whose org unit is the project's active owning unit."""
    if not has_organizational_observation(user):
        return False
    org_unit_id = getattr(user, 'org_unit_id', None)
    if not org_unit_id or not project_id:
        return False
    return Project.objects.filter(
        pk=project_id,
        owning_unit_id=org_unit_id,
        owning_unit__status=OrgUnitStatus.ACTIVE,
    ).exists()


def can_read_operational(user, project_id) -> bool:
    if not user or not getattr(user, 'is_authenticated', False) or not project_id:
        return False
    if active_member_has_codename(user, project_id, 'view_contracts'):
        return True
    return same_unit_observer(user, project_id)


def can_edit(user, project_id) -> bool:
    return active_member_has_codename(user, project_id, 'edit_contracts')


def can_view_contacts(user, project_id) -> bool:
    return active_member_has_codename(user, project_id, 'view_sensitive_contacts')


def can_view_costs(user, project_id) -> bool:
    return active_member_has_codename(user, project_id, 'view_costs')


def can_view_evaluations(user, project_id) -> bool:
    return active_member_has_codename(user, project_id, 'view_subcontractor_evaluations')


def can_export(user, project_id) -> bool:
    return (
        active_member_has_codename(user, project_id, 'view_contracts')
        and active_member_has_codename(user, project_id, 'export_subcontractors')
    )


def permission_flags(user, project_id) -> dict:
    return {
        'show_contacts': can_view_contacts(user, project_id),
        'show_costs': can_view_costs(user, project_id),
        'show_evaluations': can_view_evaluations(user, project_id),
        'show_export': can_export(user, project_id),
    }
