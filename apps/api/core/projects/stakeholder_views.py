import logging
import uuid
from datetime import timezone as dt_timezone

from django.db import transaction
from django.http import HttpResponse
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers, status
from rest_framework.exceptions import PermissionDenied
from rest_framework.permissions import BasePermission, IsAuthenticated
from rest_framework.response import Response
from rest_framework.views import APIView

from common.viewsets import ProjectScopedViewSet
from config.exceptions import CodedValidationError
from master_data.models import MemberStatus, ProjectMember
from permissions.project import (
    HasProjectPermission,
    IsProjectMember,
    active_member_has_codename,
    assert_same_project,
    member_has_codename,
)
from projects.contractor_utils import normalize_stakeholder_role
from projects.models import CommunicationPlan, Project, Stakeholder, StakeholderStatus
from projects.services.stakeholder_export import (
    EXPORT_ERROR_MESSAGES,
    record_stakeholder_export_audit,
    render_stakeholder_workbook,
    resolve_export_language,
    safe_export_filename,
    validate_export_public_safety,
)
from projects.services.stakeholder_identity import (
    find_deleted_history_notice,
    is_valid_email_address,
    restore_stakeholder,
    save_stakeholder_with_dedup,
    validate_identity_fields,
    validate_phone_number,
)
from projects.services.stakeholder_query import (
    ORDERING_FIELDS,
    build_stakeholder_analytics,
    build_stakeholder_matrix,
    compute_stakeholder_issues,
    filter_stakeholders,
    get_active_project_member_ids,
    get_owner_display_name,
    parse_stakeholder_query_params,
)

logger = logging.getLogger(__name__)

SENSITIVE_MUTATION_FIELDS = frozenset({'phone', 'email', 'identity_number'})
SERVER_CONTROLLED_FIELDS = frozenset({
    'id',
    'project',
    'project_id',
    'is_deleted',
    'deleted_at',
    'contacts_redacted',
    'created_at',
    'updated_at',
    'created_by',
    'updated_by',
    'normalized_name',
    'normalized_organization_name',
    'normalized_role',
    'normalized_phone',
    'normalized_email',
    'normalized_identity_number',
})


def _user_may_view_sensitive_contacts(user, project_id) -> bool:
    return member_has_codename(user, project_id, 'view_sensitive_contacts')


def _user_may_export_stakeholders(user, project_id) -> bool:
    return (
        active_member_has_codename(user, project_id, 'view_project')
        and active_member_has_codename(user, project_id, 'export_stakeholders')
    )


def _set_private_no_store(response):
    response['Cache-Control'] = 'private, no-store'
    return response


class StrictScoreIntegerField(serializers.IntegerField):
    """Reject booleans, floats, and out-of-range scores cleanly (1..5 or null)."""

    def to_internal_value(self, data):
        if isinstance(data, bool):
            self.fail('invalid')
        if isinstance(data, float) and not data.is_integer():
            self.fail('invalid')
        if isinstance(data, str) and '.' in data.strip():
            self.fail('invalid')
        value = super().to_internal_value(data)
        if not (1 <= value <= 5):
            raise serializers.ValidationError(_('Must be between 1 and 5.'))
        return value


