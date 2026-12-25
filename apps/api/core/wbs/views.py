"""WBS tree API views."""
from django.shortcuts import get_object_or_404
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from drf_spectacular.utils import extend_schema, extend_schema_view

from permissions.project import (
    HasProjectPermission,
    IsProjectMember,
    active_member_has_any_unit_permission,
)
from projects.models import WBS
from wbs.serializers import (
    WBSCreateSerializer,
    WBSFlatSerializer,
    WBSTreeSerializer,
    WBSMoveSerializer,
    WBSUpdateSerializer,
)
from wbs.tree_builder import build_nested_wbs_tree
from wbs.services import (
    WBSConflictError,
    WBSValidationError,
    build_tree_queryset,
    create_wbs_node,
    delete_wbs_node,
    move_wbs_node,
    update_wbs_node,
)


def _serialize_tree(project_id):
    return build_nested_wbs_tree(project_id)


@extend_schema_view(
    list=extend_schema(summary='Get WBS tree', tags=['WBS']),
    create=extend_schema(summary='Create WBS node', tags=['WBS']),
)
class WBSViewSet(viewsets.ViewSet):
    """
    Handles API requests for managing the Work Breakdown Structure (WBS) tree.
    Provides endpoints to list the tree, view it as a flat list, create, update,
    delete, and move WBS nodes within a specific project.
    """
    lookup_url_kwarg = 'wbs_id'

    def get_permissions(self):
        return [IsAuthenticated(), IsProjectMember(), HasProjectPermission()]

    @property
    def required_permission(self):
        if self.action == 'flat':
            project_id = self.kwargs.get('project_pk')
            if active_member_has_any_unit_permission(self.request.user, project_id, mode='view'):
                return 'view_project'
            return 'view_wbs'
        if self.action == 'list':
            return 'view_wbs'
        return 'edit_wbs'

    def list(self, request, project_pk=None):
        tree = _serialize_tree(project_pk)
        return Response(tree)

    @extend_schema(summary='Flat WBS list', tags=['WBS'])
    @action(detail=False, methods=['get'], url_path='flat')
    def flat(self, request, project_pk=None):
        nodes = build_tree_queryset(project_pk)
        return Response(WBSFlatSerializer(nodes, many=True).data)

    def _reject_archived(self, project_pk):
        from projects.lifecycle_service import assert_not_archived_mutable
        from projects.models import Project

        project = get_object_or_404(Project, pk=project_pk)
        assert_not_archived_mutable(project, self.request.user)

    def create(self, request, project_pk=None):
        self._reject_archived(project_pk)
        serializer = WBSCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        try:
            node, warnings = create_wbs_node(
                project_id=project_pk,
                parent_id=data.get('parent_id'),
                wbs_code=data['wbs_code'],
                wbs_name=data['wbs_name'],
                weight_physical=data.get('weight_physical'),
                weight_financial=data.get('weight_financial'),
                description=data.get('description', ''),
                responsible=data.get('responsible'),
                acceptance_criteria=data.get('acceptance_criteria', ''),
                status=data.get('status', 'active'),
                created_by=request.user,
            )
        except WBSValidationError as exc:
            return Response(
                {
                    'error': {
                        'code': getattr(exc, 'code', 'validation_error'),
                        'message': str(exc),
                        'details': {},
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        response_data = WBSTreeSerializer(node, context={'children_map': {str(node.id): []}}).data
        if warnings:
            response_data['warnings'] = warnings
        return Response(response_data, status=status.HTTP_201_CREATED)

    @extend_schema(summary='Update WBS node', tags=['WBS'])
    def partial_update(self, request, project_pk=None, wbs_id=None):
        self._reject_archived(project_pk)
        node = get_object_or_404(WBS, pk=wbs_id, project_id=project_pk, is_deleted=False)
        serializer = WBSUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        try:
            node, warnings = update_wbs_node(node, **serializer.validated_data)
        except WBSValidationError as exc:
            return Response(
                {
                    'error': {
                        'code': getattr(exc, 'code', 'validation_error'),
                        'message': str(exc),
                        'details': {},
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        response_data = WBSTreeSerializer(node, context={'children_map': {str(node.id): []}}).data
        if warnings:
            response_data['warnings'] = warnings
        return Response(response_data)

    @extend_schema(summary='Delete WBS node', tags=['WBS'])
    def destroy(self, request, project_pk=None, wbs_id=None):
        self._reject_archived(project_pk)
        node = get_object_or_404(WBS, pk=wbs_id, project_id=project_pk, is_deleted=False)
        try:
            delete_wbs_node(node, user=request.user)
        except WBSConflictError as exc:
            return Response(
                {
                    'error': {
                        'code': getattr(exc, 'code', 'conflict'),
                        'message': str(exc),
                        'details': {},
                    }
                },
                status=status.HTTP_409_CONFLICT,
            )
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(summary='Move WBS node', tags=['WBS'])
    @action(detail=True, methods=['post'], url_path='move')
    def move(self, request, project_pk=None, wbs_id=None):
        self._reject_archived(project_pk)
        node = get_object_or_404(WBS, pk=wbs_id, project_id=project_pk, is_deleted=False)
        serializer = WBSMoveSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            moved = move_wbs_node(
                node,
                serializer.validated_data.get('new_parent_id'),
                serializer.validated_data['position'],
            )
        except WBSValidationError as exc:
            return Response(
                {
                    'error': {
                        'code': getattr(exc, 'code', 'validation_error'),
                        'message': str(exc),
                        'details': {},
                    }
                },
                status=status.HTTP_400_BAD_REQUEST,
            )

        return Response(WBSTreeSerializer(moved, context={'children_map': {str(moved.id): []}}).data)
