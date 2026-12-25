"""Report self-approval policy helpers (project manager exception)."""
from __future__ import annotations

from permissions.project import _get_active_member

PROJECT_MANAGER_ROLE_NAME = 'project_manager'


def is_project_manager_report_approver(user, project_id) -> bool:
    """True only for an active user holding the built-in project_manager role
    on ``project_id`` via an active ProjectMember with effective ``approve_reports``.
    """
    if not project_id or not user or not getattr(user, 'is_authenticated', False):
        return False
    if not getattr(user, 'is_active', False):
        return False
    member = _get_active_member(user, project_id)
    if member is None:
        return False
    if not member.has_permission('approve_reports'):
        return False
    return any(
        mr.role.role_name == PROJECT_MANAGER_ROLE_NAME and mr.role.project_id is None
        for mr in member.member_roles.all()
    )


def is_unit_report_self_approval_violation(report, user) -> bool:
    """Return True when SoD blocks ``user`` from approving unit ``report``."""
    user_id = getattr(user, 'id', None)
    if user_id is None:
        return False
    is_contributor = (
        report.created_by_id == user_id
        or report.submitted_by_id == user_id
    )
    if not is_contributor:
        return False
    return not is_project_manager_report_approver(user, report.project_id)
