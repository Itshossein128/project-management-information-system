from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('field_reports', '0029_a8_03_resource_reconciliation_and_conflict_flags'),
    ]

    operations = [
        migrations.AddField(
            model_name='dailyreport',
            name='aggregation_input_fingerprints',
            field=models.JSONField(blank=True, default=dict),
        ),
        migrations.AddField(
            model_name='dailyreportderivedsource',
            name='contribution_snapshot',
            field=models.JSONField(blank=True, default=dict),
        ),
    ]
