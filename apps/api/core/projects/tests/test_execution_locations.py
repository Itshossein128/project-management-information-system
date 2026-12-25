"""Tests for project-scoped Activity Execution Locations (LBS) CRUD, invariants, permissions, concurrency, and performance."""
from __future__ import annotations

import threading
import time
from datetime import date

import pytest
from django.contrib.auth.models import Group
from django.db import close_old_connections, connection
from django.test.utils import CaptureQueriesContext
from rest_framework.test import APIClient

from common.reporting_units import SpecialtyUnit
from master_data.models import (
    MemberStatus,
    OrganizationUnit,
    OrgUnitStatus,
    ProjectMember,
    ProjectMemberRole,
)
from projects.models import ExecutionLocation, ExecutionLocationType, Project
from sub_reports.models import DisciplineSubReport, DisciplineSubReportActivity, SubReportStatus


pytestmark = pytest.mark.django_db


def _locations_url(project_id, loc_id=None) -> str:
    base = f'/api/v1/projects/{project_id}/execution-locations/'
    return f'{base}{loc_id}/' if loc_id else base


def _auth_client_for(user) -> APIClient:
    client = APIClient()
    client.force_authenticate(user=user)
    return client


def _add_member(project, user, role):
    member = ProjectMember.objects.create(
        project=project,
        user=user,
        status=MemberStatus.ACTIVE,
    )
    ProjectMemberRole.objects.create(member=member, role=role)
    return member