class StakeholderSerializer(serializers.ModelSerializer):
    confirm_duplicate = serializers.BooleanField(default=False, required=False, write_only=True)
    contacts_redacted = serializers.BooleanField(read_only=True, required=False)
    influence = StrictScoreIntegerField(required=False, allow_null=True)
    interest = StrictScoreIntegerField(required=False, allow_null=True)
    email = serializers.CharField(required=False, allow_blank=True, max_length=254)
    relationship_owner_name = serializers.SerializerMethodField()
    relationship_owner_active = serializers.SerializerMethodField()
    quality_issues = serializers.SerializerMethodField()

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
            'relationship_owner_name',
            'relationship_owner_active',
            'status',
            'contacts_redacted',
            'quality_issues',
            'confirm_duplicate',
            'created_at',
        ]
        read_only_fields = [
            'id',
            'created_at',
            'contacts_redacted',
            'relationship_owner_name',
            'relationship_owner_active',
            'quality_issues',
        ]

    def _project_id(self):
        project_pk = self.context.get('project_pk')
        if project_pk:
            return project_pk
        if self.instance is not None:
            return self.instance.project_id
        view = self.context.get('view')
        if view is not None and hasattr(view, 'get_project_id'):
            return view.get_project_id()
        return None

    def _can_view_sensitive(self) -> bool:
        cached = self.context.get('can_view_sensitive_contacts')
        if cached is not None:
            return bool(cached)
        request = self.context.get('request')
        project_id = self._project_id()
        if not request or not request.user.is_authenticated or not project_id:
            return False
        return _user_may_view_sensitive_contacts(request.user, project_id)

    def _active_member_ids(self):
        cached = self.context.get('active_member_ids')
        if cached is not None:
            return cached
        project_id = self._project_id()
        if not project_id:
            return set()
        ids = get_active_project_member_ids(project_id)
        self.context['active_member_ids'] = ids
        return ids

    def get_relationship_owner_name(self, obj):
        return get_owner_display_name(obj.relationship_owner)

    def get_relationship_owner_active(self, obj):
        cached = getattr(obj, '_owner_active_cache', None)
        if cached is not None:
            return cached
        if obj.relationship_owner_id is None:
            return None
        return obj.relationship_owner_id in self._active_member_ids()

    def get_quality_issues(self, obj):
        cached = getattr(obj, '_quality_issues_cache', None)
        if cached is not None:
            return list(cached)
        return compute_stakeholder_issues(
            obj,
            self._active_member_ids(),
            can_view_sensitive_contacts=self._can_view_sensitive(),
        )

    def run_validation(self, data=serializers.empty):
        if isinstance(data, dict):
            forbidden = sorted(SERVER_CONTROLLED_FIELDS.intersection(data.keys()))
            if forbidden:
                raise CodedValidationError(
                    {field: _('This field is controlled by the server and cannot be modified.') for field in forbidden},
                    code='server_controlled_field',
                )
            # Atomic sensitive-field protection on PATCH/PUT for existing records (G01 / Confirmed Decision 6.3).
            if self.instance is not None and not self._can_view_sensitive():
                attempted = [key for key in SENSITIVE_MUTATION_FIELDS if key in data]
                if 'entity_type' in data and (data.get('entity_type') or '') != (self.instance.entity_type or ''):
                    attempted.append('entity_type')
                if attempted:
                    raise PermissionDenied(
                        _('Sensitive contact permission is required to modify or clear protected stakeholder fields.')
                    )
        return super().run_validation(data)

    def validate_name(self, value):
        trimmed = (value or '').strip()
        if not trimmed:
            raise serializers.ValidationError(_('This field may not be blank.'))
        if len(trimmed) > 200:
            raise serializers.ValidationError(_('Ensure this field has no more than 200 characters.'))
        return trimmed

    def validate_organization_name(self, value):
        trimmed = (value or '').strip()
        if len(trimmed) > 200:
            raise serializers.ValidationError(_('Ensure this field has no more than 200 characters.'))
        return trimmed

    def validate_phone(self, value):
        trimmed = (value or '').strip()
        if self.instance is not None and trimmed == (self.instance.phone or '').strip():
            return self.instance.phone
        return validate_phone_number(trimmed)

    def validate_email(self, value):
        trimmed = (value or '').strip()
        if not trimmed:
            return ''
        if self.instance is not None and trimmed == (self.instance.email or '').strip():
            return self.instance.email
        if not is_valid_email_address(trimmed):
            raise CodedValidationError(
                {'email': _('Enter a valid single email address.')},
                code='invalid_email',
            )
        return trimmed

    def validate_relationship_owner(self, value):
        if value is None:
            return None
        # Preserve an unchanged historical assignment even if that member later became inactive.
        if self.instance is not None and self.instance.relationship_owner_id == value.id:
            return value
        project_id = self._project_id()
        is_active_member = ProjectMember.objects.filter(
            project_id=project_id,
            user_id=value.id,
            status=MemberStatus.ACTIVE,
        ).exists()
        if not is_active_member:
            raise CodedValidationError(
                {'relationship_owner': _('Relationship owner must be an active member of this project.')},
                code='invalid_relationship_owner',
            )
        return value

    def validate_role(self, value):
        return normalize_stakeholder_role(value)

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
            row,
            confirm_duplicate=confirmed,
            can_view_sensitive_contacts=self._can_view_sensitive(),
        )

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        if request and request.user.is_authenticated:
            if not self._can_view_sensitive():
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
    observation_scope_required = True

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        project_id = self.get_project_id()
        ctx['request'] = self.request
        ctx['project_pk'] = project_id
        ctx['can_view_sensitive_contacts'] = _user_may_view_sensitive_contacts(
            self.request.user, project_id
        )
        return ctx

    def get_queryset(self):
        qs = super().get_queryset().filter(is_deleted=False).select_related('relationship_owner')
        if self.action in ('update', 'partial_update'):
            qs = qs.select_for_update(of=('self',))
        return qs

    def list(self, request, *args, **kwargs):
        project_id = self.get_project_id()
        can_sensitive = _user_may_view_sensitive_contacts(request.user, project_id)
        params = parse_stakeholder_query_params(
            request.query_params,
            can_view_sensitive_contacts=can_sensitive,
            allow_pagination=True,
        )
        rows, active_member_ids = filter_stakeholders(
            project_id,
            params,
            can_view_sensitive_contacts=can_sensitive,
        )
        total_count = len(rows)
        if params.page is not None:
            start = (params.page - 1) * params.page_size
            page_rows = rows[start:start + params.page_size]
        else:
            page_rows = rows

        ctx = self.get_serializer_context()
        ctx['active_member_ids'] = active_member_ids
        ctx['can_view_sensitive_contacts'] = can_sensitive
        data = self.get_serializer(page_rows, many=True, context=ctx).data
        body: dict = {'results': data, 'count': total_count}
        if params.page is not None:
            body['page'] = params.page
            body['page_size'] = params.page_size
        return _set_private_no_store(Response(body))

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        serializer = self.get_serializer(instance)
        return _set_private_no_store(Response(serializer.data))

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        self.perform_create(serializer)
        notice = None
        if member_has_codename(request.user, self.get_project_id(), 'view_deleted_stakeholders'):
            notice = find_deleted_history_notice(serializer.instance)
        return _set_private_no_store(
            Response({**serializer.data, 'deleted_history_notice': notice}, status=201)
        )

    @transaction.atomic
    def update(self, request, *args, **kwargs):
        response = super().update(request, *args, **kwargs)
        return _set_private_no_store(response)

    def restore(self, request, project_pk, pk):
        if not member_has_codename(request.user, project_pk, 'view_deleted_stakeholders'):
            raise PermissionDenied()
        row = restore_stakeholder(project_pk, pk, request.user)
        return _set_private_no_store(Response(self.get_serializer(row).data))


