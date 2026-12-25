from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower

from common.models import AuditSoftDeleteModel


class ExecutionLocationType(models.TextChoices):
    """Standard Construction Management Location Breakdown Structure (LBS) spatial tiers."""

    PARCEL = 'parcel', 'Parcel / Site'
    PHASE = 'phase', 'Phase / Work Front'
    BLOCK = 'block', 'Block / Building'
    FLOOR = 'floor', 'Floor / Level'
    UNIT = 'unit', 'Unit'
    ZONE = 'zone', 'Zone / Wing'
    SPACE = 'space', 'Space / Unit / Room'
    OUTDOOR = 'outdoor', 'Outdoor / General Area'


class ExecutionLocation(AuditSoftDeleteModel):
    """
    Project-scoped hierarchical activity execution location (Location Breakdown Structure).

    Supports up to 6 nesting levels (depth 0..5) aligned with ISO 12006-2, IFC spatial
    structure, and Location-Based Management Systems (LBMS).
    """

    project = models.ForeignKey(
        'projects.Project',
        on_delete=models.CASCADE,
        related_name='execution_locations',
    )
    parent = models.ForeignKey(
        'self',
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name='children',
    )
    code = models.CharField(max_length=50)
    name = models.CharField(max_length=160)
    location_type = models.CharField(
        max_length=24,
        choices=ExecutionLocationType.choices,
        default=ExecutionLocationType.ZONE,
    )
    grid_axis = models.CharField(max_length=80, blank=True, default='')
    elevation = models.CharField(max_length=40, blank=True, default='')
    description = models.TextField(blank=True, default='')
    sort_order = models.PositiveIntegerField(default=0)
    is_active = models.BooleanField(default=True)

    class Meta:
        db_table = 'project_execution_locations'
        ordering = ['sort_order', 'code', 'name']
        constraints = [
            models.UniqueConstraint(
                Lower('code'),
                'project',
                condition=Q(is_deleted=False, is_active=True),
                name='uniq_exec_location_project_active_code',
            ),
        ]
        indexes = [
            models.Index(
                fields=['project', 'parent', 'sort_order'],
                name='idx_exec_loc_proj_parent_sort',
            ),
            models.Index(
                fields=['project', 'is_active', 'is_deleted'],
                name='idx_exec_loc_proj_active',
            ),
        ]

    def __str__(self) -> str:
        return f'{self.code} — {self.name}'
