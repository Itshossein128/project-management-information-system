import logging
from django.shortcuts import render
from rest_framework.exceptions import ValidationError
from rest_framework import viewsets
from rest_framework.decorators import action
from config.pagination import DefaultPageNumberPagination
from rest_framework.response import Response
from rest_framework import status
from django.http import HttpResponse

logger = logging.getLogger(__name__)
from drf_spectacular.utils import extend_schema, extend_schema_view, OpenApiParameter, OpenApiResponse
from drf_spectacular.types import OpenApiTypes
from rest_framework import permissions
from rest_framework.permissions import SAFE_METHODS, IsAuthenticated

from authentication.permissions import IsHrOrAdmin, IsOrganizationalAccountAdmin
from business_meta.permissions import IsVisitorReadOnly
from common.mixins import ProjectNestedViewSetMixin
from common.validators import validate_xlsx_upload
from permissions.project import (
    HasProjectPermission,
    HasUnitReportPermission,
    IsProjectMember,
    active_member_allowed_units,
    active_member_has_codename,
    active_member_has_unit_permission,
    has_organizational_observation,
)

from .department_activity_services import get_department_activity_queryset
from .item_services import export_items_to_excel, import_items_from_excel
from .models import (
    Item,
    Category,
    SpaceMaterialRequest,
    DepartmentActivityRecord,
)
from .serializers import (
    ItemSerializer,
    SpaceMaterialRequestSerializer,
    DepartmentActivityRecordSerializer,
)


class IsOrgCatalogWriteAuthority(permissions.BasePermission):
    """Org-wide shared catalog writes: explicit account/HR admin, not visitor/read-only."""

    def has_permission(self, request, view):
        return (
            IsOrganizationalAccountAdmin().has_permission(request, view)
            or IsHrOrAdmin().has_permission(request, view)
        )


class DepartmentActivityRecordPagination(DefaultPageNumberPagination):
    """Department activity grids use the shared default pagination."""