class TestExecutionLocationCRUDAndHierarchy:
    def test_create_four_level_hierarchy_and_spatial_breakdown(self, auth_client, project):
        # Level 1: Parcel
        r1 = auth_client.post(
            _locations_url(project.id),
            {
                'code': 'P10',
                'name': 'قطعه ۱۰',
                'location_type': ExecutionLocationType.PARCEL,
                'sort_order': 1,
            },
            format='json',
        )
        assert r1.status_code == 201, r1.data
        parcel_id = r1.data['id']
        assert r1.data['depth'] == 0
        assert r1.data['full_path'] == 'قطعه ۱۰'
        assert r1.data['spatial_breakdown'] == {
            'parcel': 'قطعه ۱۰',
            'block': None,
            'floor': None,
            'zone': None,
        }

        # Level 2: Block
        r2 = auth_client.post(
            _locations_url(project.id),
            {
                'parent': parcel_id,
                'code': 'B32',
                'name': 'بلوک ۳۲',
                'location_type': ExecutionLocationType.BLOCK,
                'sort_order': 1,
            },
            format='json',
        )
        assert r2.status_code == 201, r2.data
        block_id = r2.data['id']

        # Level 3: Floor with elevation
        r3 = auth_client.post(
            _locations_url(project.id),
            {
                'parent': block_id,
                'code': 'F02',
                'name': 'طبقه دوم',
                'location_type': ExecutionLocationType.FLOOR,
                'elevation': '+6.40 m',
                'sort_order': 2,
            },
            format='json',
        )
        assert r3.status_code == 201, r3.data
        floor_id = r3.data['id']

        # Level 4: Zone with grid/axis
        r4 = auth_client.post(
            _locations_url(project.id),
            {
                'parent': floor_id,
                'code': 'Z-N',
                'name': 'زون شمالی',
                'location_type': ExecutionLocationType.ZONE,
                'grid_axis': 'A-C / 1-4',
                'sort_order': 1,
            },
            format='json',
        )
        assert r4.status_code == 201, r4.data
        assert r4.data['depth'] == 3
        assert r4.data['full_path'] == 'قطعه ۱۰ › بلوک ۳۲ › طبقه دوم › زون شمالی'
        assert r4.data['full_code_path'] == 'P10 / B32 / F02 / Z-N'
        assert r4.data['spatial_breakdown'] == {
            'parcel': 'قطعه ۱۰',
            'block': 'بلوک ۳۲',
            'floor': 'طبقه دوم',
            'zone': 'زون شمالی',
        }
        assert r4.data['grid_axis'] == 'A-C / 1-4'

        # List returns pre-order tree and can_manage=True
        list_resp = auth_client.get(_locations_url(project.id))
        assert list_resp.status_code == 200
        assert list_resp.data['can_manage'] is True
        codes = [item['code'] for item in list_resp.data['results']]
        assert codes == ['P10', 'B32', 'F02', 'Z-N']

    def test_requires_explicit_valid_location_type_at_creation(self, auth_client, project):
        # Missing location_type must be rejected (never silently defaulted)
        r_missing = auth_client.post(
            _locations_url(project.id),
            {'code': 'NT1', 'name': 'بدون نوع'},
            format='json',
        )
        assert r_missing.status_code == 400
        assert r_missing.data['error']['code'] == 'location_type_required'

        # Invalid location_type must be rejected with stable error code
        r_invalid = auth_client.post(
            _locations_url(project.id),
            {'code': 'NT2', 'name': 'نوع نامعتبر', 'location_type': 'warehouse_wing'},
            format='json',
            HTTP_ACCEPT_LANGUAGE='en',
        )
        assert r_invalid.status_code == 400
        assert r_invalid.data['error']['code'] == 'invalid_location_type'
        assert 'invalid' in r_invalid.data['error']['message'].lower()

    def test_active_code_uniqueness_across_lifecycle_and_project_boundaries(
        self, auth_client, project, user
    ):
        # Create active B01
        r1 = auth_client.post(
            _locations_url(project.id),
            {'code': 'B01', 'name': 'بلوک ۱', 'location_type': 'block'},
            format='json',
        )
        assert r1.status_code == 201
        first_id = r1.data['id']

        # Duplicate active code (exact & case-insensitive) rejected
        r_dup = auth_client.post(
            _locations_url(project.id),
            {'code': 'b01', 'name': 'بلوک تکراری', 'location_type': 'block'},
            format='json',
        )
        assert r_dup.status_code == 400
        assert r_dup.data['error']['code'] == 'location_code_duplicate'

        # Deactivating first B01 frees the code for a new active B01 (FR-006)
        r_deact = auth_client.patch(
            _locations_url(project.id, first_id),
            {'is_active': False},
            format='json',
        )
        assert r_deact.status_code == 200

        r_reused = auth_client.post(
            _locations_url(project.id),
            {'code': 'B01', 'name': 'بلوک ۱ جدید', 'location_type': 'block'},
            format='json',
        )
        assert r_reused.status_code == 201
        second_id = r_reused.data['id']

        # Reactivating retired B01 while second B01 is active is blocked
        r_react_blocked = auth_client.patch(
            _locations_url(project.id, first_id),
            {'is_active': True},
            format='json',
            HTTP_ACCEPT_LANGUAGE='en',
        )
        assert r_react_blocked.status_code == 400
        assert r_react_blocked.data['error']['code'] == 'location_code_duplicate'
        assert 'already exists' in r_react_blocked.data['error']['message'].lower()

        # Once second B01 is deactivated, first B01 can be reactivated cleanly
        assert (
            auth_client.patch(
                _locations_url(project.id, second_id),
                {'is_active': False},
                format='json',
            ).status_code
            == 200
        )
        assert (
            auth_client.patch(
                _locations_url(project.id, first_id),
                {'is_active': True},
                format='json',
            ).status_code
            == 200
        )

        # Same active code in a different project is always allowed
        other_project = Project.objects.create(
            project_code='PRJ-LOC-2',
            project_name='Other Project',
            employer='Employer',
        )
        ExecutionLocation.objects.create(
            project=other_project,
            code='B01',
            name='Other Block 1',
            location_type='block',
            created_by=user,
        )
        assert (
            ExecutionLocation.objects.filter(
                code='B01', is_deleted=False, is_active=True
            ).count()
            == 2
        )

    def test_inactive_parent_blocks_new_assignments_but_allows_historical_branch_maintenance(
        self, auth_client, project, user
    ):
        block = ExecutionLocation.objects.create(
            project=project,
            code='BLK-HIST',
            name='بلوک تاریخی',
            location_type='block',
            is_active=True,
            created_by=user,
        )
        floor = ExecutionLocation.objects.create(
            project=project,
            parent=block,
            code='FLR-HIST',
            name='طبقه تاریخی',
            location_type='floor',
            is_active=True,
            created_by=user,
        )
        other_root = ExecutionLocation.objects.create(
            project=project,
            code='BLK-ACT',
            name='بلوک فعال',
            location_type='block',
            is_active=True,
            created_by=user,
        )

        # Deactivate block -> both block and floor become effectively inactive
        block.is_active = False
        block.save(update_fields=['is_active'])

        # Creating a new child under inactive block is blocked
        r_new_child = auth_client.post(
            _locations_url(project.id),
            {
                'parent': str(block.id),
                'code': 'FLR-NEW',
                'name': 'طبقه جدید زیر غیرفعال',
                'location_type': 'floor',
            },
            format='json',
        )
        assert r_new_child.status_code == 400
        assert r_new_child.data['error']['code'] == 'location_parent_inactive'

        # Creating a new child under effectively-inactive floor is also blocked
        r_grandchild = auth_client.post(
            _locations_url(project.id),
            {
                'parent': str(floor.id),
                'code': 'ZN-NEW',
                'name': 'زون جدید',
                'location_type': 'zone',
            },
            format='json',
        )
        assert r_grandchild.status_code == 400
        assert r_grandchild.data['error']['code'] == 'location_parent_inactive'

        # Reparenting an active node under an inactive parent is blocked
        r_reparent = auth_client.patch(
            _locations_url(project.id, other_root.id),
            {'parent': str(block.id)},
            format='json',
        )
        assert r_reparent.status_code == 400
        assert r_reparent.data['error']['code'] == 'location_parent_inactive'

        # Ordinary maintenance of existing node in historical branch (keeping same parent) succeeds
        r_maint = auth_client.patch(
            _locations_url(project.id, floor.id),
            {'name': 'طبقه تاریخی (اصلاح عنوان)', 'description': 'نگهداری سابقه'},
            format='json',
        )
        assert r_maint.status_code == 200, r_maint.data
        assert r_maint.data['name'] == 'طبقه تاریخی (اصلاح عنوان)'
        assert r_maint.data['parent'] == block.id

    def test_circular_parent_and_max_depth_rejected(self, auth_client, project):
        parent_id = None
        ids = []
        # Create 6 levels (depth 0..5) — allowed
        for idx in range(6):
            resp = auth_client.post(
                _locations_url(project.id),
                {
                    'parent': parent_id,
                    'code': f'L{idx}',
                    'name': f'Level {idx}',
                    'location_type': 'zone',
                },
                format='json',
            )
            assert resp.status_code == 201, resp.data
            parent_id = resp.data['id']
            ids.append(parent_id)

        # 7th level (depth 6) — rejected
        resp_deep = auth_client.post(
            _locations_url(project.id),
            {
                'parent': ids[-1],
                'code': 'L6',
                'name': 'Too deep',
                'location_type': 'space',
            },
            format='json',
        )
        assert resp_deep.status_code == 400
        assert resp_deep.data['error']['code'] == 'location_max_depth_exceeded'

        # Circular parent (root -> descendant) — rejected
        resp_cycle = auth_client.patch(
            _locations_url(project.id, ids[0]),
            {'parent': ids[2]},
            format='json',
        )
        assert resp_cycle.status_code == 400
        assert resp_cycle.data['error']['code'] == 'location_circular_parent'

    def test_parent_deactivation_cascades_effective_active_and_active_only_filter(
        self, auth_client, project, user
    ):
        block = ExecutionLocation.objects.create(
            project=project,
            code='B1',
            name='بلوک ۱',
            location_type='block',
            created_by=user,
        )
        floor = ExecutionLocation.objects.create(
            project=project,
            parent=block,
            code='F1',
            name='طبقه ۱',
            location_type='floor',
            created_by=user,
        )

        # Deactivate parent block
        resp = auth_client.patch(
            _locations_url(project.id, block.id),
            {'is_active': False},
            format='json',
        )
        assert resp.status_code == 200
        assert resp.data['is_effectively_active'] is False

        # Child still has is_active=True, but is_effectively_active=False
        all_resp = auth_client.get(_locations_url(project.id))
        by_id = {item['id']: item for item in all_resp.data['results']}
        assert by_id[str(floor.id)]['is_active'] is True
        assert by_id[str(floor.id)]['is_effectively_active'] is False

        # active_only=true excludes both parent and descendant
        active_resp = auth_client.get(_locations_url(project.id) + '?active_only=true')
        assert active_resp.status_code == 200
        assert active_resp.data['results'] == []

    def test_delete_guards_bilingual_for_children_and_activity_usage(
        self, auth_client, project, user
    ):
        block = ExecutionLocation.objects.create(
            project=project,
            code='B10',
            name='بلوک ۱۰',
            location_type='block',
            created_by=user,
        )
        zone = ExecutionLocation.objects.create(
            project=project,
            parent=block,
            code='Z10',
            name='زون ۱۰',
            location_type='zone',
            created_by=user,
        )

        # Parent cannot be deleted while it has children (Persian + English)
        r_has_kids_fa = auth_client.delete(
            _locations_url(project.id, block.id), HTTP_ACCEPT_LANGUAGE='fa'
        )
        assert r_has_kids_fa.status_code == 409
        assert r_has_kids_fa.data['code'] == 'location_has_children'
        assert 'زیرموقعیت' in r_has_kids_fa.data['detail']

        r_has_kids_en = auth_client.delete(
            _locations_url(project.id, block.id), HTTP_ACCEPT_LANGUAGE='en'
        )
        assert r_has_kids_en.status_code == 409
        assert r_has_kids_en.data['code'] == 'location_has_children'
        assert 'child locations' in r_has_kids_en.data['detail'].lower()

        # Link an activity to zone -> zone cannot be deleted
        report = DisciplineSubReport.objects.create(
            project=project,
            report_date=date(2025, 3, 1),
            unit=SpecialtyUnit.BUILDINGS,
            discipline='civil',
            status=SubReportStatus.DRAFT,
            created_by=user,
        )
        act_row = DisciplineSubReportActivity.objects.create(
            sub_report=report,
            row_number=1,
            shift='shift_1',
            activity_description='بتن‌ریزی',
            execution_location_ref=zone,
        )

        r_in_use_en = auth_client.delete(
            _locations_url(project.id, zone.id), HTTP_ACCEPT_LANGUAGE='en'
        )
        assert r_in_use_en.status_code == 409
        assert r_in_use_en.data['code'] == 'location_in_use'
        assert 'referenced by recorded activities' in r_in_use_en.data['detail'].lower()

        # Soft-delete activity -> now zone can be deleted, then block can be deleted
        act_row.is_deleted = True
        act_row.save(update_fields=['is_deleted'])

        assert auth_client.delete(_locations_url(project.id, zone.id)).status_code == 204
        assert auth_client.delete(_locations_url(project.id, block.id)).status_code == 204


