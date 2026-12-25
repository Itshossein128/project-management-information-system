"""Serializers for project ExecutionLocation (Location Breakdown Structure)."""
from __future__ import annotations

from collections import defaultdict

from django.conf import settings
from django.utils import timezone
from rest_framework import serializers

from projects.location_models import ExecutionLocation, ExecutionLocationType
from projects.location_services import (
    MAX_LOCATION_DEPTH,
    LocationMetadata,
    compute_full_code_path,
    compute_full_path,
    compute_is_effectively_active,
    compute_node_depth,
    compute_subtree_height,
    derive_spatial_fields_from_chain,
    generate_unique_location_code,
    get_ancestor_chain,
    location_error_detail,
    would_create_cycle,
)


def _format_iso_datetime(value, current_tz=None) -> str | None:
    if value is None:
        return None
    if current_tz is not None and value.tzinfo is not None and value.tzinfo is not current_tz:
        value = value.astimezone(current_tz)
    iso = value.isoformat()
    if iso.endswith('+00:00'):
        return iso[:-6] + 'Z'
    return iso


class ExecutionLocationSerializer(serializers.ModelSerializer):
    code = serializers.CharField(
        max_length=50, required=False, allow_blank=True, allow_null=True
    )
    name = serializers.CharField(max_length=160, required=True, allow_blank=True)
    location_type = serializers.CharField(max_length=24, required=True, allow_blank=True)
    parent = serializers.PrimaryKeyRelatedField(
        queryset=ExecutionLocation.objects.all(),
        required=False,
        allow_null=True,
    )
    depth = serializers.SerializerMethodField()
    full_path = serializers.SerializerMethodField()
    full_code_path = serializers.SerializerMethodField()
    is_effectively_active = serializers.SerializerMethodField()
    spatial_breakdown = serializers.SerializerMethodField()
    children_count = serializers.SerializerMethodField()
    usage_count = serializers.SerializerMethodField()

    class Meta:
        model = ExecutionLocation
        fields = [
            'id',
            'project',
            'parent',
            'code',
            'name',
            'location_type',
            'grid_axis',
            'elevation',
            'description',
            'sort_order',
            'is_active',
            'is_effectively_active',
            'depth',
            'full_path',
            'full_code_path',
            'spatial_breakdown',
            'children_count',
            'usage_count',
            'created_at',
            'updated_at',
        ]
        read_only_fields = [
            'id',
            'project',
            'is_effectively_active',
            'depth',
            'full_path',
            'full_code_path',
            'spatial_breakdown',
            'children_count',
            'usage_count',
            'created_at',
            'updated_at',
        ]

    def _request(self):
        return self.context.get('request')

    def run_validation(self, data=serializers.empty):
        """Translate missing required fields into stable, localized location error codes."""
        if isinstance(data, dict) and not self.partial:
            req = self._request()
            missing_errors = {}
            if 'name' not in data or data.get('name') is None:
                missing_errors['name'] = [location_error_detail('location_name_required', req)]
            if 'location_type' not in data or data.get('location_type') is None:
                missing_errors['location_type'] = [
                    location_error_detail('location_type_required', req)
                ]
            if missing_errors:
                raise serializers.ValidationError(missing_errors)
        return super().run_validation(data)

    def _get_metadata(self, obj: ExecutionLocation) -> LocationMetadata:
        meta_map: dict | None = self.context.get('location_meta_map')
        if meta_map is not None and obj.id in meta_map:
            return meta_map[obj.id]
        chain = get_ancestor_chain(obj)
        children_count = ExecutionLocation.objects.filter(
            parent_id=obj.id, is_deleted=False
        ).count()
        from sub_reports.models import DisciplineSubReportActivity

        usage_count = DisciplineSubReportActivity.objects.filter(
            execution_location_ref_id=obj.id, is_deleted=False
        ).count()
        return LocationMetadata(
            depth=len(chain) - 1,
            full_path=compute_full_path(chain),
            full_code_path=compute_full_code_path(chain),
            is_effectively_active=compute_is_effectively_active(chain),
            spatial_breakdown=derive_spatial_fields_from_chain(chain),
            children_count=children_count,
            usage_count=usage_count,
        )

    def to_representation(self, instance: ExecutionLocation) -> dict:
        meta = self._get_metadata(instance)
        current_tz = timezone.get_current_timezone() if settings.USE_TZ else None
        return self._serialize_node(instance, meta, current_tz)

    @staticmethod
    def _serialize_node(
        instance: ExecutionLocation,
        meta: LocationMetadata,
        current_tz,
    ) -> dict:
        return {
            'id': str(instance.id),
            'project': instance.project_id,
            'parent': instance.parent_id,
            'code': instance.code,
            'name': instance.name,
            'location_type': instance.location_type,
            'grid_axis': instance.grid_axis,
            'elevation': instance.elevation,
            'description': instance.description,
            'sort_order': instance.sort_order,
            'is_active': instance.is_active,
            'is_effectively_active': meta.is_effectively_active,
            'depth': meta.depth,
            'full_path': meta.full_path,
            'full_code_path': meta.full_code_path,
            'spatial_breakdown': meta.spatial_breakdown,
            'children_count': meta.children_count,
            'usage_count': meta.usage_count,
            'created_at': _format_iso_datetime(instance.created_at, current_tz),
            'updated_at': _format_iso_datetime(instance.updated_at, current_tz),
        }

    @classmethod
    def serialize_many(
        cls,
        nodes: list[ExecutionLocation],
        meta_map: dict[object, LocationMetadata],
    ) -> list[dict]:
        current_tz = timezone.get_current_timezone() if settings.USE_TZ else None
        serialize_node = cls._serialize_node
        return [serialize_node(node, meta_map[node.id], current_tz) for node in nodes]

    def get_depth(self, obj: ExecutionLocation) -> int:
        return self._get_metadata(obj).depth

    def get_full_path(self, obj: ExecutionLocation) -> str:
        return self._get_metadata(obj).full_path

    def get_full_code_path(self, obj: ExecutionLocation) -> str:
        return self._get_metadata(obj).full_code_path

    def get_is_effectively_active(self, obj: ExecutionLocation) -> bool:
        return self._get_metadata(obj).is_effectively_active

    def get_spatial_breakdown(self, obj: ExecutionLocation) -> dict:
        return self._get_metadata(obj).spatial_breakdown

    def get_children_count(self, obj: ExecutionLocation) -> int:
        return self._get_metadata(obj).children_count

    def get_usage_count(self, obj: ExecutionLocation) -> int:
        return self._get_metadata(obj).usage_count

    def validate_code(self, value: str | None) -> str:
        return (value or '').strip()

    def validate_name(self, value: str) -> str:
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError(
                location_error_detail('location_name_required', self._request())
            )
        return cleaned

    def validate_location_type(self, value: str) -> str:
        cleaned = (value or '').strip()
        if not cleaned:
            raise serializers.ValidationError(
                location_error_detail('location_type_required', self._request())
            )
        valid = {choice[0] for choice in ExecutionLocationType.choices}
        if cleaned not in valid:
            raise serializers.ValidationError(
                location_error_detail('invalid_location_type', self._request())
            )
        return cleaned

    def validate(self, attrs):
        attrs = super().validate(attrs)
        req = self._request()
        project_id = self.context.get('project_id')
        if project_id is None and self.instance is not None:
            project_id = self.instance.project_id

        # Clean optional text fields
        for field in ('grid_axis', 'elevation', 'description'):
            if field in attrs and attrs[field] is not None:
                attrs[field] = attrs[field].strip()

        # Auto-generate project-unique code on create when omitted/blank;
        # preserve existing code on edits when omitted/blank.
        if self.instance is None:
            if not attrs.get('code') and project_id is not None:
                attrs['code'] = generate_unique_location_code(
                    project_id,
                    attrs.get('location_type', ''),
                    attrs.get('name', ''),
                )
        elif 'code' in attrs and not attrs.get('code'):
            attrs['code'] = self.instance.code

        # FR-006 active-code uniqueness policy:
        # Code must be unique (case-insensitively) among active, non-deleted locations
        # within the same project. Deactivating a location frees its code for reuse;
        # reactivating a retired location is blocked if another active location holds the code.
        code = attrs.get('code', getattr(self.instance, 'code', None))
        target_is_active = attrs.get(
            'is_active', getattr(self.instance, 'is_active', True)
        )
        if target_is_active and code and project_id is not None:
            dup_qs = ExecutionLocation.objects.filter(
                project_id=project_id,
                code__iexact=code,
                is_deleted=False,
                is_active=True,
            )
            if self.instance is not None:
                dup_qs = dup_qs.exclude(pk=self.instance.pk)
            if dup_qs.exists():
                raise serializers.ValidationError(
                    {
                        'code': location_error_detail('location_code_duplicate', req),
                    }
                )

        # Validate parent scope, active-parent assignment, cycles, and max depth (6 levels => depth 0..5)
        parent_provided = 'parent' in attrs
        parent = attrs.get('parent') if parent_provided else getattr(self.instance, 'parent', None)

        if parent is not None:
            if str(parent.project_id) != str(project_id) or parent.is_deleted:
                raise serializers.ValidationError(
                    {
                        'parent': location_error_detail('location_parent_not_in_project', req),
                    }
                )

            all_nodes = list(
                ExecutionLocation.objects.filter(
                    project_id=project_id,
                    is_deleted=False,
                )
            )
            nodes_by_id = {n.id: n for n in all_nodes}

            is_new_parent_assignment = (
                self.instance is None
                or (parent_provided and parent.id != self.instance.parent_id)
            )
            if is_new_parent_assignment:
                parent_chain = get_ancestor_chain(parent, nodes_by_id)
                if not compute_is_effectively_active(parent_chain):
                    raise serializers.ValidationError(
                        {
                            'parent': location_error_detail('location_parent_inactive', req),
                        }
                    )

            if self.instance is not None and would_create_cycle(
                self.instance.id, parent.id, nodes_by_id
            ):
                raise serializers.ValidationError(
                    {
                        'parent': location_error_detail('location_circular_parent', req),
                    }
                )

            parent_depth = compute_node_depth(parent.id, nodes_by_id)
            new_depth = parent_depth + 1
            subtree_height = 0
            if self.instance is not None:
                children_map: dict = defaultdict(list)
                for n in all_nodes:
                    if n.parent_id:
                        children_map[n.parent_id].append(n)
                subtree_height = compute_subtree_height(self.instance.id, children_map)

            if new_depth + subtree_height > MAX_LOCATION_DEPTH:
                raise serializers.ValidationError(
                    {
                        'parent': location_error_detail('location_max_depth_exceeded', req),
                    }
                )

        return attrs
