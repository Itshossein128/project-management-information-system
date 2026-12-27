import pytest
from django.contrib.auth.models import Group
from rest_framework import status
from rest_framework.test import APIClient

from master_data.models import (
    MemberStatus,
    ProjectMember,
    ProjectMemberPermissionOverride,
    ProjectMemberRole,
    Role,
)
from permissions.constants import PERMISSIONS
from projects.models import Project, ProjectStatus
from projects.services import create_project_with_creator


@pytest.mark.django_db
class TestProjectRegistrationLifecycle:
    def test_status_choices_include_lifecycle(self):
        values = set(ProjectStatus.values)
        for code in (
            'draft',
            'pending_approval',
            'active',
            'suspended',
            'completed',
            'archived',
        ):
            assert code in values

    def test_create_defaults_to_draft(self, auth_client, user):
        user.groups.add(Group.objects.get_or_create(name='manager')[0])
        response = auth_client.post(
            '/api/v1/projects/',
            {
                'project_code': 'DRAFT-001',
                'project_name': 'Draft Project',
                'employer': 'Employer',
                'start_date': '2024-06-01',
                'purpose': 'Build',
                'scope_description': 'Scope A',
                'main_deliverables': 'Deliverable',
                'contract_number': 'C-1',
            },
            format='json',
        )
        assert response.status_code == status.HTTP_201_CREATED
        assert response.data['status'] == 'draft'
        assert response.data['purpose'] == 'Build'
        assert response.data['scope_description'] == 'Scope A'
        assert response.data['main_deliverables'] == 'Deliverable'
        assert response.data['contract_number'] == 'C-1'
        assert response.data.get('budget_approved_at') in (None, '')

    def test_approve_project_permission_exists(self):
        assert 'approve_project' in PERMISSIONS

    def test_submit_and_approve_with_gates(self, auth_client, user, django_user_model, project_manager_role):
        project = create_project_with_creator(
            creator=user,
            project_code='LIFE-001',
            project_name='Lifecycle',
            employer='E',
            start_date='2024-01-01',
        )
        assert project.status == ProjectStatus.DRAFT
        # Clear auto-assigned PM to test gate
        project.project_manager = None
        project.scope_description = ''
        project.contract_amount = None
        project.budget_approved_at = None
        project.budget_approved_by = None
        project.save()

        submit = auth_client.post(f'/api/v1/projects/{project.id}/submit/')
        assert submit.status_code == status.HTTP_200_OK
        assert submit.data['status'] == 'pending_approval'
        project.refresh_from_db()
        assert project.approval_submitted_by_id == user.id

        same_actor = auth_client.post(f'/api/v1/projects/{project.id}/approve/')
        assert same_actor.status_code == status.HTTP_400_BAD_REQUEST
        assert same_actor.data['error']['code'] == 'submitter_cannot_approve'
        project.refresh_from_db()
        assert project.status == ProjectStatus.PENDING_APPROVAL
        assert project.budget_approved_at is None
        assert project.budget_approved_by_id is None

        approver = django_user_model.objects.create_user(
            username='life-approver',
            mobile='+989121230799',
            password='password',
        )
        member = ProjectMember.objects.create(
            project=project,
            user=approver,
            status=MemberStatus.ACTIVE,
        )
        ProjectMemberRole.objects.create(member=member, role=project_manager_role)
        approver_client = APIClient()
        approver_client.force_authenticate(user=approver)

        bad = approver_client.post(f'/api/v1/projects/{project.id}/approve/')
        assert bad.status_code == status.HTTP_400_BAD_REQUEST
        err = bad.data.get('error') or {}
        assert err.get('code') == 'activation_gates_failed' or 'activation_gates' in str(bad.data)
        details = err.get('details') or bad.data
        missing = details.get('missing') if isinstance(details, dict) else None
        if missing is None and isinstance(details, dict):
            nested = details.get('detail')
            if isinstance(nested, dict):
                missing = nested.get('missing')
        assert missing is None or 'project_manager' in missing
        project.refresh_from_db()
        assert project.status == ProjectStatus.PENDING_APPROVAL
        assert project.budget_approved_at is None

        project.project_manager = user
        project.scope_description = 'Full scope'
        project.contract_amount = 1000
        project.save()

        ok = approver_client.post(f'/api/v1/projects/{project.id}/approve/')
        assert ok.status_code == status.HTTP_200_OK
        assert ok.data['status'] == 'active'
        assert ok.data['budget_approved_at']

    def test_reject_returns_to_draft(self, auth_client, user):
        project = create_project_with_creator(
            creator=user,
            project_code='LIFE-002',
            project_name='Reject',
            employer='E',
            start_date='2024-01-01',
        )
        auth_client.post(f'/api/v1/projects/{project.id}/submit/')
        response = auth_client.post(f'/api/v1/projects/{project.id}/reject/', {'reason': 'Incomplete'}, format='json')
        assert response.status_code == status.HTTP_200_OK
        assert response.data['status'] == 'draft'

    def test_suspend_resume_complete_archive(self, auth_client, project):
        assert project.status == ProjectStatus.ACTIVE
        s = auth_client.post(f'/api/v1/projects/{project.id}/suspend/')
        assert s.status_code == status.HTTP_200_OK
        assert s.data['status'] == 'suspended'
        from projects.tests.status_undo_helpers import confirmed_body
        r = auth_client.post(f'/api/v1/projects/{project.id}/resume/', confirmed_body(auth_client, project), format='json')
        assert r.status_code == status.HTTP_200_OK
        assert r.data['current_project']['status'] == 'active'
        c = auth_client.post(f'/api/v1/projects/{project.id}/complete/')
        assert c.status_code == status.HTTP_200_OK
        assert c.data['status'] == 'completed'
        a = auth_client.post(f'/api/v1/projects/{project.id}/archive/')
        assert a.status_code == status.HTTP_200_OK
        assert a.data['status'] == 'archived'
        patch = auth_client.patch(
            f'/api/v1/projects/{project.id}/',
            {'contractor': 'X'},
            format='json',
        )
        assert patch.status_code == status.HTTP_400_BAD_REQUEST

    def test_invalid_transition(self, auth_client, user):
        project = create_project_with_creator(
            creator=user,
            project_code='LIFE-003',
            project_name='Bad',
            employer='E',
            start_date='2024-01-01',
        )
        response = auth_client.post(f'/api/v1/projects/{project.id}/approve/')
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_duplicate_code(self, auth_client, user, project):
        user.groups.add(Group.objects.get_or_create(name='manager')[0])
        response = auth_client.post(
            '/api/v1/projects/',
            {
                'project_code': project.project_code,
                'project_name': 'Dup',
                'employer': 'E',
                'start_date': '2024-06-01',
            },
            format='json',
        )
        assert response.status_code == status.HTTP_400_BAD_REQUEST

    def test_withdraw_returns_pending_project_to_draft_for_submitter_only(
        self, auth_client, user, django_user_model, project_manager_role
    ):
        project = create_project_with_creator(
            creator=user,
            project_code='LIFE-WD-001',
            project_name='Withdraw Test',
            employer='E',
            start_date='2024-01-01',
        )
        other_editor = django_user_model.objects.create_user(
            username='life-other-editor',
            mobile='+989121230801',
            password='password',
        )
        other_member = ProjectMember.objects.create(
            project=project,
            user=other_editor,
            status=MemberStatus.ACTIVE,
        )
        ProjectMemberRole.objects.create(member=other_member, role=project_manager_role)
        other_client = APIClient()
        other_client.force_authenticate(user=other_editor)

        # Cannot withdraw before submission
        before_submit = auth_client.post(f'/api/v1/projects/{project.id}/withdraw/')
        assert before_submit.status_code == status.HTTP_400_BAD_REQUEST

        submit = auth_client.post(f'/api/v1/projects/{project.id}/submit/')
        assert submit.status_code == status.HTTP_200_OK
        assert submit.data['status'] == 'pending_approval'

        # Another member (even with edit_project) cannot withdraw someone else's submission
        not_submitter = other_client.post(f'/api/v1/projects/{project.id}/withdraw/')
        assert not_submitter.status_code == status.HTTP_400_BAD_REQUEST
        assert not_submitter.data['error']['code'] == 'only_submitter_can_withdraw'

        # Original submitter can withdraw back to draft
        withdrawn = auth_client.post(f'/api/v1/projects/{project.id}/withdraw/')
        assert withdrawn.status_code == status.HTTP_200_OK
        assert withdrawn.data['status'] == 'draft'
        assert withdrawn.data['approval_submitted_by'] is None
        project.refresh_from_db()
        assert project.status == ProjectStatus.DRAFT
        assert project.approval_submitted_by_id is None

    def test_withdraw_requires_edit_project_permission(self, auth_client, user, django_user_model):
        project = create_project_with_creator(
            creator=user,
            project_code='LIFE-WD-002',
            project_name='Withdraw Perm Test',
            employer='E',
            start_date='2024-01-01',
        )
        auth_client.post(f'/api/v1/projects/{project.id}/submit/')

        viewer = django_user_model.objects.create_user(
            username='life-viewer',
            mobile='+989121230802',
            password='password',
        )
        ProjectMember.objects.create(
            project=project,
            user=viewer,
            status=MemberStatus.ACTIVE,
        )
        viewer_client = APIClient()
        viewer_client.force_authenticate(user=viewer)

        forbidden = viewer_client.post(f'/api/v1/projects/{project.id}/withdraw/')
        assert forbidden.status_code == status.HTTP_403_FORBIDDEN

    def test_has_independent_approver_reflects_other_active_approvers(
        self, auth_client, user, django_user_model, project_manager_role
    ):
        project = create_project_with_creator(
            creator=user,
            project_code='LIFE-APP-001',
            project_name='Approver Check',
            employer='E',
            start_date='2024-01-01',
            scope_description='Full scope',
            contract_amount=5000,
        )
        detail = auth_client.get(f'/api/v1/projects/{project.id}/')
        assert detail.status_code == status.HTTP_200_OK
        assert detail.data['has_independent_approver'] is False

        other = django_user_model.objects.create_user(
            username='life-peer',
            mobile='+989121230803',
            password='password',
        )
        other_member = ProjectMember.objects.create(
            project=project,
            user=other,
            status=MemberStatus.ACTIVE,
        )
        viewer_role, _ = Role.objects.get_or_create(role_name='viewer')
        ProjectMemberRole.objects.create(member=other_member, role=viewer_role)

        # Peer without approve_project does not qualify
        assert auth_client.get(f'/api/v1/projects/{project.id}/').data['has_independent_approver'] is False

        # Explicit grant makes peer an independent approver
        override = ProjectMemberPermissionOverride.objects.create(
            member=other_member,
            permission_codename='approve_project',
            is_granted=True,
        )
        assert auth_client.get(f'/api/v1/projects/{project.id}/').data['has_independent_approver'] is True

        # Inactive membership disqualifies peer
        other_member.status = MemberStatus.INACTIVE
        other_member.save(update_fields=['status'])
        assert auth_client.get(f'/api/v1/projects/{project.id}/').data['has_independent_approver'] is False

        # Re-activate membership but deny override alongside PM role
        other_member.status = MemberStatus.ACTIVE
        other_member.save(update_fields=['status'])
        ProjectMemberRole.objects.create(member=other_member, role=project_manager_role)
        override.is_granted = False
        override.save(update_fields=['is_granted'])
        assert auth_client.get(f'/api/v1/projects/{project.id}/').data['has_independent_approver'] is False

        # Remove deny override -> qualifies again
        override.delete()
        assert auth_client.get(f'/api/v1/projects/{project.id}/').data['has_independent_approver'] is True

        # Disabled user account disqualifies peer
        other.is_active = False
        other.save(update_fields=['is_active'])
        assert auth_client.get(f'/api/v1/projects/{project.id}/').data['has_independent_approver'] is False

        # Re-enable, submit, and approve -> active project returns None
        other.is_active = True
        other.save(update_fields=['is_active'])
        submitted = auth_client.post(f'/api/v1/projects/{project.id}/submit/')
        assert submitted.status_code == status.HTTP_200_OK
        assert submitted.data['has_independent_approver'] is True

        approver_client = APIClient()
        approver_client.force_authenticate(user=other)
        approved = approver_client.post(f'/api/v1/projects/{project.id}/approve/')
        assert approved.status_code == status.HTTP_200_OK
        assert approved.data['status'] == 'active'
        assert approved.data['has_independent_approver'] is None
