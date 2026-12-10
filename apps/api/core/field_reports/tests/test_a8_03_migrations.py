"""Migration preservation and rollback round-trip tests for A.8.03 (T005)."""
from __future__ import annotations

from datetime import date
from decimal import Decimal

import pytest
from django.contrib.auth import get_user_model
from django.db import connection
from django.db.migrations.executor import MigrationExecutor


@pytest.mark.django_db(transaction=True)
def test_a8_03_migrations_preserve_existing_rows_and_support_rollback_roundtrip():
    previous = [
        ('sub_reports', '0017_unit_report_general_notes'),
        ('field_reports', '0028_b03_workflow_attribution'),
    ]
    current = [
        ('sub_reports', '0018_a8_03_material_tx_kinds_and_nullable_qty'),
        ('field_reports', '0030_a8_03_published_resource_evidence'),
    ]
    executor = MigrationExecutor(connection)
    latest = executor.loader.graph.leaf_nodes()
    actor = get_user_model().objects.create_user(username='a803-migration-test')

    try:
        executor.migrate(previous)
        old_apps = executor.loader.project_state(previous).apps
        Project = old_apps.get_model('projects', 'Project')
        DisciplineSubReport = old_apps.get_model('sub_reports', 'DisciplineSubReport')
        DisciplineSubReportMaterial = old_apps.get_model('sub_reports', 'DisciplineSubReportMaterial')
        DailyReport = old_apps.get_model('field_reports', 'DailyReport')
        DailyReportMaterial = old_apps.get_model('field_reports', 'DailyReportMaterial')
        DailyReportMachineryRow = old_apps.get_model('field_reports', 'DailyReportMachineryRow')

        project = Project.objects.create(
            project_code='A803-MIG', project_name='A803 Migration Test',
        )
        sub_report = DisciplineSubReport.objects.create(
            project_id=project.pk,
            report_date=date(2026, 12, 8),
            unit='buildings',
            discipline='civil',
            created_by_id=actor.pk,
            updated_by_id=actor.pk,
        )
        sub_mat = DisciplineSubReportMaterial.objects.create(
            sub_report_id=sub_report.pk,
            material_description='Existing Cement',
            quantity=Decimal('42.5000'),
            unit='bag',
            transaction_type='receipt',
            warehouse_document_reference='WD-MIG-01',
        )
        daily_report = DailyReport.objects.create(
            project_id=project.pk,
            report_date=date(2026, 12, 8),
            shift='full',
            contract_version='1.0.0',
            created_by_id=actor.pk,
        )
        daily_mat = DailyReportMaterial.objects.create(
            report_id=daily_report.pk,
            material_description='Existing Cement',
            quantity=Decimal('42.5000'),
            unit='bag',
            transaction_type='receipt',
            warehouse_document_reference='WD-MIG-01',
        )
        machinery_row = DailyReportMachineryRow.objects.create(
            report_id=daily_report.pk,
            equipment_type='Excavator',
            status_total=1,
            status_active=1,
            operating_hours=Decimal('6.00'),
        )

        # Forward migration 0018 / 0029
        executor = MigrationExecutor(connection)
        executor.migrate(current)
        apps = executor.loader.project_state(current).apps

        SubMatNew = apps.get_model('sub_reports', 'DisciplineSubReportMaterial')
        DailyMatNew = apps.get_model('field_reports', 'DailyReportMaterial')
        MachRowNew = apps.get_model('field_reports', 'DailyReportMachineryRow')

        sub_mat_after = SubMatNew.objects.get(pk=sub_mat.pk)
        assert sub_mat_after.quantity == Decimal('42.5000')
        assert sub_mat_after.transaction_type == 'receipt'

        daily_mat_after = DailyMatNew.objects.get(pk=daily_mat.pk)
        assert daily_mat_after.quantity == Decimal('42.5000')
        assert daily_mat_after.reconciliation_reason == ''
        assert daily_mat_after.reconciliation_document_quantity is None
        assert daily_mat_after.reconciliation_document_unit == ''

        mach_after = MachRowNew.objects.get(pk=machinery_row.pk)
        assert mach_after.conflict_flags == []

        assert apps.get_model('field_reports', 'DailyReport').objects.get(
            pk=daily_report.pk,
        ).aggregation_input_fingerprints == {}
        Source = apps.get_model('field_reports', 'DailyReportDerivedSource')
        source = Source.objects.create(
            daily_report_id=daily_report.pk, derived_kind='machinery', derived_row_id=str(machinery_row.pk),
            source_report_id=sub_report.pk, source_report_id_snapshot=sub_report.pk,
            source_report_version=1, source_unit='buildings', source_row_kind='machinery',
            source_row_id='known-source', contribution_value=Decimal('6.00'),
        )
        assert source.contribution_snapshot == {}

        # Verify new A.8.03 nullable & return/waste rows work
        unset_sub_mat = SubMatNew.objects.create(
            sub_report_id=sub_report.pk,
            material_description='Returned Steel',
            quantity=None,
            unit='kg',
            transaction_type='return',
        )
        waste_daily_mat = DailyMatNew.objects.create(
            report_id=daily_report.pk,
            material_description='Zero Waste',
            quantity=Decimal('0.0000'),
            unit='kg',
            transaction_type='waste',
        )
        assert unset_sub_mat.quantity is None
        assert waste_daily_mat.quantity == Decimal('0.0000')

        # Rollback precondition: remove rows with NULL quantity before reversing NOT NULL constraint
        SubMatNew.objects.filter(quantity__isnull=True).delete()
        DailyMatNew.objects.filter(quantity__isnull=True).delete()

        # Rollback to 0017 / 0028
        executor = MigrationExecutor(connection)
        executor.migrate(previous)

        # Re-apply forward 0018 / 0029 and verify existing rows remain intact
        executor = MigrationExecutor(connection)
        executor.migrate(current)
        apps2 = executor.loader.project_state(current).apps
        assert apps2.get_model('sub_reports', 'DisciplineSubReportMaterial').objects.get(
            pk=sub_mat.pk,
        ).quantity == Decimal('42.5000')
        assert apps2.get_model('field_reports', 'DailyReportMaterial').objects.get(
            pk=daily_mat.pk,
        ).quantity == Decimal('42.5000')
        source_after = apps2.get_model('field_reports', 'DailyReportDerivedSource').objects.get(pk=source.pk)
        assert source_after.contribution_value == Decimal('6.0000')
        assert source_after.contribution_snapshot == {}
    finally:
        MigrationExecutor(connection).migrate(latest)
