"""T052: Pre-0029 audit_stakeholder_roles compatibility and 0029 migration preservation/rollback tests."""

from io import StringIO
import json

import pytest
from django.core.management import call_command
from django.db import connection
from django.db.migrations.executor import MigrationExecutor


# Match the following concurrency tests so flush does not recreate content types
# before Django restores the serialized migration data.
@pytest.mark.django_db(transaction=True, serialized_rollback=True)
def test_t052_audit_stakeholder_roles_pre_0029_and_0029_migration_rollback(user):
    """Run audit_stakeholder_roles against 0028 schema, verify 0029 preservation, and test rollback."""
    executor = MigrationExecutor(connection)
    old_targets = [('projects', '0028_execution_location_unit_type')]
    new_targets = [('projects', '0029_stakeholder_a3_register')]

    # Capture current leaf target so we always restore the test database cleanly
    latest_projects = [
        node for node in executor.loader.graph.leaf_nodes('projects')
    ]

    try:
        # 1. Migrate projects back to 0028 schema (before normalized_organization_name exists)
        old_state = executor.migrate(old_targets)
        old_apps = old_state.apps

        Project0028 = old_apps.get_model('projects', 'Project')
        Stakeholder0028 = old_apps.get_model('projects', 'Stakeholder')

        # Verify column does NOT exist on 0028 schema
        with connection.cursor() as cursor:
            cols = {
                col.name for col in connection.introspection.get_table_description(cursor, 'stakeholders')
            }
        assert 'normalized_organization_name' not in cols

        proj = Project0028.objects.create(
            project_code='MIG-028',
            project_name='Pre-029 Project',
            employer='Emp',
            start_date='2024-01-01',
        )

        # Seed colliding active aliases ('Owner' and 'کارفرما') sharing same active official identity,
        # plus a normal role with organization_name and an unknown legacy role.
        s1 = Stakeholder0028.objects.create(
            project=proj,
            name='Ali One',
            organization_name='سازمان الف',
            role='Owner',
            normalized_role='owner',
            entity_type='person',
            identity_number='1234567891',
            normalized_identity_number='1234567891',
            status='active',
            created_by_id=user.id,
        )
        s2 = Stakeholder0028.objects.create(
            project=proj,
            name='Ali Two',
            organization_name='سازمان ب',
            role='کارفرما',
            normalized_role='کارفرما',
            entity_type='person',
            identity_number='1234567891',
            normalized_identity_number='1234567891',
            status='active',
            created_by_id=user.id,
        )
        s3 = Stakeholder0028.objects.create(
            project=proj,
            name='Supplier Co',
            organization_name='بتن کیان',
            role='تأمین‌کننده',
            normalized_role='تامین کننده',
            status='active',
            created_by_id=user.id,
        )
        s4 = Stakeholder0028.objects.create(
            project=proj,
            name='Legacy Custom',
            organization_name='مشاور ویژه',
            role='SpecialAdvisor',
            normalized_role='specialadvisor',
            status='active',
            created_by_id=user.id,
        )

        before_snapshot = list(
            Stakeholder0028.objects.filter(project=proj)
            .order_by('pk')
            .values('pk', 'role', 'normalized_role', 'organization_name', 'status')
        )

        # 2. Run audit_stakeholder_roles against 0028 schema — must NOT crash and must NOT write
        out = StringIO()
        call_command('audit_stakeholder_roles', '--project-id', str(proj.pk), '--json', stdout=out)
        report = json.loads(out.getvalue())
        assert report['total_non_deleted'] == 4
        assert report['projects_scanned'] == 1
        assert str(proj.pk) in report['role_distribution']
        assert len(report['unknown_legacy_roles'][str(proj.pk)]) == 1
        assert report['unknown_legacy_roles'][str(proj.pk)][0]['id'] == str(s4.pk)
        assert len(report['active_key_collisions']) == 1
        collision = report['active_key_collisions'][0]
        assert collision['project_id'] == str(proj.pk)
        assert collision['target_role'] == 'owner'
        assert set(collision['stakeholder_ids']) == {str(s1.pk), str(s2.pk)}

        after_audit_snapshot = list(
            Stakeholder0028.objects.filter(project=proj)
            .order_by('pk')
            .values('pk', 'role', 'normalized_role', 'organization_name', 'status')
        )
        assert after_audit_snapshot == before_snapshot

        # 3. Migrate forward to 0029 — must succeed without unique collision crash, preserve raw roles & UUIDs
        executor.loader.build_graph()
        new_state = executor.migrate(new_targets)
        new_apps = new_state.apps
        Stakeholder0029 = new_apps.get_model('projects', 'Stakeholder')

        r1 = Stakeholder0029.objects.get(pk=s1.pk)
        r2 = Stakeholder0029.objects.get(pk=s2.pk)
        r3 = Stakeholder0029.objects.get(pk=s3.pk)
        r4 = Stakeholder0029.objects.get(pk=s4.pk)
        # Raw roles preserved untouched; colliding rows kept distinct normalized_role; non-colliding backfilled
        assert r1.role == 'Owner' and r2.role == 'کارفرما'
        assert r1.normalized_role != r2.normalized_role
        assert r1.normalized_organization_name == 'سازمان الف'
        assert r2.normalized_organization_name == 'سازمان ب'
        assert r3.role == 'تأمین‌کننده' and r3.normalized_role == 'supplier'
        assert r3.normalized_organization_name == 'بتن کیان'
        assert r4.role == 'SpecialAdvisor' and r4.normalized_role == 'specialadvisor'

        # 4. Rollback 0029 -> 0028 — column dropped cleanly while raw data & UUIDs remain intact
        executor.loader.build_graph()
        rb_state = executor.migrate(old_targets)
        with connection.cursor() as cursor:
            cols_after_rollback = {
                col.name for col in connection.introspection.get_table_description(cursor, 'stakeholders')
            }
        assert 'normalized_organization_name' not in cols_after_rollback
        rb_apps = rb_state.apps
        StakeholderRB = rb_apps.get_model('projects', 'Stakeholder')
        assert set(StakeholderRB.objects.filter(project_id=proj.pk).values_list('pk', 'role')) == {
            (s1.pk, 'Owner'),
            (s2.pk, 'کارفرما'),
            (s3.pk, 'تأمین‌کننده'),
            (s4.pk, 'SpecialAdvisor'),
        }
    finally:
        executor.loader.build_graph()
        executor.migrate(latest_projects)
