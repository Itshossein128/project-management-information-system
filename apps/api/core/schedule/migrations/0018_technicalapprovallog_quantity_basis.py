from django.db import migrations, models
import django.db.models.deletion


class Migration(migrations.Migration):

    dependencies = [
        ('schedule', '0017_import_retry_related_name'),
    ]

    operations = [
        migrations.AddField(
            model_name='technicalapprovallog',
            name='approved_quantity',
            field=models.DecimalField(blank=True, decimal_places=4, max_digits=18, null=True),
        ),
        migrations.AddField(
            model_name='technicalapprovallog',
            name='basis_total_quantity',
            field=models.DecimalField(blank=True, decimal_places=4, max_digits=18, null=True),
        ),
        migrations.AddField(
            model_name='technicalapprovallog',
            name='measurement_version',
            field=models.ForeignKey(
                blank=True,
                null=True,
                on_delete=django.db.models.deletion.SET_NULL,
                related_name='technical_approval_logs',
                to='schedule.activitymeasurementversion',
            ),
        ),
    ]