class ItemViewSet(viewsets.ModelViewSet):
    """
    ViewSet for managing inventory items.
    
    Provides CRUD operations for items and Excel import/export functionality.
    """
    queryset = Item.objects.select_related('category').all()
    serializer_class = ItemSerializer
    permission_classes = [IsAuthenticated, IsVisitorReadOnly]

    def get_permissions(self):
        if self.action in ('create', 'update', 'partial_update', 'destroy', 'export', 'import_items'):
            return [IsAuthenticated(), IsOrgCatalogWriteAuthority()]
        return [IsAuthenticated(), IsVisitorReadOnly()]

    @extend_schema(
        summary="Export items to Excel",
        description="Download all items as an Excel file (.xlsx)",
        responses={
            200: OpenApiResponse(
                description="Excel file containing all items",
                response=OpenApiTypes.BINARY,
            )
        },
        tags=['Items']
    )
    @action(detail=False, methods=['get'])
    def export(self, request):
        """Export all items to Excel file"""
        file_bytes = export_items_to_excel()
        response = HttpResponse(
            file_bytes,
            content_type='application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        )
        response["Content-Disposition"] = "attachment; filename=\"items.xlsx\""
        return response

    @extend_schema(
        summary="Import items from Excel",
        description="Upload an Excel file to import items. The file must contain columns: name, quantity, category",
        request={
            'multipart/form-data': {
                'type': 'object',
                'properties': {
                    'file': {
                        'type': 'string',
                        'format': 'binary',
                        'description': 'Excel file (.xlsx) with columns: name, quantity, category'
                    }
                },
                'required': ['file']
            }
        },
        responses={
            201: OpenApiResponse(
                description="Items imported successfully",
                response={
                    'type': 'object',
                    'properties': {
                        'message': {'type': 'string'},
                        'imported_count': {'type': 'integer'},
                        'errors': {'type': 'array', 'items': {'type': 'string'}, 'nullable': True}
                    }
                }
            ),
            400: OpenApiResponse(
                description="Bad request - missing file or invalid format",
                response={
                    'type': 'object',
                    'properties': {
                        'error': {'type': 'string'}
                    }
                }
            )
        },
        tags=['Items']
    )
    @action(detail=False, methods=['post'])
    def import_items(self, request):
        """Import items from Excel file"""
        if 'file' not in request.FILES:
            return Response(
                {'error': 'No file provided'}, 
                status=status.HTTP_400_BAD_REQUEST
            )
        try:
            validate_xlsx_upload(request.FILES['file'])
        except ValidationError as exc:
            return Response({'error': exc.detail}, status=status.HTTP_400_BAD_REQUEST)
        
        try:
            imported_count, errors = import_items_from_excel(request.FILES['file'])
            return Response({
                'message': f'Successfully imported {imported_count} items',
                'imported_count': imported_count,
                'errors': errors if errors else None
            }, status=status.HTTP_201_CREATED)
        except ValueError as e:
            logger.exception('Failed to import items')
            return Response(
                {'error': 'Invalid request.'},
                status=status.HTTP_400_BAD_REQUEST
            )
        except Exception as e:
            logger.exception('Failed to import items')
            return Response(
                {'error': 'An unexpected error occurred during import.'},
                status=status.HTTP_500_INTERNAL_SERVER_ERROR
            )


@extend_schema_view(
    list=extend_schema(
        summary='List space material requests for a business (grid)',
        description=(
            'Grid endpoint for listing space material requests inside a business. '
            'Supports simple filtering via query parameters.'
        ),
        parameters=[
            OpenApiParameter(name='block_number', type=OpenApiTypes.INT, required=False),
            OpenApiParameter(name='floor_number', type=OpenApiTypes.INT, required=False),
            OpenApiParameter(name='unit_number', type=OpenApiTypes.STR, required=False),
            OpenApiParameter(name='space_name', type=OpenApiTypes.STR, required=False),
            OpenApiParameter(name='material_code', type=OpenApiTypes.STR, required=False),
        ],
        tags=['Project inventory'],
    ),
    create=extend_schema(
        summary='Create space material request for a business (form)',
        description='Form endpoint to create a new space material request under a business.',
        tags=['Project inventory'],
    ),
    retrieve=extend_schema(summary='Get space material request', tags=['Project inventory']),
    update=extend_schema(summary='Update space material request', tags=['Project inventory']),
    partial_update=extend_schema(summary='Patch space material request', tags=['Project inventory']),
    destroy=extend_schema(summary='Delete space material request', tags=['Project inventory']),
)
class SpaceMaterialRequestViewSet(ProjectNestedViewSetMixin, viewsets.ModelViewSet):
    """
    Project-scoped CRUD for SpaceMaterialRequest.
    """
    queryset = SpaceMaterialRequest.objects.all()
    serializer_class = SpaceMaterialRequestSerializer
    http_method_names = ['get', 'post', 'patch', 'put', 'delete', 'head', 'options']

    def get_permissions(self):
        return [IsAuthenticated(), IsProjectMember(), HasProjectPermission()]

    @property
    def required_permission(self):
        if self.request.method in SAFE_METHODS:
            return 'view_reports'
        return 'edit_reports'

    def get_queryset(self):
        qs = super().get_queryset()

        # Grid filters
        params = self.request.query_params
        block_number = params.get('block_number')
        floor_number = params.get('floor_number')
        unit_number = params.get('unit_number')
        space_name = params.get('space_name')
        material_code = params.get('material_code')

        if block_number not in (None, ''):
            qs = qs.filter(block_number=block_number)
        if floor_number not in (None, ''):
            qs = qs.filter(floor_number=floor_number)
        if unit_number:
            qs = qs.filter(unit_number__icontains=unit_number)
        if space_name:
            qs = qs.filter(space_name__icontains=space_name)
        if material_code:
            qs = qs.filter(material_code__icontains=material_code)

        return qs.select_related('project')


@extend_schema_view(
    list=extend_schema(
        summary='List department activity records for a business (grid)',
        description=(
            'Grid endpoint for listing per-department activity records inside a business. '
            'Supports a `department` filter (required for department pages) plus search and '
            'simple field filters. `date_from` and `date_to` are inclusive bounds (YYYY-MM-DD). '
            'Warehouse adds filters `material_type`, `consumption_location`, `supplier` and '
            'ordering on warehouse quantity/material fields.'
        ),
        parameters=[
            OpenApiParameter(
                name='department',
                type=OpenApiTypes.STR,
                required=False,
                description='Department slug; one of: buildings, mechanical, security, machinery, warehouse, electrical.',
            ),
            OpenApiParameter(name='date_from', type=OpenApiTypes.DATE, required=False),
            OpenApiParameter(name='date_to', type=OpenApiTypes.DATE, required=False),
            OpenApiParameter(name='location', type=OpenApiTypes.STR, required=False),
            OpenApiParameter(name='activity_description', type=OpenApiTypes.STR, required=False),
            OpenApiParameter(name='contractor', type=OpenApiTypes.STR, required=False),
            OpenApiParameter(name='unit', type=OpenApiTypes.STR, required=False),
            OpenApiParameter(name='material_type', type=OpenApiTypes.STR, required=False),
            OpenApiParameter(name='consumption_location', type=OpenApiTypes.STR, required=False),
            OpenApiParameter(name='supplier', type=OpenApiTypes.STR, required=False),
            OpenApiParameter(
                name='search',
                type=OpenApiTypes.STR,
                required=False,
                description=(
                    'Free-text search across location, activity_description, contractor, unit, '
                    'and warehouse fields material_type, consumption_location, supplier, description.'
                ),
            ),
            OpenApiParameter(
                name='ordering',
                type=OpenApiTypes.STR,
                required=False,
                description=(
                    'Field to order by, prefix with `-` for desc. E.g. `-date`, `location`, '
                    '`material_type`, `quantity_in`, `quantity_out`.'
                ),
            ),
            OpenApiParameter(name='page', type=OpenApiTypes.INT, required=False),
            OpenApiParameter(
                name='page_size',
                type=OpenApiTypes.INT,
                required=False,
                description='Page size (default 20, max 100).',
            ),
        ],
        tags=['Project activity records'],
    ),
    create=extend_schema(
        summary='Create department activity record',
        description=(
            'Create a department activity record. Payload shape depends on `department`:\n\n'
            '- **warehouse**: require `date`, `material_type`, `unit`, `consumption_location`, '
            '`supplier`; `quantity_in`/`quantity_out` ≥ 0 with at least one > 0; optional '
            '`description`. Generic fields `location`/`activity_description`/`contractor` are cleared.\n'
            '- **other departments**: require `date`, `location`, `activity_description`, '
            '`contractor` (+ `unit` except security). Warehouse-only fields are cleared to empty/0.'
        ),
        tags=['Project activity records'],
    ),
    retrieve=extend_schema(summary='Get department activity record', tags=['Project activity records']),
    update=extend_schema(summary='Update department activity record', tags=['Project activity records']),
    partial_update=extend_schema(summary='Patch department activity record', tags=['Project activity records']),
    destroy=extend_schema(summary='Delete department activity record', tags=['Project activity records']),
)
class DepartmentActivityRecordViewSet(ProjectNestedViewSetMixin, viewsets.ModelViewSet):
    """
    Project-scoped CRUD for `DepartmentActivityRecord`.

    Frontend per-department pages call this endpoint with `?department=<slug>`
    so the same model serves all six department grids. Warehouse uses material-movement
    fields; other departments keep the generic activity-log schema.
    """
    queryset = DepartmentActivityRecord.objects.all()
    serializer_class = DepartmentActivityRecordSerializer
    pagination_class = DepartmentActivityRecordPagination
    http_method_names = ['get', 'post', 'patch', 'put', 'delete', 'head', 'options']

    _ALLOWED_ORDERING_FIELDS = {
        'date',
        '-date',
        'created_at',
        '-created_at',
        'updated_at',
        '-updated_at',
        'location',
        '-location',
        'activity_description',
        '-activity_description',
        'contractor',
        '-contractor',
        'executed_quantity',
        '-executed_quantity',
        'unit',
        '-unit',
        'material_type',
        '-material_type',
        'quantity_in',
        '-quantity_in',
        'quantity_out',
        '-quantity_out',
        'consumption_location',
        '-consumption_location',
        'supplier',
        '-supplier',
    }

    def get_permissions(self):
        return [IsAuthenticated(), IsProjectMember(), HasUnitReportPermission()]

    def get_target_unit(self, request):
        dept = request.query_params.get('department')
        if not dept and request.method not in SAFE_METHODS:
            data = getattr(request, 'data', None)
            if isinstance(data, dict):
                dept = data.get('department')
        return dept or None

    @property
    def required_permission(self):
        if self.request.method in SAFE_METHODS:
            return 'view_reports'
        return 'edit_reports'

    def get_serializer_context(self):
        ctx = super().get_serializer_context()
        project_pk = self.kwargs.get('project_pk')
        if project_pk is not None:
            ctx['project_id'] = project_pk
        return ctx

    def get_queryset(self):
        project_pk = self.kwargs.get('project_pk')
        if project_pk is None:
            return self.queryset.none()
        qs = get_department_activity_queryset(project_pk, self.request.query_params)
        user = self.request.user
        if (
            self.request.method in SAFE_METHODS
            and has_organizational_observation(user)
        ) or active_member_has_codename(user, project_pk, 'view_reports'):
            return qs
        allowed = active_member_allowed_units(user, project_pk, mode='view')
        if 'buildings' in allowed:
            allowed = set(allowed) | {'civil'}
        return qs.filter(department__in=allowed)

    # -- unit-report ownership (feature 032, data-model §6) --------------

    def _current_parent_report(self, record_date, department):
        """Current unit-report for project/department/date, if one exists."""
        from sub_reports.models import DisciplineSubReport

        project_pk = self.kwargs.get('project_pk')
        if project_pk is None:
            return None
        target_units = ['civil', 'buildings'] if department in ('civil', 'buildings') else [department]
        return (
            DisciplineSubReport.objects
            .filter(
                project_id=project_pk,
                unit__in=target_units,
                report_date=record_date,
                is_current=True,
                is_deleted=False,
            )
            .first()
        )

    def _assert_parent_mutable(self, report):
        """Mutations require a current draft/rejected parent (or no parent yet)."""
        from rest_framework.exceptions import ValidationError as DrfValidationError

        if report is None:
            return
        if report.status not in ('draft', 'rejected'):
            raise DrfValidationError({
                'detail': 'گزارش واحد قابل ویرایش نیست',
                'code': 'unit_report_not_editable',
            })

    def perform_create(self, serializer):
        project_pk = self.kwargs.get('project_pk')
        record_date = serializer.validated_data.get('date')
        department = serializer.validated_data.get('department')
        if project_pk is not None and not active_member_has_unit_permission(
            self.request.user, project_pk, department, mode='edit'
        ):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied('You do not have permission to edit this unit.')
        parent = self._current_parent_report(record_date, department) if record_date and department else None
        self._assert_parent_mutable(parent)
        kwargs = {'project_id': project_pk} if project_pk is not None else {}
        if parent is not None:
            kwargs['unit_report'] = parent
        serializer.save(**kwargs)

    def perform_update(self, serializer):
        instance = serializer.instance
        target_department = serializer.validated_data.get('department', instance.department)
        project_pk = self.kwargs.get('project_pk')
        if project_pk is not None and not active_member_has_unit_permission(
            self.request.user, project_pk, target_department, mode='edit'
        ):
            from rest_framework.exceptions import PermissionDenied
            raise PermissionDenied('You do not have permission to edit this unit.')
        parent = instance.unit_report or self._current_parent_report(instance.date, instance.department)
        self._assert_parent_mutable(parent)
        if parent is not None and instance.unit_report_id is None:
            serializer.save(unit_report=parent)
        else:
            serializer.save()

    def perform_destroy(self, instance):
        parent = instance.unit_report or self._current_parent_report(instance.date, instance.department)
        self._assert_parent_mutable(parent)
        instance.delete()