class TestExecutionLocationPermissionsAndIsolation:
    def test_viewer_can_read_but_cannot_mutate(self, project, other_user, viewer_role):
        _add_member(project, other_user, viewer_role)
        client = _auth_client_for(other_user)

        get_resp = client.get(_locations_url(project.id))
        assert get_resp.status_code == 200
        assert get_resp.data['can_manage'] is False

        post_resp = client.post(
            _locations_url(project.id),
            {'code': 'X1', 'name': 'Unauthorized', 'location_type': 'block'},
            format='json',
        )
        assert post_resp.status_code == 403

    def test_cross_project_parent_and_detail_idor_blocked(self, auth_client, project, user):
        other_project = Project.objects.create(
            project_code='PRJ-FOREIGN-LOC',
            project_name='Foreign Project',
            employer='Employer',
        )
        foreign_loc = ExecutionLocation.objects.create(
            project=other_project,
            code='FP1',
            name='Foreign Parcel',
            location_type='parcel',
            created_by=user,
        )

        # Cannot reference foreign parent
        r_parent = auth_client.post(
            _locations_url(project.id),
            {
                'parent': str(foreign_loc.id),
                'code': 'B1',
                'name': 'Child',
                'location_type': 'block',
            },
            format='json',
        )
        assert r_parent.status_code == 400
        assert r_parent.data['error']['code'] == 'location_parent_not_in_project'

        # Cannot retrieve foreign location via current project URL
        r_get = auth_client.get(_locations_url(project.id, foreign_loc.id))
        assert r_get.status_code == 404

    def test_scoped_system_admin_observation_enforces_organization_boundary(
        self, project, user, other_user
    ):
        admin_group, _ = Group.objects.get_or_create(name='admin')
        other_user.groups.add(admin_group)

        org_a = OrganizationUnit.objects.create(
            code='ORG-A-LOC',
            name='Organization A',
            status=OrgUnitStatus.ACTIVE,
            created_by=user,
        )
        org_b = OrganizationUnit.objects.create(
            code='ORG-B-LOC',
            name='Organization B',
            status=OrgUnitStatus.ACTIVE,
            created_by=user,
        )
        project.owning_unit = org_a
        project.save(update_fields=['owning_unit'])

        client = _auth_client_for(other_user)

        # 1. Unassigned admin (org_unit=None) is denied
        assert client.get(_locations_url(project.id)).status_code == 403

        # 2. Foreign-organization admin (org_b) is denied
        other_user.org_unit = org_b
        other_user.save(update_fields=['org_unit'])
        assert client.get(_locations_url(project.id)).status_code == 403

        # 3. Same-organization active owning_unit admin can read (can_manage=False)
        other_user.org_unit = org_a
        other_user.save(update_fields=['org_unit'])
        get_resp = client.get(_locations_url(project.id))
        assert get_resp.status_code == 200
        assert get_resp.data['can_manage'] is False

        # 4. Same-organization observer is still denied on mutations (POST/PATCH/DELETE)
        loc = ExecutionLocation.objects.create(
            project=project,
            code='OBS1',
            name='Observer Test',
            location_type='block',
            created_by=user,
        )
        assert (
            client.post(
                _locations_url(project.id),
                {'code': 'ADM1', 'name': 'Admin Mutate', 'location_type': 'block'},
                format='json',
            ).status_code
            == 403
        )
        assert (
            client.patch(
                _locations_url(project.id, loc.id),
                {'name': 'Blocked Edit'},
                format='json',
            ).status_code
            == 403
        )
        assert client.delete(_locations_url(project.id, loc.id)).status_code == 403

        # 5. Inactive owning unit denies observation
        org_a.status = OrgUnitStatus.INACTIVE
        org_a.save(update_fields=['status'])
        assert client.get(_locations_url(project.id)).status_code == 403