class StakeholderMatrixView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'view_project'
    observation_scope_required = True

    def get(self, request, project_pk=None):
        can_sensitive = _user_may_view_sensitive_contacts(request.user, project_pk)
        params = parse_stakeholder_query_params(
            request.query_params,
            can_view_sensitive_contacts=can_sensitive,
            allow_pagination=False,
        )
        rows, _active_member_ids = filter_stakeholders(
            project_pk,
            params,
            can_view_sensitive_contacts=can_sensitive,
        )
        return _set_private_no_store(Response(build_stakeholder_matrix(rows)))


class StakeholderAnalyticsView(APIView):
    permission_classes = [IsAuthenticated, IsProjectMember, HasProjectPermission]
    required_permission = 'view_project'
    observation_scope_required = True

    def get(self, request, project_pk=None):
        can_sensitive = _user_may_view_sensitive_contacts(request.user, project_pk)
        params = parse_stakeholder_query_params(
            request.query_params,
            can_view_sensitive_contacts=can_sensitive,
            allow_pagination=False,
        )
        rows, active_member_ids = filter_stakeholders(
            project_pk,
            params,
            can_view_sensitive_contacts=can_sensitive,
        )
        payload = build_stakeholder_analytics(
            rows,
            active_member_ids,
            can_view_sensitive_contacts=can_sensitive,
        )
        return _set_private_no_store(Response(payload))


def _export_audit_filter_keys(request) -> list[str]:
    return [
        key
        for key in ('q', 'role', 'status', 'entity_type', 'relationship_owner', 'issue')
        if request.query_params.get(key)
    ]


def _export_audit_ordering(request) -> str:
    """Allowlist ordering against ORDERING_FIELDS so untrusted query text never enters AuditLog."""
    if hasattr(request.query_params, 'getlist'):
        values = request.query_params.getlist('ordering')
        if len(values) > 1:
            return 'invalid'
        raw = (values[0] if values else '').strip() or 'name'
    else:
        raw = (request.query_params.get('ordering') or 'name').strip()
    return raw if raw in ORDERING_FIELDS else 'invalid'


class StakeholderExportPermission(BasePermission):
    """Require active project membership + view_project + dedicated export_stakeholders."""

    message = _('You do not have permission to export stakeholders for this project.')

    def has_permission(self, request, view):
        project_id = view.kwargs.get('project_pk')
        if not request.user or not request.user.is_authenticated or not project_id:
            return False
        if _user_may_export_stakeholders(request.user, project_id):
            return True
        record_stakeholder_export_audit(
            request=request,
            project_id=project_id,
            export_id=uuid.uuid4(),
            outcome='denied',
            confidentiality_level='none',
            filter_keys=_export_audit_filter_keys(request),
            ordering=_export_audit_ordering(request),
            error_code='permission_denied',
        )
        return False


