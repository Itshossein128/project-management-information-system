from collections import defaultdict

from django.db import transaction
from rest_framework import serializers
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from common.viewsets import ProjectScopedViewSet
from permissions.project import HasProjectPermission, IsProjectMember, assert_same_project, member_has_codename
from projects.services.stakeholder_identity import (
    find_deleted_history_notice, restore_stakeholder, save_stakeholder_with_dedup, validate_identity_fields,
)
from projects.contractor_utils import normalize_stakeholder_role
from projects.models import CommunicationPlan, Stakeholder


def _user_may_view_sensitive_contacts(user, project_id) -> bool:
    return member_has_codename(user, project_id, 'view_sensitive_contacts')


class StakeholderSerializer(serializers.ModelSerializer):
    confirm_duplicate = serializers.BooleanField(default=False, required=False, write_only=True)
    contacts_redacted = serializers.BooleanField(read_only=True, required=False)

    class Meta:
        model = Stakeholder
        fields = [
            'id',
            'name',
            'organization_name',
            'entity_type',
            'identity_number',
            'role',
            'email',
            'phone',
            'influence',
            'interest',
            'communication_need',
            'relationship_owner',
            'status',
            'contacts_redacted',
            'confirm_duplicate',
            'created_at',
        ]
        read_only_fields = ['id', 'created_at', 'contacts_redacted']

    def validate(self, attrs):
        validate_identity_fields(
            attrs.get('entity_type', getattr(self.instance, 'entity_type', '')),
            attrs.get('identity_number', getattr(self.instance, 'identity_number', '')),
        )
        return attrs

    def create(self, validated_data):
        confirmed = validated_data.pop('confirm_duplicate', False)
        return self._save(Stakeholder(**validated_data), confirmed)

    def update(self, instance, validated_data):
        confirmed = validated_data.pop('confirm_duplicate', False)
        changed = any(
            key in validated_data and validated_data[key] != getattr(instance, key)
            for key in ('name', 'role', 'phone', 'email', 'identity_number', 'entity_type')
        )
        reactivating = instance.status == 'inactive' and validated_data.get('status') == 'active'
        for key, value in validated_data.items():
            setattr(instance, key, value)
        return self._save(instance, confirmed or not (changed or reactivating))

    def _save(self, row, confirmed):
        return save_stakeholder_with_dedup(
            row, confirm_duplicate=confirmed,
            can_view_sensitive_contacts=_user_may_view_sensitive_contacts(self.context['request'].user, row.project_id),
        )

    def validate_influence(self, value):
        if value is not None and not (1 <= value <= 5):
            raise serializers.ValidationError('Must be between 1 and 5')
        return value

    def validate_interest(self, value):
        if value is not None and not (1 <= value <= 5):
            raise serializers.ValidationError('Must be between 1 and 5')
        return value

    def validate_role(self, value):
        return normalize_stakeholder_role(value)

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        project_id = instance.project_id
        if request and request.user.is_authenticated:
            if not _user_may_view_sensitive_contacts(request.user, project_id):
                data['email'] = None
                data['phone'] = None
                data['identity_number'] = None
                data['contacts_redacted'] = True
            else:
                data['contacts_redacted'] = False
        return data


class StakeholderViewSet(ProjectScopedViewSet):
    queryset = Stakeholder.objects.all()
    serializer_class = StakeholderSerializer
    view_permission = 'view_project'
    edit_permission = 'edit_project'

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx['request'] = self.request
        return ctx

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        notice = None
        if member_has_codename(request.user, self.get_project_id(), 'view_deleted_stakeholders'):
            notice = find_deleted_history_notice(serializer.instance)
        return Response({**serializer.data, 'deleted_history_notice': notice}, status=201)

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        return super().update(request, *args, **kwargs)

    def restore(self, request, project_pk, pk):
        if not member_has_codename(request.user, project_pk, 'view_deleted_stakeholders'):
            raise PermissionDenied()
        row = restore_stakeholder(project_pk, pk, request.user)
        return Response(self.get_serializer(row).data)

    def get_queryset(self):
        qs = super().get_queryset().filter(is_deleted=False)
        if self.action in ('update', 'partial_update'):
            qs = qs.select_for_update()
        role = self.request.query_params.get('role')
        status_param = self.request.query_params.get('status')
        if role:
            qs = qs.filter(role=normalize_stakeholder_role(role))
        if status_param:
            qs = qs.filter(status=status_param)
        return qs

    def list(self, request, *args, **kwargs):
        qs = self.filter_queryset(self.get_queryset())
        serializer = self.get_serializer(qs, many=True)
        return Response({'results': serializer.data})


class StakeholderMatrixView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'view_project'

    def get(self, request, project_pk=None):
        stakeholders = Stakeholder.objects.filter(
            project_id=project_pk,
            is_deleted=False,
            influence__isnull=False,
            interest__isnull=False,
        )
        buckets = defaultdict(list)
        for s in stakeholders:
            key = (s.influence, s.interest)
            buckets[key].append({'id': str(s.id), 'name': s.name})
        cells = [
            {'influence': inf, 'interest': intr, 'stakeholders': buckets[(inf, intr)]}
            for (inf, intr) in sorted(buckets.keys())
        ]
        return Response({'cells': cells})


class CommunicationPlanSerializer(serializers.ModelSerializer):
    class Meta:
        model = CommunicationPlan
        fields = [
            'id',
            'audience',
            'message',
            'channel_type',
            'frequency',
            'owner',
            'stakeholder',
            'status',
            'created_at',
        ]
        read_only_fields = ['id', 'created_at']

    def validate_stakeholder(self, value):
        if value is None:
            return value
        project_pk = self.context.get('project_pk')
        assert_same_project(project_pk, getattr(value, 'project_id', None), field='stakeholder')
        return value


class CommunicationPlanViewSet(ProjectScopedViewSet):
    queryset = CommunicationPlan.objects.all()
    serializer_class = CommunicationPlanSerializer
    view_permission = 'view_project'
    edit_permission = 'edit_project'

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx['project_pk'] = self.kwargs['project_pk']
        return ctx

    def list(self, request, *args, **kwargs):
        qs = self.filter_queryset(self.get_queryset())
        serializer = self.get_serializer(qs, many=True)
        return Response({'results': serializer.data})
