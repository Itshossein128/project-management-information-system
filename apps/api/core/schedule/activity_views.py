"""Activity CRUD and relation API views."""

from django.db import transaction
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema, extend_schema_view
from rest_framework import status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from config.exceptions import ConflictError
from config.pagination import DefaultPageNumberPagination
from permissions.project import (
    ActiveMemberPermission,
    HasProjectPermission,
    IsProjectMember,
    active_member_has_any_unit_permission,
)
from projects.models import Activity, ActivityRelation
from schedule.serializers import (
    ActivityCreateUpdateSerializer,
    ActivityDetailSerializer,
    ActivityListSerializer,
    ActivityOptionSerializer,
    ActivityRelationCreateSerializer,
    WeightSummarySerializer,
)
from schedule.services.activity_service import (
    assert_activity_name_available,
    assert_can_delete_activity,
    base_activity_queryset,
    compute_weight_summary,
    filter_activities_queryset,
    get_activity_network,
)
from schedule.services.relation_service import create_relation_from_anchor, soft_delete_relation


@extend_schema_view(
    list=extend_schema(summary='List project activities', tags=['Activities']),
    create=extend_schema(summary='Create activity', tags=['Activities']),
    retrieve=extend_schema(summary='Get activity detail', tags=['Activities']),
    partial_update=extend_schema(summary='Update activity', tags=['Activities']),
    destroy=extend_schema(summary='Soft-delete activity', tags=['Activities']),
)
class ActivityViewSet(viewsets.ModelViewSet):
    lookup_url_kwarg = 'activity_id'
    pagination_class = DefaultPageNumberPagination
    http_method_names = ['get', 'post', 'patch', 'delete', 'head', 'options']
    view_permission = 'view_activities'
    edit_permission = 'edit_activities'

    def get_permissions(self):
        if self.action == 'destroy':
            delete_permission = ActiveMemberPermission()
            delete_permission.codename = 'delete_activities'
            return [IsAuthenticated(), delete_permission]
        if self.action in ('list', 'report_options', 'retrieve', 'weight_summary', 'network'):
            return [IsAuthenticated(), IsProjectMember(), HasProjectPermission()]
        return [IsAuthenticated(), HasProjectPermission()]

    @property
    def required_permission(self):
        if self.action in ('list', 'report_options'):
            project_id = self.kwargs.get('project_pk')
            if active_member_has_any_unit_permission(self.request.user, project_id, mode='view'):
                return 'view_project'
            return self.view_permission
        if self.action in ('retrieve', 'weight_summary', 'network'):
            return self.view_permission
        return self.edit_permission

    def get_queryset(self):
        project_id = self.kwargs['project_pk']
        qs = base_activity_queryset(project_id)
        if self.action == 'list':
            qs = filter_activities_queryset(qs, project_id, self.request.query_params)
        return qs

    def get_serializer_class(self):
        if self.action == 'retrieve':
            return ActivityDetailSerializer
        if self.action in ('create', 'partial_update'):
            return ActivityCreateUpdateSerializer
        return ActivityListSerializer

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx['project_id'] = self.kwargs['project_pk']
        return ctx

    @extend_schema(responses=ActivityOptionSerializer(many=True))
    def report_options(self, request, project_pk=None):
        # A newly added activity may sort past the first page of the planning grid.
        options = Activity.objects.filter(
            project_id=project_pk, wbs__project_id=project_pk, wbs__is_deleted=False,
        ).only('id', 'wbs_id', 'activity_code', 'activity_name', 'status').order_by('activity_code')
        return Response(ActivityOptionSerializer(options, many=True).data)

    def create(self, request, *args, **kwargs):
        from projects.lifecycle_service import assert_not_archived_mutable
        from projects.models import Project

        assert_not_archived_mutable(Project.objects.get(pk=self.kwargs['project_pk']), request.user)
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        activity = serializer.save()
        output = ActivityDetailSerializer(
            base_activity_queryset(self.kwargs['project_pk']).get(pk=activity.pk),
        )
        return Response(output.data, status=status.HTTP_201_CREATED)

    def partial_update(self, request, *args, **kwargs):
        from projects.lifecycle_service import assert_not_archived_mutable
        from projects.models import Project

        assert_not_archived_mutable(Project.objects.get(pk=self.kwargs['project_pk']), request.user)
        instance = self.get_object()
        serializer = self.get_serializer(instance, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        activity = serializer.save()
        output = ActivityDetailSerializer(
            base_activity_queryset(self.kwargs['project_pk']).get(pk=activity.pk),
        )
        return Response(output.data)

    @transaction.atomic
    def destroy(self, request, *args, **kwargs):
        instance = get_object_or_404(
            Activity.objects.select_for_update(), pk=kwargs['activity_id'], project_id=kwargs['project_pk'],
        )
        self.check_object_permissions(request, instance)
        assert_can_delete_activity(instance)

        instance.soft_delete(user=request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)

    @extend_schema(summary='Restore soft-deleted activity', tags=['Activities'])
    @action(detail=True, methods=['post'], url_path='restore')
    @transaction.atomic
    def restore(self, request, project_pk=None, activity_id=None):
        instance = get_object_or_404(
            Activity.all_objects.select_for_update(),
            pk=activity_id,
            project_id=project_pk,
        )
        if not instance.is_deleted:
            raise ConflictError('فعالیت حذف نشده است')
        if (
            Activity.objects.filter(
                project_id=project_pk,
                activity_code=instance.activity_code,
            )
            .exclude(pk=instance.pk)
            .exists()
        ):
            raise ConflictError('کد فعالیت تکراری است و بازگردانی ممکن نیست')

        assert_activity_name_available(project_pk, instance.wbs_id, instance.activity_name)
        instance.is_deleted = False
        instance.deleted_at = None
        instance.updated_by = request.user
        instance.save(
            update_fields=['is_deleted', 'deleted_at', 'updated_by', 'updated_at'],
        )
        output = ActivityDetailSerializer(
            base_activity_queryset(project_pk).get(pk=instance.pk),
        )
        return Response(output.data)

    @extend_schema(summary='Activity weight summary', tags=['Activities'])
    @action(detail=False, methods=['get'], url_path='weight-summary')
    def weight_summary(self, request, project_pk=None):
        data = compute_weight_summary(project_pk)
        return Response(WeightSummarySerializer(data).data)

    @extend_schema(summary='Activity network graph', tags=['Activities'])
    @action(detail=False, methods=['get'], url_path='network')
    def network(self, request, project_pk=None):
        return Response(get_activity_network(project_pk))

    @extend_schema(summary='Add activity relation', tags=['Activities'])
    @action(detail=True, methods=['post'], url_path='relations')
    def relations(self, request, project_pk=None, activity_id=None):
        serializer = ActivityRelationCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        role = data['role']
        other_id = data.get('successor_id') if role == 'predecessor' else data.get('predecessor_id')

        try:
            relation = create_relation_from_anchor(
                project_id=project_pk,
                anchor_activity_id=activity_id,
                role=role,
                other_activity_id=other_id,
                relation_type=data['relation_type'],
                lag_days=data['lag_days'],
                user=request.user,
            )
        except ConflictError as exc:
            raise exc
        except ValidationError as exc:
            raise exc

        if role == 'predecessor':
            link = {
                'relation_id': str(relation.id),
                'activity_id': str(relation.successor_id),
                'relation_type': relation.relation_type,
                'lag_days': relation.lag_days,
            }
        else:
            link = {
                'relation_id': str(relation.id),
                'activity_id': str(relation.predecessor_id),
                'relation_type': relation.relation_type,
                'lag_days': relation.lag_days,
            }
        return Response(link, status=status.HTTP_201_CREATED)

    @extend_schema(summary='Delete activity relation', tags=['Activities'])
    @action(
        detail=True,
        methods=['delete'],
        url_path=r'relations/(?P<relation_id>[^/.]+)',
    )
    def delete_relation(self, request, project_pk=None, activity_id=None, relation_id=None):
        activity = get_object_or_404(Activity, pk=activity_id, project_id=project_pk)
        relation = get_object_or_404(
            ActivityRelation,
            pk=relation_id,
        )
        if relation.predecessor_id != activity.id and relation.successor_id != activity.id:
            return Response(status=status.HTTP_404_NOT_FOUND)
        soft_delete_relation(relation, request.user)
        return Response(status=status.HTTP_204_NO_CONTENT)
