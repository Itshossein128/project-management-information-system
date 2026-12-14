"""Project-scoped CRUD API for Activity Execution Locations (LBS)."""
from __future__ import annotations

from django.db import IntegrityError, transaction
from django.utils import timezone
from rest_framework import serializers, status
from rest_framework.exceptions import NotFound
from rest_framework.response import Response

from common.viewsets import ProjectScopedViewSet
from permissions.project import active_member_has_codename
from projects.location_models import ExecutionLocation
from projects.location_serializers import ExecutionLocationSerializer
from projects.location_services import (
    build_location_tree_metadata,
    get_location_error_message,
    location_error_detail,
    sync_editable_activities_for_location_subtree,
)
from projects.models import Project


class ExecutionLocationViewSet(ProjectScopedViewSet):
    """
    Manage project-scoped hierarchical activity execution locations.

    - GET list / retrieve: requires `view_project` (includes organization-scoped
      system-admin read-only observation via `observation_scope_required = True`).
    - POST / PATCH / DELETE: requires `edit_project` (active project membership + permission).
    - All mutations lock `Project` first inside `transaction.atomic()` to match the
      shared project-before-child lock order used by unit-report services and offline sync.
    """

    queryset = ExecutionLocation.objects.all()
    serializer_class = ExecutionLocationSerializer
    view_permission = 'view_project'
    edit_permission = 'edit_project'
    observation_scope_required = True

    def get_queryset(self):
        return super().get_queryset().filter(is_deleted=False)

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx['project_id'] = self.kwargs.get('project_pk')
        return ctx

    def _lock_project(self):
        project_id = self.kwargs['project_pk']
        try:
            return Project.objects.select_for_update().get(pk=project_id)
        except Project.DoesNotExist:
            raise NotFound()

    def list(self, request, *args, **kwargs):
        project_id = self.kwargs.get('project_pk')
        ordered_nodes, meta_map = build_location_tree_metadata(project_id)

        active_only = (request.query_params.get('active_only') or '').lower() in ('1', 'true', 'yes')
        location_type = (request.query_params.get('location_type') or '').strip()
        parent_param = (request.query_params.get('parent') or '').strip()
        search = (request.query_params.get('search') or '').strip().lower()

        filtered = []
        for node in ordered_nodes:
            meta = meta_map[node.id]
            if active_only and not meta.is_effectively_active:
                continue
            if location_type and node.location_type != location_type:
                continue
            if parent_param:
                if parent_param == 'root':
                    if node.parent_id is not None:
                        continue
                elif str(node.parent_id) != parent_param:
                    continue
            if search:
                haystack = ' '.join(
                    [
                        node.name or '',
                        node.code or '',
                        node.grid_axis or '',
                        node.elevation or '',
                        meta.full_path or '',
                        meta.full_code_path or '',
                    ]
                ).lower()
                if search not in haystack:
                    continue
            filtered.append(node)

        ctx = self.get_serializer_context()
        ctx['location_meta_map'] = meta_map
        serializer = self.get_serializer(filtered, many=True, context=ctx)
        can_manage = active_member_has_codename(request.user, project_id, 'edit_project')
        return Response(
            {
                'results': serializer.data,
                'can_manage': can_manage,
            }
        )

    @transaction.atomic
    def create(self, request, *args, **kwargs):
        self._lock_project()
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            self.perform_create(serializer)
        except IntegrityError as exc:
            if 'uniq_exec_location_project_active_code' in str(exc):
                raise serializers.ValidationError(
                    {'code': location_error_detail('location_code_duplicate', request)}
                ) from exc
            raise
        headers = self.get_success_headers(serializer.data)
        return Response(serializer.data, status=status.HTTP_201_CREATED, headers=headers)

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        partial = kwargs.pop('partial', False)
        self._lock_project()
        instance = self.get_object()
        # Reload locked row inside project-locked transaction
        instance = ExecutionLocation.objects.select_for_update().get(
            pk=instance.pk, project_id=self.kwargs['project_pk'], is_deleted=False
        )
        old_name = instance.name
        old_parent_id = instance.parent_id
        old_type = instance.location_type

        serializer = self.get_serializer(instance, data=request.data, partial=partial)
        serializer.is_valid(raise_exception=True)
        try:
            self.perform_update(serializer)
        except IntegrityError as exc:
            if 'uniq_exec_location_project_active_code' in str(exc):
                raise serializers.ValidationError(
                    {'code': location_error_detail('location_code_duplicate', request)}
                ) from exc
            raise

        updated = serializer.instance
        if (
            updated.name != old_name
            or updated.parent_id != old_parent_id
            or updated.location_type != old_type
        ):
            sync_editable_activities_for_location_subtree(
                self.kwargs['project_pk'], updated.id
            )

        return Response(serializer.data)

    def perform_create(self, serializer):
        serializer.save(
            project_id=self.kwargs['project_pk'],
            created_by=self.request.user,
            updated_by=self.request.user,
        )

    def perform_update(self, serializer):
        serializer.save(updated_by=self.request.user)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        self._lock_project()
        instance = self.get_object()
        instance = (
            ExecutionLocation.objects.select_for_update()
            .filter(pk=instance.pk, project_id=self.kwargs['project_pk'], is_deleted=False)
            .first()
        )
        if instance is None:
            raise NotFound()

        has_children = ExecutionLocation.objects.filter(
            parent_id=instance.id,
            is_deleted=False,
        ).exists()
        if has_children:
            return Response(
                {
                    'code': 'location_has_children',
                    'detail': get_location_error_message('location_has_children', request),
                },
                status=status.HTTP_409_CONFLICT,
            )

        from sub_reports.models import DisciplineSubReportActivity

        in_use = DisciplineSubReportActivity.objects.filter(
            execution_location_ref_id=instance.id,
            is_deleted=False,
        ).exists()
        if in_use:
            return Response(
                {
                    'code': 'location_in_use',
                    'detail': get_location_error_message('location_in_use', request),
                },
                status=status.HTTP_409_CONFLICT,
            )

        instance.is_deleted = True
        instance.deleted_at = timezone.now()
        instance.updated_by = request.user
        instance.save(update_fields=['is_deleted', 'deleted_at', 'updated_by', 'updated_at'])
        return Response(status=status.HTTP_204_NO_CONTENT)
