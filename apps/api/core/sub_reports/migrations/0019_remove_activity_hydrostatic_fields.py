# Generated manually for hydrostatic QC removal.

from django.db import migrations


class Migration(migrations.Migration):

    dependencies = [
        ('sub_reports', '0018_a8_03_material_tx_kinds_and_nullable_qty'),
    ]

    operations = [
        migrations.RemoveField(
            model_name='disciplinesubreportactivity',
            name='is_hydrostatic_tested',
        ),
        migrations.RemoveField(
            model_name='disciplinesubreportactivity',
            name='qc_inspection',
        ),
        migrations.RemoveField(
            model_name='disciplinesubreportactivity',
            name='test_duration_minutes',
        ),
        migrations.RemoveField(
            model_name='disciplinesubreportactivity',
            name='test_outcome',
        ),
        migrations.RemoveField(
            model_name='disciplinesubreportactivity',
            name='test_pressure_bar',
        ),
        migrations.RemoveField(
            model_name='disciplinesubreportactivity',
            name='tested_segment',
        ),
    ]