class TestExecutionLocationPerformance:
    def test_500_node_list_and_search_bounded_queries_and_latency(
        self, auth_client, project, user
    ):
        # Build a realistic 500-node 4-level LBS tree: 5 parcels x 5 blocks x 5 floors x 4 zones = 500
        # Using bulk_create for fast fixture setup
        parcels = [
            ExecutionLocation(
                project=project,
                code=f'P{p:02d}',
                name=f'قطعه {p}',
                location_type=ExecutionLocationType.PARCEL,
                sort_order=p,
                created_by=user,
            )
            for p in range(1, 6)
        ]
        ExecutionLocation.objects.bulk_create(parcels)

        blocks = []
        for p_idx, parcel in enumerate(parcels, start=1):
            for b in range(1, 6):
                blocks.append(
                    ExecutionLocation(
                        project=project,
                        parent=parcel,
                        code=f'P{p_idx:02d}-B{b:02d}',
                        name=f'بلوک {p_idx}-{b}',
                        location_type=ExecutionLocationType.BLOCK,
                        sort_order=b,
                        created_by=user,
                    )
                )
        ExecutionLocation.objects.bulk_create(blocks)

        floors = []
        for blk in blocks:
            for f in range(1, 6):
                floors.append(
                    ExecutionLocation(
                        project=project,
                        parent=blk,
                        code=f'{blk.code}-F{f:02d}',
                        name=f'طبقه {f}',
                        location_type=ExecutionLocationType.FLOOR,
                        elevation=f'+{f * 3}.20 m',
                        sort_order=f,
                        created_by=user,
                    )
                )
        ExecutionLocation.objects.bulk_create(floors)

        zones = []
        for flr in floors:
            for z in range(1, 4):
                zones.append(
                    ExecutionLocation(
                        project=project,
                        parent=flr,
                        code=f'{flr.code}-Z{z}',
                        name=f'زون {z}',
                        location_type=ExecutionLocationType.ZONE,
                        grid_axis=f'A-C / {z}-{z + 2}',
                        sort_order=z,
                        created_by=user,
                    )
                )
        ExecutionLocation.objects.bulk_create(zones)

        total_count = ExecutionLocation.objects.filter(project=project, is_deleted=False).count()
        assert total_count == 5 + 25 + 125 + 375 == 530

        # Measure full 530-node tree assembly (must be exactly 2 SQL queries, zero N+1)
        from projects.location_services import build_location_tree_metadata

        with CaptureQueriesContext(connection) as ctx_service:
            ordered, meta_map = build_location_tree_metadata(project.id)
        assert len(ordered) == 530
        assert len(meta_map) == 530
        assert len(ctx_service.captured_queries) == 2

        # Warm up URLconf/middleware once before measuring steady-state latency
        assert auth_client.get(_locations_url(project.id) + '?parent=root').status_code == 200

        # Measure full HTTP 530-node list query count and latency (bounded constant queries, < 200ms)
        with CaptureQueriesContext(connection) as ctx_list:
            t0 = time.perf_counter()
            resp_list = auth_client.get(_locations_url(project.id))
            list_ms = (time.perf_counter() - t0) * 1000.0

        assert resp_list.status_code == 200
        assert len(resp_list.data['results']) == 530
        assert len(ctx_list.captured_queries) <= 25, (
            f'Expected bounded constant queries (<=25), got {len(ctx_list.captured_queries)}'
        )
        assert list_ms < 200.0, f'530-node list took {list_ms:.1f}ms (target < 200ms)'

        # Measure search latency and query count (must match list's constant query budget)
        with CaptureQueriesContext(connection) as ctx_search:
            t1 = time.perf_counter()
            resp_search = auth_client.get(_locations_url(project.id) + '?search=P03-B02-F04')
            search_ms = (time.perf_counter() - t1) * 1000.0

        print(
            f'\n[BENCHMARK 530 nodes] service_queries={len(ctx_service.captured_queries)}, '
            f'http_queries={len(ctx_list.captured_queries)}, '
            f'list_ms={list_ms:.1f}ms, search_ms={search_ms:.1f}ms'
        )

        assert resp_search.status_code == 200
        assert len(resp_search.data['results']) == 4  # floor + 3 child zones
        assert len(ctx_search.captured_queries) == len(ctx_list.captured_queries)
        assert search_ms < 200.0, f'530-node search took {search_ms:.1f}ms (target < 200ms)'