class StakeholderExportXlsxView(APIView):
    permission_classes = [IsAuthenticated, StakeholderExportPermission]

    def get(self, request, project_pk=None):
        export_id = uuid.uuid4()
        extracted_at = timezone.now()
        language = resolve_export_language(request)
        raw_filter_keys = _export_audit_filter_keys(request)
        audit_ordering = _export_audit_ordering(request)

        project = get_object_or_404(Project, pk=project_pk)
        can_sensitive = _user_may_view_sensitive_contacts(request.user, project_pk)
        confidentiality_level = 'with_contacts' if can_sensitive else 'public'

        params = None
        try:
            params = parse_stakeholder_query_params(
                request.query_params,
                can_view_sensitive_contacts=can_sensitive,
                allow_pagination=False,
            )
            rows, _active_member_ids = filter_stakeholders(
                project_pk,
                params,
                can_view_sensitive_contacts=can_sensitive,
            )
            validate_export_public_safety(project, rows, params, language=language)
            content = render_stakeholder_workbook(
                project,
                rows,
                params=params,
                can_view_sensitive_contacts=can_sensitive,
                language=language,
                export_id=export_id,
                extracted_at=extracted_at,
            )
            record_stakeholder_export_audit(
                request=request,
                project_id=project_pk,
                export_id=export_id,
                outcome='success',
                confidentiality_level=confidentiality_level,
                filter_keys=params.active_filter_keys(),
                ordering=params.ordering,
                row_count=len(rows),
                raise_on_error=True,
            )
        except PermissionDenied:
            record_stakeholder_export_audit(
                request=request,
                project_id=project_pk,
                export_id=export_id,
                outcome='denied',
                confidentiality_level=confidentiality_level,
                filter_keys=raw_filter_keys,
                ordering=audit_ordering,
                error_code='permission_denied',
            )
            raise
        except CodedValidationError as exc:
            record_stakeholder_export_audit(
                request=request,
                project_id=project_pk,
                export_id=export_id,
                outcome='invalid_request',
                confidentiality_level=confidentiality_level,
                filter_keys=raw_filter_keys,
                ordering=audit_ordering,
                error_code=getattr(exc, 'default_code', 'validation_error'),
            )
            raise
        except Exception:
            logger.exception('Stakeholder XLSX export failed export_id=%s project=%s', export_id, project_pk)
            record_stakeholder_export_audit(
                request=request,
                project_id=project_pk,
                export_id=export_id,
                outcome='error',
                confidentiality_level=confidentiality_level,
                filter_keys=params.active_filter_keys() if params is not None else raw_filter_keys,
                ordering=params.ordering if params is not None else audit_ordering,
                error_code='stakeholder_export_failed',
            )
            return _set_private_no_store(
                Response(
                    {
                        'error': {
                            'code': 'stakeholder_export_failed',
                            'message': EXPORT_ERROR_MESSAGES[language]['stakeholder_export_failed'],
                            'details': {'export_id': str(export_id)},
                        }
                    },
                    status=status.HTTP_500_INTERNAL_SERVER_ERROR,
                )
            )

        filename = safe_export_filename(project, extracted_at)
        response = HttpResponse(
            content,
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        )
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        response['Cache-Control'] = 'private, no-store'
        response['X-Stakeholder-Export-Id'] = str(export_id)
        response['X-Stakeholder-Export-Count'] = str(len(rows))
        response['X-Stakeholder-Export-Confidentiality'] = confidentiality_level
        response['X-Stakeholder-Export-Timestamp'] = extracted_at.astimezone(dt_timezone.utc).strftime(
            '%Y-%m-%dT%H:%M:%SZ'
        )
        return response


class CommunicationPlanSerializer(serializers.ModelSerializer):
    stakeholder_name = serializers.SerializerMethodField()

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
            'stakeholder_name',
            'status',
            'created_at',
        ]
        read_only_fields = ['id', 'created_at', 'stakeholder_name']

    def get_stakeholder_name(self, obj):
        if obj.stakeholder_id and obj.stakeholder:
            return obj.stakeholder.name
        return None

    def validate_stakeholder(self, value):
        if value is None:
            return value
        project_pk = self.context.get('project_pk')
        assert_same_project(project_pk, getattr(value, 'project_id', None), field='stakeholder')
        # Preserve unchanged historical link if stakeholder later became inactive; enforce active on new/changed links.
        is_unchanged = self.instance is not None and self.instance.stakeholder_id == value.id
        if not is_unchanged:
            if value.is_deleted or value.status != StakeholderStatus.ACTIVE:
                raise CodedValidationError(
                    {'stakeholder': _('Selected stakeholder must be an active stakeholder in this project.')},
                    code='inactive_or_deleted_stakeholder',
                )
        return value


class CommunicationPlanViewSet(ProjectScopedViewSet):
    queryset = CommunicationPlan.objects.select_related('stakeholder').all()
    serializer_class = CommunicationPlanSerializer
    view_permission = 'view_project'
    edit_permission = 'edit_project'
    observation_scope_required = True

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        ctx['project_pk'] = self.kwargs['project_pk']
        return ctx

    def get_queryset(self):
        return super().get_queryset().filter(is_deleted=False)

    def list(self, request, *args, **kwargs):
        qs = self.filter_queryset(self.get_queryset())
        serializer = self.get_serializer(qs, many=True)
        return Response({'results': serializer.data})