@pytest.mark.django_db(transaction=True, serialized_rollback=True)
class TestExecutionLocationConcurrency:
    def test_concurrent_conflicting_reparents_cannot_create_cycle(
        self, project, user
    ):
        loc_a = ExecutionLocation.objects.create(
            project=project,
            code='CONC-A',
            name='Node A',
            location_type=ExecutionLocationType.BLOCK,
            created_by=user,
        )
        loc_b = ExecutionLocation.objects.create(
            project=project,
            code='CONC-B',
            name='Node B',
            location_type=ExecutionLocationType.BLOCK,
            created_by=user,
        )

        barrier = threading.Barrier(2)
        statuses = []

        def _reparent(target_id, new_parent_id):
            close_old_connections()
            try:
                client = _auth_client_for(user)
                barrier.wait(timeout=5)
                resp = client.patch(
                    _locations_url(project.id, target_id),
                    {'parent': str(new_parent_id)},
                    format='json',
                )
                statuses.append(resp.status_code)
            finally:
                close_old_connections()

        t1 = threading.Thread(target=_reparent, args=(loc_a.id, loc_b.id))
        t2 = threading.Thread(target=_reparent, args=(loc_b.id, loc_a.id))
        t1.start()
        t2.start()
        t1.join(timeout=15)
        t2.join(timeout=15)

        assert sorted(statuses) == [200, 400]
        loc_a.refresh_from_db()
        loc_b.refresh_from_db()
        # No cycle: cannot both point to each other
        assert not (loc_a.parent_id == loc_b.id and loc_b.parent_id == loc_a.id)

    def test_concurrent_child_create_and_parent_delete_preserves_integrity(
        self, project, user
    ):
        parent = ExecutionLocation.objects.create(
            project=project,
            code='CONC-P',
            name='Parent',
            location_type=ExecutionLocationType.BLOCK,
            created_by=user,
        )

        barrier = threading.Barrier(2)
        results = {}

        def _delete_parent():
            close_old_connections()
            try:
                client = _auth_client_for(user)
                barrier.wait(timeout=5)
                resp = client.delete(_locations_url(project.id, parent.id))
                results['delete'] = resp.status_code
            finally:
                close_old_connections()

        def _create_child():
            close_old_connections()
            try:
                client = _auth_client_for(user)
                barrier.wait(timeout=5)
                resp = client.post(
                    _locations_url(project.id),
                    {
                        'parent': str(parent.id),
                        'code': 'CONC-C',
                        'name': 'Child',
                        'location_type': ExecutionLocationType.FLOOR,
                    },
                    format='json',
                )
                results['create'] = resp.status_code
            finally:
                close_old_connections()

        t1 = threading.Thread(target=_delete_parent)
        t2 = threading.Thread(target=_create_child)
        t1.start()
        t2.start()
        t1.join(timeout=15)
        t2.join(timeout=15)

        parent.refresh_from_db()
        child_exists = ExecutionLocation.objects.filter(
            project=project, parent_id=parent.id, is_deleted=False
        ).exists()
        # Valid serialized outcomes:
        # (a) delete won (204), child rejected (400) -> parent deleted, no child
        # (b) child won (201), delete blocked (409) -> parent active, child exists
        if results['delete'] == 204:
            assert results['create'] == 400
            assert parent.is_deleted is True
            assert child_exists is False
        else:
            assert results['delete'] == 409
            assert results['create'] == 201
            assert parent.is_deleted is False
            assert child_exists is True


class TestExecutionLocationVoiceRequirements:
    def test_create_without_code_or_blank_code_generates_meaningful_unique_codes(
        self, auth_client, project
    ):
        r_parcel1 = auth_client.post(
            _locations_url(project.id),
            {
                'name': 'قطعه ۱۰',
                'location_type': ExecutionLocationType.PARCEL,
            },
            format='json',
        )
        assert r_parcel1.status_code == 201, r_parcel1.data
        assert r_parcel1.data['code'] == 'P10'

        r_parcel2 = auth_client.post(
            _locations_url(project.id),
            {
                'code': '   ',
                'name': 'قطعه ۱۰',
                'location_type': ExecutionLocationType.PARCEL,
            },
            format='json',
        )
        assert r_parcel2.status_code == 201, r_parcel2.data
        assert r_parcel2.data['code']
        assert r_parcel2.data['code'] != r_parcel1.data['code']

        r_block = auth_client.post(
            _locations_url(project.id),
            {
                'parent': r_parcel1.data['id'],
                'name': 'بلوک ۳۲',
                'location_type': ExecutionLocationType.BLOCK,
            },
            format='json',
        )
        assert r_block.status_code == 201, r_block.data
        assert r_block.data['code'] == 'B32'

        r_floor = auth_client.post(
            _locations_url(project.id),
            {
                'parent': r_block.data['id'],
                'name': 'طبقه ۲',
                'location_type': ExecutionLocationType.FLOOR,
            },
            format='json',
        )
        assert r_floor.status_code == 201, r_floor.data
        assert r_floor.data['code'] == 'F2'

        r_unit = auth_client.post(
            _locations_url(project.id),
            {
                'parent': r_floor.data['id'],
                'name': 'واحد ۱',
                'location_type': ExecutionLocationType.UNIT,
            },
            format='json',
        )
        assert r_unit.status_code == 201, r_unit.data
        assert r_unit.data['code'] == 'U1'
        assert r_unit.data['children_count'] == 0

        r_space = auth_client.post(
            _locations_url(project.id),
            {
                'parent': r_unit.data['id'],
                'name': 'دیوار آشپزخانه',
                'location_type': ExecutionLocationType.SPACE,
            },
            format='json',
        )
        assert r_space.status_code == 201, r_space.data
        assert r_space.data['code'].startswith('S-')
        assert r_space.data['spatial_breakdown'] == {
            'parcel': 'قطعه ۱۰',
            'block': 'بلوک ۳۲',
            'floor': 'طبقه ۲',
            'zone': 'واحد ۱ / دیوار آشپزخانه',
        }

    def test_edit_preserves_existing_and_explicit_codes(self, auth_client, project):
        r_create = auth_client.post(
            _locations_url(project.id),
            {
                'name': 'قطعه ۸',
                'location_type': ExecutionLocationType.PARCEL,
            },
            format='json',
        )
        assert r_create.status_code == 201
        loc_id = r_create.data['id']
        assigned_code = r_create.data['code']
        assert assigned_code == 'P8'

        # PATCH without code preserves assigned code
        r_patch = auth_client.patch(
            _locations_url(project.id, loc_id),
            {'name': 'قطعه ۸ (اصلاحی)'},
            format='json',
        )
        assert r_patch.status_code == 200
        assert r_patch.data['code'] == assigned_code

        # PATCH with blank code preserves existing code
        r_patch_blank = auth_client.patch(
            _locations_url(project.id, loc_id),
            {
                'code': '',
                'name': 'قطعه ۸ (دوم)',
                'location_type': ExecutionLocationType.PARCEL,
            },
            format='json',
        )
        assert r_patch_blank.status_code == 200, r_patch_blank.data
        assert r_patch_blank.data['code'] == assigned_code

        # Explicit code update succeeds
        r_explicit = auth_client.patch(
            _locations_url(project.id, loc_id),
            {'code': 'P8-EXPLICIT'},
            format='json',
        )
        assert r_explicit.status_code == 200
        assert r_explicit.data['code'] == 'P8-EXPLICIT'

    def test_partial_chains_allowed_without_forced_children(self, auth_client, project):
        r_parcel = auth_client.post(
            _locations_url(project.id),
            {'name': 'قطعه ۱۰', 'location_type': ExecutionLocationType.PARCEL},
            format='json',
        )
        assert r_parcel.status_code == 201

        r_equip = auth_client.post(
            _locations_url(project.id),
            {
                'parent': r_parcel.data['id'],
                'name': 'تجهیز کارگاه برق',
                'location_type': ExecutionLocationType.ZONE,
            },
            format='json',
        )
        assert r_equip.status_code == 201

        r_foundation = auth_client.post(
            _locations_url(project.id),
            {
                'parent': r_parcel.data['id'],
                'name': 'فونداسیون',
                'location_type': ExecutionLocationType.ZONE,
            },
            format='json',
        )
        assert r_foundation.status_code == 201
        assert r_foundation.data['spatial_breakdown'] == {
            'parcel': 'قطعه ۱۰',
            'block': None,
            'floor': None,
            'zone': 'فونداسیون',
        }

        r_outdoor = auth_client.post(
            _locations_url(project.id),
            {'name': 'محوطه', 'location_type': ExecutionLocationType.OUTDOOR},
            format='json',
        )
        assert r_outdoor.status_code == 201
        assert r_outdoor.data['children_count'] == 0

    def test_list_search_ignores_grid_axis_and_elevation(self, auth_client, project):
        r = auth_client.post(
            _locations_url(project.id),
            {
                'code': 'S-99',
                'name': 'اتاق نمونه',
                'location_type': ExecutionLocationType.SPACE,
                'grid_axis': 'AXIS-ONLY-99',
                'elevation': '+99.9m',
            },
            format='json',
        )
        assert r.status_code == 201

        r_axis = auth_client.get(f'{_locations_url(project.id)}?search=AXIS-ONLY-99')
        assert r_axis.status_code == 200
        assert len(r_axis.data['results']) == 0

        r_elev = auth_client.get(f'{_locations_url(project.id)}?search=%2B99.9m')
        assert r_elev.status_code == 200
        assert len(r_elev.data['results']) == 0

        r_name = auth_client.get(f'{_locations_url(project.id)}?search=اتاق')
        assert r_name.status_code == 200
        assert len(r_name.data['results']) == 1


@pytest.mark.django_db(transaction=True, serialized_rollback=True)
class TestExecutionLocationVoiceConcurrency:
    def test_concurrent_blank_code_creates_never_collide(self, project, user):
        barrier = threading.Barrier(2)
        results = []

        def _create():
            close_old_connections()
            try:
                client = _auth_client_for(user)
                barrier.wait(timeout=5)
                resp = client.post(
                    _locations_url(project.id),
                    {
                        'name': 'خواب ۱',
                        'location_type': ExecutionLocationType.SPACE,
                    },
                    format='json',
                )
                results.append((resp.status_code, resp.data.get('code')))
            finally:
                close_old_connections()

        t1 = threading.Thread(target=_create)
        t2 = threading.Thread(target=_create)
        t1.start()
        t2.start()
        t1.join(timeout=15)
        t2.join(timeout=15)

        assert len(results) == 2
        assert all(status == 201 for status, _ in results), results
        codes = [code for _, code in results]
        assert codes[0] and codes[1] and codes[0] != codes[1]
